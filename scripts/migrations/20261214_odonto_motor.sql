-- PAXMED Odonto: exames (STL e demais), resultados 3D e medicao de consumo. Aditiva e repetivel.
-- Origem da regra: caio-padua/DRESTEVES@17f0e42d. A empresa vem SEMPRE da sessao do Manager.
CREATE TABLE IF NOT EXISTS odonto_exames (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  client_id integer NOT NULL REFERENCES clients(id),
  categoria text NOT NULL,
  titulo text NOT NULL,
  nome_arquivo text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  bytes integer NOT NULL,
  sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'received',
  notas text NOT NULL DEFAULT '',
  criado_por integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS odonto_exames_empresa_cliente_idx ON odonto_exames (empresa_id, client_id, created_at DESC);
CREATE TABLE IF NOT EXISTS odonto_resultados_3d (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  exame_id integer NOT NULL REFERENCES odonto_exames(id),
  tipo text NOT NULL,
  estado text NOT NULL DEFAULT 'pronto',
  storage_path text NOT NULL UNIQUE,
  bytes integer NOT NULL,
  sha256 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS odonto_resultados_3d_exame_idx ON odonto_resultados_3d (empresa_id, exame_id);
CREATE TABLE IF NOT EXISTS odonto_consumo (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  exame_id integer REFERENCES odonto_exames(id),
  operacao text NOT NULL,
  unidades integer NOT NULL CHECK (unidades > 0),
  chave_idempotencia text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, chave_idempotencia)
);

-- Importacao de ZIP: nome original, grupo da importacao, data do exame (AA.MM.DD) e papel do arquivo. Aditivo e repetivel.
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS nome_origem text;
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS grupo_importacao text;
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS data_exame text;
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS papel text;
CREATE INDEX IF NOT EXISTS odonto_exames_sha_idx ON odonto_exames (empresa_id, client_id, sha256);

-- Unicidade no banco: reenvios simultaneos do mesmo arquivo nao criam registros duplicados.
CREATE UNIQUE INDEX IF NOT EXISTS odonto_exames_unico_arquivo_idx ON odonto_exames (empresa_id, client_id, sha256, nome_arquivo);
