-- Limites de estoque por substância e frete por pedido de compra.
-- Somente colunas novas com valor padrão (Regra de Ouro: nada existente é apagado ou reescrito). Idempotente.
-- Mínimo 20 e máximo 60 nascem em todas as substâncias já cadastradas pelo valor padrão da coluna.
BEGIN;

ALTER TABLE substances ADD COLUMN IF NOT EXISTS estoque_minimo integer NOT NULL DEFAULT 20;
ALTER TABLE substances ADD COLUMN IF NOT EXISTS estoque_maximo integer NOT NULL DEFAULT 60;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'substances_estoque_limites_ck') THEN
    ALTER TABLE substances ADD CONSTRAINT substances_estoque_limites_ck
      CHECK (estoque_minimo >= 0 AND estoque_maximo >= estoque_minimo AND estoque_maximo <= 99999);
  END IF;
END $$;

ALTER TABLE pedidos_compra ADD COLUMN IF NOT EXISTS frete_centavos bigint NOT NULL DEFAULT 0;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pedidos_compra_frete_ck') THEN
    ALTER TABLE pedidos_compra ADD CONSTRAINT pedidos_compra_frete_ck CHECK (frete_centavos >= 0 AND frete_centavos <= 100000000);
  END IF;
END $$;

COMMIT;
