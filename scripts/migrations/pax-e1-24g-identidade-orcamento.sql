-- PX-E1-24G (aditivo ao 24F): identidade da rodada por modo/configuração, origem oficial por chamada, camadas com papel nos GLB, livro-caixa da campanha de inferência (teto cumulativo).
-- Só DEV (produção exige ordem escrita do Dr. Caio). Aditiva e repetível; nada é apagado nem renomeado.
-- Pré-requisito: pax-e1-24f-rodadas.sql.
-- Reversão sem apagar dado:
--   UPDATE odonto_ia_campanhas SET ativo = false, encerrada_em = COALESCE(encerrada_em, now());   (nenhuma campanha ativa: nenhuma chamada oficial passa)
--   UPDATE odonto_ia_limites SET ativo = false;  UPDATE odonto_ia_config SET ativo = false;

-- 1) Papéis das camadas do GLB (declarados no envio autenticado e conferidos pelo servidor contra o arquivo).
ALTER TABLE odonto_resultados_3d ADD COLUMN IF NOT EXISTS camadas_papeis jsonb;

-- 2) Preço conferido em fonte oficial: texto da fonte e data. Sem os dois, a chamada oficial é bloqueada (preço não verificado).
ALTER TABLE odonto_ia_config ADD COLUMN IF NOT EXISTS preco_fonte text;
ALTER TABLE odonto_ia_config ADD COLUMN IF NOT EXISTS preco_verificado_em timestamptz;

-- 3) Rodada: modo efetivo e identidade completa. envelope_sha256 passa a guardar o hash da IDENTIDADE (modo, contrato, instruções, configuração, arquivos).
--    Rodadas antigas (24F) ficam com modo nulo e o hash antigo; não colidem com as novas.
ALTER TABLE odonto_ia_rodadas ADD COLUMN IF NOT EXISTS modo text;
ALTER TABLE odonto_ia_rodadas ADD COLUMN IF NOT EXISTS identidade jsonb;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_rodadas_modo_ck') THEN
    ALTER TABLE odonto_ia_rodadas ADD CONSTRAINT odonto_ia_rodadas_modo_ck CHECK (modo IS NULL OR modo IN ('real', 'local_declarado', 'duble'));
  END IF;
END $do$;

-- 4) Campanha: teto CUMULATIVO (paga + ainda reservada <= teto), no banco, para valer em concorrência e após reinício. O teto não passa de US$ 3 por construção.
CREATE TABLE IF NOT EXISTS odonto_ia_campanhas (
  id serial PRIMARY KEY,
  chave text NOT NULL UNIQUE,
  empresa_id integer NOT NULL,
  ativo boolean NOT NULL DEFAULT false,
  teto_total_usd numeric(12, 4) NOT NULL CHECK (teto_total_usd >= 0 AND teto_total_usd <= 3),
  pago_usd numeric(14, 6) NOT NULL DEFAULT 0 CHECK (pago_usd >= 0),
  reservado_usd numeric(14, 6) NOT NULL DEFAULT 0 CHECK (reservado_usd >= 0),
  CONSTRAINT odonto_ia_campanhas_soma_ck CHECK (pago_usd + reservado_usd <= teto_total_usd),
  autorizado_por text NOT NULL CHECK (length(autorizado_por) > 0),
  autorizado_em timestamptz NOT NULL DEFAULT now(),
  preco_verificado_em timestamptz,
  preco_fonte text,
  cota_verificada_em timestamptz,
  cota_fonte text,
  bloqueio text,
  encerrada_em timestamptz,
  motivo_encerramento text
);

-- 5) Chamada: origem, destino (sem credencial), campanha e reaproveitamento. Reaproveitada NUNCA conta como inferência nova.
ALTER TABLE odonto_ia_chamadas ADD COLUMN IF NOT EXISTS origem_tipo text;
ALTER TABLE odonto_ia_chamadas ADD COLUMN IF NOT EXISTS destino text;
ALTER TABLE odonto_ia_chamadas ADD COLUMN IF NOT EXISTS campanha_id integer;
ALTER TABLE odonto_ia_chamadas ADD COLUMN IF NOT EXISTS reaproveitada_de integer;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_chamadas_origem_ck') THEN
    ALTER TABLE odonto_ia_chamadas ADD CONSTRAINT odonto_ia_chamadas_origem_ck CHECK (origem_tipo IS NULL OR origem_tipo IN ('oficial', 'local_declarado', 'duble', 'nao_oficial', 'ausente'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_chamadas_campanha_fk') THEN
    ALTER TABLE odonto_ia_chamadas ADD CONSTRAINT odonto_ia_chamadas_campanha_fk FOREIGN KEY (campanha_id) REFERENCES odonto_ia_campanhas (id);
  END IF;
END $do$;

-- 6) No máximo UMA campanha ativa por vez em todo o sistema (o orçamento de ensaio é único).
CREATE UNIQUE INDEX IF NOT EXISTS odonto_ia_campanhas_uma_ativa_idx ON odonto_ia_campanhas ((true)) WHERE ativo;
