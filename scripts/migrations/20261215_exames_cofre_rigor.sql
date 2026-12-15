-- Cofre de exames do cliente (PaxCare): perfil medico/odontologico, rigor de conferencia de identidade
-- e consentimento do cliente. Aditiva e repetivel. Nada e apagado.
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS perfil text NOT NULL DEFAULT 'odontologico';
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS subtipo text;
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica';
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS conferencia text;
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS conferencia_detalhe jsonb;
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS consentimento_id integer;

CREATE TABLE IF NOT EXISTS exame_rigor_config (
  id serial PRIMARY KEY,
  escopo text NOT NULL CHECK (escopo IN ('global','empresa')),
  empresa_id integer,
  perfil text NOT NULL CHECK (perfil IN ('medico','odontologico')),
  rigor text NOT NULL CHECK (rigor IN ('nome','completo')),
  forcado boolean NOT NULL DEFAULT false,
  atualizado_por text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((escopo = 'global' AND empresa_id IS NULL) OR (escopo = 'empresa' AND empresa_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS exame_rigor_config_uk ON exame_rigor_config (escopo, COALESCE(empresa_id, 0), perfil);

CREATE TABLE IF NOT EXISTS exame_rigor_historico (
  id serial PRIMARY KEY,
  escopo text NOT NULL,
  empresa_id integer,
  perfil text NOT NULL,
  rigor_anterior text,
  rigor_novo text NOT NULL,
  forcado boolean NOT NULL,
  atualizado_por text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS exame_upload_consentimento (
  id serial PRIMARY KEY,
  client_id integer NOT NULL REFERENCES clients(id),
  empresa_id integer,
  perfil text NOT NULL,
  rigor_aplicado text NOT NULL,
  origem_regra text NOT NULL,
  versao_termo text NOT NULL,
  texto_termo text NOT NULL,
  texto_hash text NOT NULL,
  aceito_em timestamptz NOT NULL DEFAULT now(),
  ip text,
  user_agent text
);
CREATE INDEX IF NOT EXISTS exame_upload_consentimento_cliente_idx ON exame_upload_consentimento (client_id, aceito_em DESC);

CREATE TABLE IF NOT EXISTS paciente_exames_cofre (
  id serial PRIMARY KEY,
  client_id integer NOT NULL REFERENCES clients(id),
  empresa_id integer,
  perfil text NOT NULL DEFAULT 'medico',
  tipo text NOT NULL,
  nome_arquivo text NOT NULL,
  nome_original text,
  drive_file_id text,
  exam_documento_id integer,
  data_exame text,
  origem text NOT NULL DEFAULT 'paciente',
  consentimento_id integer,
  conferencia text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS paciente_exames_cofre_cliente_idx ON paciente_exames_cofre (client_id, created_at DESC);
