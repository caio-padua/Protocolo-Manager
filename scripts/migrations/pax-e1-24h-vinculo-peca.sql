-- PX-E1-24H (aditivo ao 24F/24G): vínculo IMUTÁVEL entre a proposta da IA 2, a peça reconstruída e reaberta (STL4 e GLB4), as medidas e os mapas entregues à IA 3.
-- Só DEV (produção exige ordem escrita do Dr. Caio). Aditiva e repetível; nada é apagado nem renomeado.
-- Pré-requisito: pax-e1-24f-rodadas.sql.
-- Reversão sem apagar dado: nenhuma. A tabela só é lida/escrita pelo passo 24H; para desligar o efeito basta não executar o passo (a regra de consolidação do código é que exige o vínculo).
CREATE TABLE IF NOT EXISTS odonto_ia_vinculos_peca (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  caso_chave text NOT NULL,
  rodada_id integer NOT NULL,
  revisao integer NOT NULL CHECK (revisao >= 1),
  fdi integer NOT NULL CHECK (fdi BETWEEN 11 AND 85),
  origem text NOT NULL CHECK (origem IN ('receita', 'baseline')),
  proposta_sha256 text CHECK (proposta_sha256 IS NULL OR proposta_sha256 ~ '^[0-9a-f]{64}$'),
  espessura_pedida_mm numeric(8, 4) NOT NULL CHECK (espessura_pedida_mm > 0),
  stl4_sha256 text NOT NULL CHECK (stl4_sha256 ~ '^[0-9a-f]{64}$'),
  glb4_sha256 text NOT NULL CHECK (glb4_sha256 ~ '^[0-9a-f]{64}$'),
  medidas_sha256 text NOT NULL CHECK (medidas_sha256 ~ '^[0-9a-f]{64}$'),
  mapas_sha256 jsonb NOT NULL,
  parametros jsonb NOT NULL,
  projeto_saida_sha256 text NOT NULL CHECK (projeto_saida_sha256 ~ '^[0-9a-f]{64}$'),
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (rodada_id, fdi),
  FOREIGN KEY (rodada_id, empresa_id) REFERENCES odonto_ia_rodadas (id, empresa_id),
  CHECK ((origem = 'receita') = (proposta_sha256 IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS odonto_ia_vinculos_peca_caso_idx ON odonto_ia_vinculos_peca (empresa_id, caso_chave, fdi, revisao);
CREATE OR REPLACE FUNCTION odonto_ia_vinculos_peca_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'odonto_ia_vinculos_peca é imutável: o vínculo entre proposta, peça e medidas não pode ser alterado nem apagado';
END $$;
DROP TRIGGER IF EXISTS odonto_ia_vinculos_peca_imutavel_tg ON odonto_ia_vinculos_peca;
CREATE TRIGGER odonto_ia_vinculos_peca_imutavel_tg BEFORE UPDATE OR DELETE ON odonto_ia_vinculos_peca FOR EACH ROW EXECUTE FUNCTION odonto_ia_vinculos_peca_imutavel();
