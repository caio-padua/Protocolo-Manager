-- REVERSÃO da migração odonto-linha-unica.sql. NÃO EXECUTAR sem ordem escrita do Dr. Caio. Só DEV.
-- Regra de Ouro: NÃO apaga dado. As tabelas são renomeadas e ficam guardadas; o código volta com git revert dos commits da frente A.
BEGIN;
ALTER TABLE IF EXISTS odonto_linha_unica_versoes RENAME TO odonto_linha_unica_versoes_arquivada_20261223;
ALTER TABLE IF EXISTS odonto_linha_unica_casos RENAME TO odonto_linha_unica_casos_arquivada_20261223;
COMMIT;
