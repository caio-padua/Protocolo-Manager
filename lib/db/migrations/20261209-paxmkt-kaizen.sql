-- 09/12/2026: PAXMKT Kaizen (onda 6). Propostas de melhoria com decisao humana obrigatoria.
-- "aprovada" apenas AUTORIZA; nada e executado em rede externa por esta tabela (nao ha conector). Decisao e imutavel.
CREATE TABLE IF NOT EXISTS paxmkt_proposta_kaizen (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  chave text NOT NULL CHECK (char_length(chave) BETWEEN 8 AND 160),
  modulo text NOT NULL CHECK (modulo IN ('traffic','lead','crm','brand')),
  origem text NOT NULL CHECK (origem IN ('regra','manual')),
  titulo text NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 200),
  evidencia text NOT NULL DEFAULT '' CHECK (char_length(evidencia) <= 500),
  acao text NOT NULL CHECK (char_length(acao) BETWEEN 1 AND 500),
  status text NOT NULL DEFAULT 'proposta' CHECK (status IN ('proposta','aprovada','recusada')),
  decidido_por integer,
  decidido_em timestamptz,
  motivo text NOT NULL DEFAULT '' CHECK (char_length(motivo) <= 300),
  criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, chave),
  CHECK ((status = 'proposta') = (decidido_em IS NULL))
);
CREATE INDEX IF NOT EXISTS paxmkt_kaizen_empresa_idx ON paxmkt_proposta_kaizen (empresa_id, status, id DESC);
ALTER TABLE paxmkt_proposta_kaizen ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_proposta_kaizen FORCE ROW LEVEL SECURITY;
REVOKE ALL ON paxmkt_proposta_kaizen FROM paxmkt_app;
DROP POLICY IF EXISTS paxmkt_proposta_kaizen_tenant ON paxmkt_proposta_kaizen;
CREATE POLICY paxmkt_proposta_kaizen_tenant ON paxmkt_proposta_kaizen FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
GRANT SELECT, INSERT, UPDATE ON paxmkt_proposta_kaizen TO paxmkt_app;
GRANT USAGE ON SEQUENCE paxmkt_proposta_kaizen_id_seq TO paxmkt_app;
CREATE OR REPLACE FUNCTION paxmkt_kaizen_travar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'proposta kaizen nao pode ser apagada'; END IF;
  IF OLD.status <> 'proposta' THEN RAISE EXCEPTION 'decisao kaizen e imutavel'; END IF;
  IF NEW.empresa_id <> OLD.empresa_id OR NEW.chave <> OLD.chave OR NEW.titulo <> OLD.titulo OR NEW.acao <> OLD.acao OR NEW.modulo <> OLD.modulo OR NEW.origem <> OLD.origem OR NEW.evidencia <> OLD.evidencia OR NEW.criado_por IS DISTINCT FROM OLD.criado_por OR NEW.criado_em <> OLD.criado_em THEN RAISE EXCEPTION 'so a decisao pode mudar'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS paxmkt_kaizen_travar_trg ON paxmkt_proposta_kaizen;
CREATE TRIGGER paxmkt_kaizen_travar_trg BEFORE UPDATE OR DELETE ON paxmkt_proposta_kaizen FOR EACH ROW EXECUTE FUNCTION paxmkt_kaizen_travar();
