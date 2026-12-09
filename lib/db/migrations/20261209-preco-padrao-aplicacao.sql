-- 09/12/2026: preço-padrão de venda POR APLICAÇÃO, fixo por clínica.
-- Só amplia a lista de origens aceitas em preco_publicado. Nenhum dado é alterado; idempotente.
DO $$
BEGIN
  IF to_regclass('preco_publicado') IS NOT NULL THEN
    ALTER TABLE preco_publicado DROP CONSTRAINT IF EXISTS preco_publicado_valores_ck;
    ALTER TABLE preco_publicado ADD CONSTRAINT preco_publicado_valores_ck
      CHECK (preco_centavos >= 0 AND origem IN ('auto','aplicar_agora','congelamento','padrao_comercial'));
  END IF;
END $$;
