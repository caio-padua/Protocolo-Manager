-- REVERSÃO da migração 20261220f (PAX DentalWorks, etapa 4, passo 1). NÃO EXECUTAR sem ordem escrita do Dr. Caio.
-- Devolve as tabelas protetico_* ao estado registrado em generated-artifacts/dentalworks-retorno-20261220/ (7 casos, 7 linhas de histórico, 6 itens de estoque).
-- Atenção: remove também qualquer caso, histórico ou estoque criado DEPOIS desta migração na empresa 143. Antes, copiar os dados atuais:
--   pg_dump "$DATABASE_URL" --data-only --inserts -t protetico_casos -t protetico_caso_historico -t protetico_estoque > copia-antes-de-reverter.sql
-- Só DEV. O código volta com: git checkout dentalworks-antes-jornada-20261220 -- artifacts specs (ou git revert dos commits desta etapa).

BEGIN;
DELETE FROM protetico_caso_historico WHERE empresa_id = 143 AND (id > 7 OR caso_id > 7);
DELETE FROM protetico_casos WHERE empresa_id = 143 AND id > 7;
DELETE FROM protetico_estoque WHERE empresa_id = 143 AND id > 6;
ALTER TABLE protetico_casos DROP CONSTRAINT IF EXISTS protetico_casos_quantidade_check;
ALTER TABLE protetico_casos DROP COLUMN IF EXISTS quantidade;
COMMIT;
