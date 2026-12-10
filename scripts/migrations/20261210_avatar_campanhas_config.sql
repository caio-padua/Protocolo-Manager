-- Configuração global do alerta Slack de sucesso das campanhas de avatar.
-- O worker cria o registro inicial (e preserva o valor legado do env) no boot.
CREATE TABLE IF NOT EXISTS avatar_campanhas_config (
  id TEXT PRIMARY KEY CHECK (id = 'global'),
  alerta_sucesso_ativo BOOLEAN NOT NULL DEFAULT TRUE,
  atualizado_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
