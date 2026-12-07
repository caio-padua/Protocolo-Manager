-- Expansão aditiva. NULL mantém o reconhecimento de vínculos documentais legados;
-- true/false são decisões explícitas e prevalecem sobre esse reconhecimento.
ALTER TABLE fornecedores_cadastrados
  ADD COLUMN IF NOT EXISTS fornece_insumos boolean,
  ADD COLUMN IF NOT EXISTS fornece_substancias boolean;
