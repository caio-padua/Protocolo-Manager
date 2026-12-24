-- PX-ODONTO-08 (E1): ELO clínica -> laboratório -> peça -> versão -> aceite. Aditiva e repetível. Só DEV nesta onda (produção exige ordem escrita).
-- Pré-requisitos já existentes: empresas, odonto_exames, protetico_casos, protetico_etapas, protetico_caso_aceites (migração pax-master-05-dentalworks-aceite.sql).
-- Nada é apagado nem renomeado. Peças e vínculos só se acrescentam (o aceite já é só-acrescenta).
-- Reversão sem apagar dado:
--   UPDATE protetico_etapas SET exige_peca_vinculada = false;   (volta ao aceite por caso, comportamento anterior)
--   ALTER TABLE protetico_caso_pecas RENAME TO protetico_caso_pecas_desativada;  (e o mesmo para protetico_clinica_vinculos)
--   DROP FUNCTION IF EXISTS protetico_aceite_pendente(int, int, int); DROP FUNCTION IF EXISTS protetico_aceite_vigente(int, int);

-- 1) Vínculo clínica x laboratório (quem pode mandar peça para quem). Desativar é marcar ativo = false; nunca apagar.
CREATE TABLE IF NOT EXISTS protetico_clinica_vinculos (
  id serial PRIMARY KEY,
  laboratorio_empresa_id integer NOT NULL REFERENCES empresas(id),
  clinica_empresa_id integer NOT NULL REFERENCES empresas(id),
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  desativado_em timestamptz,
  CONSTRAINT protetico_vinculo_par_unico UNIQUE (laboratorio_empresa_id, clinica_empresa_id),
  CONSTRAINT protetico_vinculo_empresas_distintas CHECK (laboratorio_empresa_id <> clinica_empresa_id)
);

-- 2) O caso do laboratório passa a saber de qual clínica veio e qual é a ordem de serviço (referência da clínica). Colunas aditivas e anuláveis: caso antigo continua válido.
ALTER TABLE protetico_casos ADD COLUMN IF NOT EXISTS clinica_empresa_id integer REFERENCES empresas(id);
ALTER TABLE protetico_casos ADD COLUMN IF NOT EXISTS ordem_ref text;
-- Mesma ordem da mesma clínica no mesmo laboratório = um único caso (idempotência: reenviar a remessa não duplica ordem nem cobrança).
CREATE UNIQUE INDEX IF NOT EXISTS protetico_casos_ordem_unica ON protetico_casos (empresa_id, clinica_empresa_id, ordem_ref) WHERE ordem_ref IS NOT NULL;

-- 3) Peça por dente e versão. Só se acrescenta: a peça ATIVA de um dente é a maior versão. O hash é SEMPRE calculado pelo servidor sobre os bytes lidos do armazenamento.
CREATE TABLE IF NOT EXISTS protetico_caso_pecas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),              -- laboratório dono do caso
  caso_id integer NOT NULL REFERENCES protetico_casos(id),
  clinica_empresa_id integer NOT NULL REFERENCES empresas(id),      -- clínica dona do arquivo
  fdi integer NOT NULL CHECK (fdi BETWEEN 11 AND 85),
  versao integer NOT NULL CHECK (versao >= 1),
  exame_id integer NOT NULL REFERENCES odonto_exames(id),
  arquivo_sha256 text NOT NULL CHECK (arquivo_sha256 ~ '^[0-9a-f]{64}$'),
  depende_de integer[] NOT NULL DEFAULT '{}',                        -- dentes vizinhos cuja versão esta peça considera (contato, papila)
  criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT protetico_peca_versao_unica UNIQUE (caso_id, fdi, versao),
  CONSTRAINT protetico_peca_sem_autodependencia CHECK (NOT (fdi = ANY (depende_de)))
);
CREATE INDEX IF NOT EXISTS protetico_caso_pecas_idx ON protetico_caso_pecas (empresa_id, caso_id, fdi, versao DESC);

CREATE OR REPLACE FUNCTION protetico_e1_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser alterado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' AND OLD.empresa_id < 990000 THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser apagado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS protetico_caso_pecas_so_acrescenta ON protetico_caso_pecas;
CREATE TRIGGER protetico_caso_pecas_so_acrescenta BEFORE UPDATE OR DELETE ON protetico_caso_pecas FOR EACH ROW EXECUTE FUNCTION protetico_e1_so_acrescenta();

-- 4) O aceite passa a poder apontar para um dente, uma versão, um hash e o retrato das versões vizinhas no momento do aceite (nada é editado: só colunas novas).
ALTER TABLE protetico_caso_aceites ADD COLUMN IF NOT EXISTS fdi integer;
ALTER TABLE protetico_caso_aceites ADD COLUMN IF NOT EXISTS peca_versao integer;
ALTER TABLE protetico_caso_aceites ADD COLUMN IF NOT EXISTS arquivo_sha256 text;
ALTER TABLE protetico_caso_aceites ADD COLUMN IF NOT EXISTS dependencias jsonb NOT NULL DEFAULT '{}'::jsonb;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'protetico_aceite_fdi_traz_versao_hash') THEN
    ALTER TABLE protetico_caso_aceites ADD CONSTRAINT protetico_aceite_fdi_traz_versao_hash
      CHECK (fdi IS NULL OR (peca_versao IS NOT NULL AND arquivo_sha256 IS NOT NULL AND arquivo_sha256 ~ '^[0-9a-f]{64}$')) NOT VALID;
  END IF;
