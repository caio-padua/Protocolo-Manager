-- PX-ODONTO-08-R3: aceite por dente sem duplicidade sob concorrência. Aditivo e repetível. Só DEV. Nada é apagado nem reescrito.
-- Defeito do E1 encontrado pelo teste de duas abas: a conferência "esta decisão já está vigente?" e a gravação eram duas instruções separadas,
-- então dois cliques simultâneos passavam juntos pela conferência e gravavam dois registros iguais.
-- Correção: cada registro por dente guarda o id do registro anterior do MESMO dente (0 = nenhum). Um índice único parcial impede dois registros
-- com o mesmo anterior: o segundo clique simultâneo falha no banco e o servidor devolve o registro que o primeiro gravou (repetido).
-- Registros antigos ficam com anterior_id nulo e fora do índice. Reversão: DROP INDEX protetico_aceite_fdi_cadeia_uq (a coluna pode ficar).
ALTER TABLE protetico_caso_aceites ADD COLUMN IF NOT EXISTS anterior_id integer;
CREATE UNIQUE INDEX IF NOT EXISTS protetico_aceite_fdi_cadeia_uq ON protetico_caso_aceites (caso_id, fdi, anterior_id) WHERE fdi IS NOT NULL AND anterior_id IS NOT NULL;
