-- PX-E1-24H-L10 (aditivo): autorização EXPLÍCITA e RESTRITA de tentativa limitada com a cota de créditos Replit DESCONHECIDA.
-- O titular (Dr. Caio) autorizou usar os créditos Replit AI Integrations da própria conta, sem consultar a tela Usage antes; a disponibilidade é decidida pela plataforma.
-- Isto NÃO falseia cota_verificada_em (continua vazio), NÃO altera o teto, o pior custo, a reserva atômica nem as proteções globais. Só vale para a campanha px-e1-24g-ensaio (empresa 5) e para um número fechado de chamadas.
-- Só DEV. Repetível. Nada é apagado.
ALTER TABLE odonto_ia_campanhas ADD COLUMN IF NOT EXISTS cota_desconhecida_autorizada_em timestamptz;
ALTER TABLE odonto_ia_campanhas ADD COLUMN IF NOT EXISTS cota_desconhecida_autorizada_por text;
ALTER TABLE odonto_ia_campanhas ADD COLUMN IF NOT EXISTS cota_desconhecida_max_chamadas integer;
ALTER TABLE odonto_ia_campanhas DROP CONSTRAINT IF EXISTS odonto_ia_campanhas_cota_desc_ck;
ALTER TABLE odonto_ia_campanhas ADD CONSTRAINT odonto_ia_campanhas_cota_desc_ck CHECK (
  (cota_desconhecida_autorizada_em IS NULL AND cota_desconhecida_autorizada_por IS NULL AND cota_desconhecida_max_chamadas IS NULL)
  OR (chave = 'px-e1-24g-ensaio' AND empresa_id = 5 AND cota_desconhecida_autorizada_em IS NOT NULL AND length(cota_desconhecida_autorizada_por) > 0 AND cota_desconhecida_max_chamadas BETWEEN 1 AND 6));
