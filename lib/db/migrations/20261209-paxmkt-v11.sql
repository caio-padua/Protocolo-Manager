-- 09/12/2026: PAXMKT extensao v1.1 (telas ricas). Aditiva e idempotente. Todas as tabelas com empresa_id e RLS (papel paxmkt_app).
-- Honestidade: nenhuma linha de exemplo e inserida. Tabelas alimentadas por conector (serie, campanha, pagina, lead) ficam vazias
-- ate existir conector homologado. Negocio e criativo sao digitados por pessoas autorizadas.
CREATE TABLE IF NOT EXISTS paxmkt_negocio (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  titulo text NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 200),
  contato text NOT NULL CHECK (char_length(contato) BETWEEN 1 AND 200),
  valor_centavos bigint NOT NULL DEFAULT 0 CHECK (valor_centavos >= 0 AND valor_centavos <= 100000000000),
  estagio text NOT NULL DEFAULT 'novo' CHECK (estagio IN ('novo','qualificando','proposta','fechado')),
  nota text NOT NULL DEFAULT '' CHECK (char_length(nota) <= 500),
  primeira_resposta_seg integer CHECK (primeira_resposta_seg IS NULL OR primeira_resposta_seg >= 0),
  criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  fechado_em timestamptz
);
CREATE INDEX IF NOT EXISTS paxmkt_negocio_empresa_idx ON paxmkt_negocio (empresa_id, estagio);

CREATE TABLE IF NOT EXISTS paxmkt_criativo (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  titulo text NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 200),
  formato text NOT NULL CHECK (formato IN ('Feed 1:1','Stories 9:16','Banner 16:9')),
  status text NOT NULL DEFAULT 'em_revisao' CHECK (status IN ('aprovado','em_revisao')),
  campanha text NOT NULL DEFAULT '' CHECK (char_length(campanha) <= 200),
  preview_url text,
  download_url text,
  aprovado_por integer,
  aprovado_em timestamptz,
  criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS paxmkt_criativo_empresa_idx ON paxmkt_criativo (empresa_id);

CREATE TABLE IF NOT EXISTS paxmkt_campanha (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  nome text NOT NULL,
  canal text NOT NULL,
  investimento_centavos bigint NOT NULL DEFAULT 0 CHECK (investimento_centavos >= 0),
  cliques integer NOT NULL DEFAULT 0 CHECK (cliques >= 0),
  leads integer NOT NULL DEFAULT 0 CHECK (leads >= 0),
  fonte text NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS paxmkt_serie_trafego (
  empresa_id integer NOT NULL,
  dia date NOT NULL,
  investimento_centavos bigint NOT NULL DEFAULT 0 CHECK (investimento_centavos >= 0),
  cliques integer NOT NULL DEFAULT 0 CHECK (cliques >= 0),
  leads integer NOT NULL DEFAULT 0 CHECK (leads >= 0),
  fonte text NOT NULL,
  PRIMARY KEY (empresa_id, dia, fonte)
);
CREATE TABLE IF NOT EXISTS paxmkt_landing (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  nome text NOT NULL,
  caminho text NOT NULL,
  visitas integer NOT NULL DEFAULT 0 CHECK (visitas >= 0),
  leads integer NOT NULL DEFAULT 0 CHECK (leads >= 0),
  fonte text NOT NULL
);
CREATE TABLE IF NOT EXISTS paxmkt_lead (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  nome text NOT NULL,
  local text NOT NULL DEFAULT '',
  pagina text NOT NULL DEFAULT '',
  origem text NOT NULL DEFAULT '',
  nota integer NOT NULL CHECK (nota BETWEEN 0 AND 100),
  criado_em timestamptz NOT NULL DEFAULT now(),
  fonte text NOT NULL
);
CREATE INDEX IF NOT EXISTS paxmkt_lead_empresa_idx ON paxmkt_lead (empresa_id, criado_em DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['paxmkt_negocio','paxmkt_criativo','paxmkt_campanha','paxmkt_serie_trafego','paxmkt_landing','paxmkt_lead'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM paxmkt_app', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_tenant', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual())', t || '_tenant', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON paxmkt_negocio, paxmkt_criativo TO paxmkt_app;
GRANT SELECT ON paxmkt_campanha, paxmkt_serie_trafego, paxmkt_landing, paxmkt_lead TO paxmkt_app;
GRANT USAGE ON SEQUENCE paxmkt_negocio_id_seq, paxmkt_criativo_id_seq TO paxmkt_app;
