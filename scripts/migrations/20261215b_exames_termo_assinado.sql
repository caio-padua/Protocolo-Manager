-- Terceiro nivel de rigor (nome e CPF) e via assinada do termo (PDF) guardada para download.
ALTER TABLE exame_rigor_config DROP CONSTRAINT IF EXISTS exame_rigor_config_rigor_check;
ALTER TABLE exame_rigor_config ADD CONSTRAINT exame_rigor_config_rigor_check CHECK (rigor IN ('nome','nome_cpf','completo'));
ALTER TABLE exame_upload_consentimento ADD COLUMN IF NOT EXISTS nome_digitado text;
ALTER TABLE exame_upload_consentimento ADD COLUMN IF NOT EXISTS codigo_autenticidade text;
ALTER TABLE exame_upload_consentimento ADD COLUMN IF NOT EXISTS pdf_path text;
ALTER TABLE exame_upload_consentimento ADD COLUMN IF NOT EXISTS pdf_sha256 text;
CREATE INDEX IF NOT EXISTS exame_upload_consentimento_nivel_idx ON exame_upload_consentimento (client_id, rigor_aplicado, versao_termo);
