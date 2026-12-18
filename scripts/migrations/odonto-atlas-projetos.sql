-- Projetos do Atlas 4D (implante, pino, lente, luz). Aditivo; sem cliente, sem cobrança.
CREATE TABLE IF NOT EXISTS odonto_atlas_projetos (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL,
  profissional_id INTEGER,
  nome TEXT NOT NULL,
  versao INTEGER NOT NULL,
  payload JSONB NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS odonto_atlas_projetos_emp_idx ON odonto_atlas_projetos (empresa_id, profissional_id, versao DESC);
