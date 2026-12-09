-- 09/12/2026: PAXMKT contrato v1 do Lovable. Aditiva e idempotente. Fonte unica da licenca por modulo (5 estados) e dos precos versionados.
CREATE TABLE IF NOT EXISTS paxmkt_licenca_modulo (
  empresa_id integer NOT NULL,
  modulo text NOT NULL CHECK (modulo IN ('traffic','lead','crm','brand')),
  estado text NOT NULL DEFAULT 'nao_contratado' CHECK (estado IN ('nao_contratado','solicitado','em_implantacao','ativo','suspenso')),
  atualizado_por integer,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, modulo)
);
CREATE TABLE IF NOT EXISTS paxmkt_precos (
  versao text NOT NULL,
  modulo text NOT NULL CHECK (modulo IN ('traffic','lead','crm','brand')),
  implantacao_centavos integer NOT NULL CHECK (implantacao_centavos >= 0),
  mensalidade_centavos integer NOT NULL CHECK (mensalidade_centavos >= 0),
  vigente_desde date NOT NULL,
  PRIMARY KEY (versao, modulo)
);
CREATE TABLE IF NOT EXISTS paxmkt_descontos (
  versao text NOT NULL,
  min_modulos integer NOT NULL CHECK (min_modulos BETWEEN 1 AND 4),
  percentual integer NOT NULL CHECK (percentual BETWEEN 0 AND 100),
  PRIMARY KEY (versao, min_modulos)
);
-- Regra vigente ate revisao do Dr. Caio: 1 modulo 0%; 2 ou 3 modulos 10%; 4 modulos 18%.
INSERT INTO paxmkt_precos (versao, modulo, implantacao_centavos, mensalidade_centavos, vigente_desde) VALUES
 ('2026-12-v1','traffic',150000,250000,'2026-12-09'),
 ('2026-12-v1','lead',250000,120000,'2026-12-09'),
 ('2026-12-v1','crm',200000,150000,'2026-12-09'),
 ('2026-12-v1','brand',180000,220000,'2026-12-09') ON CONFLICT DO NOTHING;
INSERT INTO paxmkt_descontos (versao, min_modulos, percentual) VALUES ('2026-12-v1',1,0),('2026-12-v1',2,10),('2026-12-v1',4,18) ON CONFLICT DO NOTHING;
-- Sessoes v1 encerradas (DELETE /session). Token e guardado so como hash. Fora do alcance do papel paxmkt_app.
CREATE TABLE IF NOT EXISTS paxmkt_sessoes_revogadas (
  token_hash text PRIMARY KEY,
  professional_id integer,
  expira_em timestamptz NOT NULL,
  revogada_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE paxmkt_licenca_modulo ENABLE ROW LEVEL SECURITY; ALTER TABLE paxmkt_licenca_modulo FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_precos ENABLE ROW LEVEL SECURITY; ALTER TABLE paxmkt_descontos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paxmkt_licenca_modulo, paxmkt_precos, paxmkt_descontos, paxmkt_sessoes_revogadas FROM paxmkt_app;
GRANT SELECT, INSERT, UPDATE ON paxmkt_licenca_modulo TO paxmkt_app;
GRANT SELECT ON paxmkt_precos, paxmkt_descontos TO paxmkt_app;
DROP POLICY IF EXISTS paxmkt_licmod_tenant ON paxmkt_licenca_modulo;
CREATE POLICY paxmkt_licmod_tenant ON paxmkt_licenca_modulo FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_precos_ler ON paxmkt_precos;
CREATE POLICY paxmkt_precos_ler ON paxmkt_precos FOR SELECT TO paxmkt_app USING (true);
DROP POLICY IF EXISTS paxmkt_descontos_ler ON paxmkt_descontos;
CREATE POLICY paxmkt_descontos_ler ON paxmkt_descontos FOR SELECT TO paxmkt_app USING (true);
-- Mais uma coluna minima de identidade lida pelo papel: empresas.nome/cidade/estado/criado_em sao lidos pela API (conexao normal), nao pelo papel.

