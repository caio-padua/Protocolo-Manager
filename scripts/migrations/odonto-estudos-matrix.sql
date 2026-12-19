-- Estudos gravados do MATRIX (lentes e implantes de ESTUDO por cliente e arcada). Aditivo, repetível, só acrescenta versões.
-- Nunca apaga nem sobrescreve: cada gravação é uma versão nova. Sem cobrança, sem envio, sem IA.
CREATE TABLE IF NOT EXISTS odonto_estudos_matrix (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL,
  client_id INTEGER NOT NULL,
  arcada_chave TEXT NOT NULL,
  profissional_id INTEGER,
  versao INTEGER NOT NULL,
  nome TEXT NOT NULL,
  payload JSONB NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, client_id, arcada_chave, versao)
);
CREATE INDEX IF NOT EXISTS odonto_estudos_matrix_cli_idx ON odonto_estudos_matrix (empresa_id, client_id, arcada_chave, versao DESC);
