-- 09/12/2026: PAXMKT Credits (onda 4). Livro de lancamentos SOMENTE de acrescimo (append-only), por empresa, com RLS.
-- Nao e carteira: nao guarda nem movimenta saldo, nao recebe dinheiro. Registra consumo de servicos PAXMKT por centro de resultado.
-- Liquidacao financeira fica fora (cobranca real so por decisao expressa do titular). Nenhuma linha de exemplo.
CREATE TABLE IF NOT EXISTS paxmkt_credito_lancamento (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  chave text NOT NULL CHECK (char_length(chave) BETWEEN 8 AND 120),
  natureza text NOT NULL CHECK (natureza IN ('consumo','estorno')),
  centro text NOT NULL CHECK (centro IN ('traffic','lead','crm','brand','geral')),
  descricao text NOT NULL CHECK (char_length(descricao) BETWEEN 1 AND 300),
  valor_centavos bigint NOT NULL CHECK (valor_centavos > 0 AND valor_centavos <= 100000000000),
  estorna_id bigint,
  ambiente text NOT NULL DEFAULT 'teste' CHECK (ambiente IN ('teste','real')),
  criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, chave),
  UNIQUE (estorna_id),
  CHECK ((natureza = 'estorno') = (estorna_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS paxmkt_credito_empresa_idx ON paxmkt_credito_lancamento (empresa_id, criado_em DESC);
ALTER TABLE paxmkt_credito_lancamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_credito_lancamento FORCE ROW LEVEL SECURITY;
REVOKE ALL ON paxmkt_credito_lancamento FROM paxmkt_app;
DROP POLICY IF EXISTS paxmkt_credito_lancamento_tenant ON paxmkt_credito_lancamento;
CREATE POLICY paxmkt_credito_lancamento_tenant ON paxmkt_credito_lancamento FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
GRANT SELECT, INSERT ON paxmkt_credito_lancamento TO paxmkt_app;
GRANT USAGE ON SEQUENCE paxmkt_credito_lancamento_id_seq TO paxmkt_app;
-- Trava de append-only tambem para o dono da tabela: nenhum UPDATE/DELETE passa.
CREATE OR REPLACE FUNCTION paxmkt_credito_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'paxmkt_credito_lancamento e imutavel'; END $$;
DROP TRIGGER IF EXISTS paxmkt_credito_imutavel_trg ON paxmkt_credito_lancamento;
CREATE TRIGGER paxmkt_credito_imutavel_trg BEFORE UPDATE OR DELETE ON paxmkt_credito_lancamento FOR EACH ROW EXECUTE FUNCTION paxmkt_credito_imutavel();