END $do$;

-- 5) Parâmetro por etapa e empresa (Zero Hardcode): a regra por peça só vale onde estiver ligada. Nasce desligada; ligar e desligar é reversível.
ALTER TABLE protetico_etapas ADD COLUMN IF NOT EXISTS exige_peca_vinculada boolean NOT NULL DEFAULT false;

-- 6) LEITURA ÚNICA do aceite vigente por dente. Painel, trava de avanço e gravador usam esta função e nenhuma outra regra.
--    Vale o ÚLTIMO registro do dente que tenha a MESMA versão e o MESMO hash da peça ativa. Aceite de versão anterior não conta (obsoleto).
--    Aceite só vale se a validação mecânica gravada estava ok e as versões dos vizinhos gravadas ainda são as atuais.
CREATE OR REPLACE FUNCTION protetico_aceite_vigente(p_emp integer, p_caso integer)
RETURNS TABLE (fdi integer, versao integer, arquivo_sha256 text, aceite_id integer, decisao text, valido boolean, estado text) AS $f$
  WITH ativa AS (
    SELECT DISTINCT ON (p.fdi) p.fdi, p.versao, p.arquivo_sha256, p.depende_de
    FROM protetico_caso_pecas p WHERE p.empresa_id = p_emp AND p.caso_id = p_caso ORDER BY p.fdi, p.versao DESC
  ), ult AS (
    SELECT DISTINCT ON (a.fdi) a.id, a.fdi, a.decisao, a.validacao, a.dependencias
    FROM protetico_caso_aceites a JOIN ativa t ON t.fdi = a.fdi AND t.versao = a.peca_versao AND t.arquivo_sha256 = a.arquivo_sha256
    WHERE a.empresa_id = p_emp AND a.caso_id = p_caso ORDER BY a.fdi, a.id DESC
  ), calc AS (
    SELECT t.fdi, t.versao, t.arquivo_sha256, u.id AS uid, u.decisao,
      COALESCE((u.validacao->>'ok')::boolean, false) AS vok,
      EXISTS (SELECT 1 FROM unnest(t.depende_de) d(f)
              WHERE COALESCE(u.dependencias->>(d.f::text), '') <> COALESCE((SELECT x.versao::text FROM ativa x WHERE x.fdi = d.f), '')) AS dep_mudou,
      EXISTS (SELECT 1 FROM protetico_caso_aceites o WHERE o.empresa_id = p_emp AND o.caso_id = p_caso AND o.fdi = t.fdi) AS teve_registro
    FROM ativa t LEFT JOIN ult u ON u.fdi = t.fdi
  )
  SELECT c.fdi, c.versao, c.arquivo_sha256, c.uid, c.decisao,
    (c.uid IS NOT NULL AND c.decisao = 'aceita' AND c.vok AND NOT c.dep_mudou),
    CASE WHEN c.uid IS NULL THEN CASE WHEN c.teve_registro THEN 'obsoleto' ELSE 'pendente' END
         WHEN c.decisao = 'recusada' THEN 'recusada'
         WHEN NOT c.vok THEN 'validacao_falhou'
         WHEN c.dep_mudou THEN 'dependencia_mudou'
         ELSE 'aceito' END
  FROM calc c ORDER BY c.fdi
$f$ LANGUAGE sql STABLE;

-- 7) PENDÊNCIA DO CASO NA ETAPA: caso com peças vinculadas em etapa com exige_peca_vinculada exige TODOS os dentes com aceite vigente;
--    qualquer outro caso mantém a regra antiga (último registro do caso é "aceita" com validação ok).
CREATE OR REPLACE FUNCTION protetico_aceite_pendente(p_emp integer, p_caso integer, p_etapa integer) RETURNS boolean AS $f$
  SELECT COALESCE(e.exige_aceite, false) AND NOT (
    CASE WHEN COALESCE(e.exige_peca_vinculada, false) AND EXISTS (SELECT 1 FROM protetico_caso_pecas c WHERE c.empresa_id = p_emp AND c.caso_id = p_caso)
      THEN NOT EXISTS (SELECT 1 FROM protetico_aceite_vigente(p_emp, p_caso) v WHERE NOT v.valido)
      ELSE COALESCE((SELECT a.decisao = 'aceita' AND COALESCE((a.validacao->>'ok')::boolean, false)
                     FROM protetico_caso_aceites a WHERE a.empresa_id = p_emp AND a.caso_id = p_caso ORDER BY a.id DESC LIMIT 1), false)
    END)
  FROM (SELECT 1) s LEFT JOIN protetico_etapas e ON e.empresa_id = p_emp AND e.ordem = p_etapa
$f$ LANGUAGE sql STABLE;
