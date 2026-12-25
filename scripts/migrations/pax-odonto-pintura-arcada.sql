-- PAX PINTURA DA ARCADA (25/12/2026): a IA de imagem pinta gengiva e esmalte nas vistas do STL REAL; a cor volta aos triangulos (id-buffer) e vira a nova separacao dente x gengiva.
-- Aditiva e repetivel; nao altera nenhum estudo, lente ou corte manual. Imagens e marcas por triangulo ficam no armazenamento privado; aqui ficam so os ponteiros, hashes, recibos e custos. So DEV; producao exige ordem escrita do Dr. Caio.
CREATE TABLE IF NOT EXISTS odonto_pinturas_arcada (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  client_id integer NOT NULL,
  exame_stl_id integer NOT NULL,
  stl_sha256 text NOT NULL CHECK (stl_sha256 ~ '^[0-9a-f]{64}$'),
  data_pintura timestamptz NOT NULL DEFAULT now(),
  estado text NOT NULL DEFAULT 'em_andamento' CHECK (estado IN ('em_andamento','concluida','falhou','incerta')),
  motivo text,
  modelo text NOT NULL,
  cores jsonb NOT NULL DEFAULT '{}'::jsonb,
  vistas jsonb NOT NULL DEFAULT '[]'::jsonb,       -- por vista: caminhos, sha256, recibo, tokens, custo, estado
  marcas jsonb NOT NULL DEFAULT '{}'::jsonb,       -- contagens por tecido, caminho do arquivo de marcas por triangulo, parametros
  comparacao jsonb NOT NULL DEFAULT '{}'::jsonb,   -- pintura x corte manual (11 e 21)
  revisao_humana jsonb NOT NULL DEFAULT '{}'::jsonb, -- ajustes do dentista/protetico (nunca aprovacao clinica automatica)
  custo_usd numeric(14, 6) NOT NULL DEFAULT 0,
  campanha_id integer,
  criado_por text
);
CREATE INDEX IF NOT EXISTS idx_odonto_pinturas_cliente ON odonto_pinturas_arcada (client_id, data_pintura DESC);
