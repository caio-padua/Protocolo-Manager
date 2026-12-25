-- PAX REAL (25/12/2026): revisões DERIVADAS de um estudo real, sem nova inferência paga. Aditiva e repetível; nada é apagado nem alterado no estudo original.
-- A revisão 1 é o estudo original (linha em odonto_estudos_reais, intocada). Cada revisão nova guarda evidências novas, o mapa das oito posições (STL1..4 / GLB1..4)
-- e o vínculo da IA 3 anterior com a evidência que ela de fato auditou. Só DEV; produção exige ordem escrita do Dr. Caio.
CREATE TABLE IF NOT EXISTS odonto_estudos_reais_revisoes (
  id serial PRIMARY KEY,
  estudo_id integer NOT NULL REFERENCES odonto_estudos_reais(id),
  empresa_id integer NOT NULL,
  client_id integer NOT NULL,
  revisao integer NOT NULL CHECK (revisao >= 2),
  derivada_de_revisao integer NOT NULL DEFAULT 1,
  data_revisao timestamptz NOT NULL DEFAULT now(),
  data_ref date NOT NULL,
  motivo text NOT NULL,
  evidencias jsonb NOT NULL DEFAULT '{}'::jsonb,
  slots jsonb NOT NULL DEFAULT '{}'::jsonb,
  ia3_vinculo jsonb NOT NULL DEFAULT '{}'::jsonb,
  arquivos jsonb NOT NULL DEFAULT '{}'::jsonb,
  cofre_item_id integer,
  custo_ia_usd numeric(14, 6) NOT NULL DEFAULT 0 CHECK (custo_ia_usd = 0),
  criado_por text,
  UNIQUE (estudo_id, revisao)
);
CREATE INDEX IF NOT EXISTS idx_odonto_estudos_reais_rev_cliente ON odonto_estudos_reais_revisoes (client_id, data_revisao DESC);
