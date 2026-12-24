-- PX-E1-24G-L10 (aditivo ao 24G): teto persistido por campanha, com elevação restrita ao ensaio px-e1-24g-ensaio da empresa 5, e trilha de autorizações.
-- Só DEV (produção exige ordem escrita do Dr. Caio). Aditiva e repetível. NÃO altera a migração histórica pax-e1-24g-identidade-orcamento.sql.
-- Pré-requisito: pax-e1-24g-identidade-orcamento.sql.
--
-- Efeito: o teto fixo de US$ 3 (CHECK da migração 24G) é trocado por "teto_total_usd <= teto_maximo_usd".
--   teto_maximo_usd nasce em 3 para TODA campanha (as demais continuam limitadas a 3);
--   só a linha (chave = px-e1-24g-ensaio, empresa_id = 5) pode ter teto_maximo_usd até 10 (o banco recusa qualquer outra);
--   a soma pago + reservado continua limitada ao teto (odonto_ia_campanhas_soma_ck, intacta).
--   Esta migração NÃO muda nenhum valor de teto, NÃO ativa campanha e NÃO toca pago/reservado: a elevação para 10 é feita só pela função do servidor
--   (ajustarTetoAutorizado) e fica gravada em odonto_ia_campanha_autorizacoes (somente inclusão).
--
-- Reversão (sem apagar dado; vale só se pago + reservado <= 3):
--   UPDATE odonto_ia_campanhas SET teto_total_usd = 3, teto_maximo_usd = 3 WHERE chave = 'px-e1-24g-ensaio' AND pago_usd + reservado_usd <= 3;
--   (a trilha de autorizações permanece; o valor anterior de autorizado_por está nela)

ALTER TABLE odonto_ia_campanhas ADD COLUMN IF NOT EXISTS teto_maximo_usd numeric(12, 4) NOT NULL DEFAULT 3;
-- Contador de chamadas oficiais reservadas (quantidade): usado só quando a clínica tem limite de quantidade ativo; fica na própria linha para ser seguro em corrida.
ALTER TABLE odonto_ia_campanhas ADD COLUMN IF NOT EXISTS chamadas_reservadas integer NOT NULL DEFAULT 0 CHECK (chamadas_reservadas >= 0);

DO $do$ DECLARE r record; BEGIN
  -- remove SÓ o CHECK antigo de teto fixo em 3 (a soma pago + reservado e as demais restrições ficam)
  FOR r IN SELECT conname FROM pg_constraint
    WHERE conrelid = 'odonto_ia_campanhas'::regclass AND contype = 'c' AND conname <> 'odonto_ia_campanhas_soma_ck'
      AND pg_get_constraintdef(oid) LIKE '%teto_total_usd <= (3)::numeric%'
  LOOP EXECUTE format('ALTER TABLE odonto_ia_campanhas DROP CONSTRAINT %I', r.conname); END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_campanhas_teto_ck') THEN
    ALTER TABLE odonto_ia_campanhas ADD CONSTRAINT odonto_ia_campanhas_teto_ck CHECK (teto_total_usd >= 0 AND teto_total_usd <= teto_maximo_usd);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_campanhas_teto_maximo_ck') THEN
    ALTER TABLE odonto_ia_campanhas ADD CONSTRAINT odonto_ia_campanhas_teto_maximo_ck
      CHECK (teto_maximo_usd > 0 AND (teto_maximo_usd <= 3 OR (chave = 'px-e1-24g-ensaio' AND empresa_id = 5 AND teto_maximo_usd <= 10)));
  END IF;
END $do$;

-- Trilha de autorizações: uma linha por mudança de teto, com o antes e o depois e o gasto no momento. Somente inclusão.
CREATE TABLE IF NOT EXISTS odonto_ia_campanha_autorizacoes (
  id serial PRIMARY KEY,
  campanha_id integer NOT NULL REFERENCES odonto_ia_campanhas (id),
  chave text NOT NULL,
  empresa_id integer NOT NULL,
  teto_anterior_usd numeric(12, 4) NOT NULL,
  teto_novo_usd numeric(12, 4) NOT NULL,
  pago_usd numeric(14, 6) NOT NULL,
  reservado_usd numeric(14, 6) NOT NULL,
  autorizado_por_anterior text,
  autorizado_por text NOT NULL CHECK (length(autorizado_por) > 0),
  ativo_no_momento boolean NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION odonto_ia_campanha_autorizacoes_somente_inclusao() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'odonto_ia_campanha_autorizacoes é somente inclusão'; END $f$;
DROP TRIGGER IF EXISTS odonto_ia_campanha_autorizacoes_imutavel ON odonto_ia_campanha_autorizacoes;
CREATE TRIGGER odonto_ia_campanha_autorizacoes_imutavel BEFORE UPDATE OR DELETE ON odonto_ia_campanha_autorizacoes FOR EACH ROW EXECUTE FUNCTION odonto_ia_campanha_autorizacoes_somente_inclusao();
