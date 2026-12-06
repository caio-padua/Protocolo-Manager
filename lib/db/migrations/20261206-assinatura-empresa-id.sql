-- Assinaturas multiclinica (aditiva, sem perda de historico).
-- empresa_id da solicitacao = empresa do cliente (clients.empresa_id). Linhas sem cliente
-- ou com cliente sem empresa ficam NULL e sao bloqueadas pelas rotas (404 uniforme).
ALTER TABLE assinatura_solicitacoes ADD COLUMN IF NOT EXISTS empresa_id integer;
ALTER TABLE assinatura_templates ADD COLUMN IF NOT EXISTS empresa_id integer; -- NULL = modelo da plataforma
UPDATE assinatura_solicitacoes s SET empresa_id = c.empresa_id
  FROM clients c WHERE c.id = s.paciente_id AND s.empresa_id IS NULL AND c.empresa_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS assinatura_solicitacoes_empresa_idx ON assinatura_solicitacoes (empresa_id, criado_em DESC);
