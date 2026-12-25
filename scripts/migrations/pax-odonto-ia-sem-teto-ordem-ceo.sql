-- PAX ODONTO (25/12/2026): ordem ESCRITA do Dr. Caio: "NAO QUERO MAIS QUE IMPONHA LIMITES DE GASTO ... USANDO SEMPRE 3 IAS E 4 STL E 4 GLB".
-- Remove o teto de dolares (US$ 25) e a cota de chamadas (12) SOMENTE da campanha px-real-1924-20261224 (empresa 5). As outras campanhas mantem seus limites.
-- O livro-caixa continua REGISTRANDO cada centavo (pago, reservado, recibo por chamada): deixa de ser limite e continua sendo prova.
-- Aditiva e repetivel. Nada e apagado.
ALTER TABLE odonto_ia_campanhas DROP CONSTRAINT IF EXISTS odonto_ia_campanhas_teto_maximo_ck;
ALTER TABLE odonto_ia_campanhas ADD CONSTRAINT odonto_ia_campanhas_teto_maximo_ck CHECK (
  teto_maximo_usd > 0 AND (
    teto_maximo_usd <= 3
    OR (chave = 'px-e1-24g-ensaio' AND empresa_id = 5 AND teto_maximo_usd <= 10)
    OR (chave = 'px-real-1924-20261224' AND empresa_id = 5)));
ALTER TABLE odonto_ia_campanhas DROP CONSTRAINT IF EXISTS odonto_ia_campanhas_cota_desc_ck;
ALTER TABLE odonto_ia_campanhas ADD CONSTRAINT odonto_ia_campanhas_cota_desc_ck CHECK (
  (cota_desconhecida_autorizada_em IS NULL AND cota_desconhecida_autorizada_por IS NULL AND cota_desconhecida_max_chamadas IS NULL)
  OR (chave = 'px-e1-24g-ensaio' AND empresa_id = 5 AND cota_desconhecida_autorizada_em IS NOT NULL AND length(cota_desconhecida_autorizada_por) > 0 AND cota_desconhecida_max_chamadas BETWEEN 1 AND 6)
  OR (chave = 'px-real-1924-20261224' AND empresa_id = 5 AND cota_desconhecida_autorizada_em IS NOT NULL AND length(cota_desconhecida_autorizada_por) > 0 AND cota_desconhecida_max_chamadas >= 1));
WITH alvo AS (SELECT * FROM odonto_ia_campanhas WHERE chave = 'px-real-1924-20261224' AND empresa_id = 5 AND NOT ativo AND teto_total_usd < 100000),
hist AS (INSERT INTO odonto_ia_campanha_autorizacoes (campanha_id, chave, empresa_id, teto_anterior_usd, teto_novo_usd, pago_usd, reservado_usd, autorizado_por_anterior, autorizado_por, ativo_no_momento)
  SELECT id, chave, empresa_id, teto_total_usd, 100000, pago_usd, reservado_usd, autorizado_por, 'Dr. Caio (titular), ordem de 25/12/2026: sem limite de gasto; sempre 3 IAs, 4 STL e 4 GLB', ativo FROM alvo RETURNING campanha_id)
UPDATE odonto_ia_campanhas c SET teto_maximo_usd = 100000, teto_total_usd = 100000, cota_desconhecida_max_chamadas = 1000,
  autorizado_por = 'Dr. Caio (titular), ordem de 25/12/2026: sem limite de gasto; sempre 3 IAs, 4 STL e 4 GLB', autorizado_em = now()
FROM alvo WHERE c.id = alvo.id;
