-- PAX REAL (24/12/2026): estudo odontológico REAL com as 3 IAs, gravado por DATA na ficha do cliente.
-- Só DEV (produção exige ordem escrita do Dr. Caio). Aditiva e repetível; nada é apagado nem renomeado.
-- Reversão sem apagar dado: UPDATE odonto_ia_campanhas SET ativo=false WHERE chave='px-real-1924-20261224';

-- 1) Livro-caixa: segunda chave autorizada (teto até US$ 25, ordem escrita do Dr. Caio em 24/12/2026). A chave antiga e o teto padrão de US$ 3 continuam como estavam.
ALTER TABLE odonto_ia_campanhas DROP CONSTRAINT IF EXISTS odonto_ia_campanhas_teto_maximo_ck;
ALTER TABLE odonto_ia_campanhas ADD CONSTRAINT odonto_ia_campanhas_teto_maximo_ck CHECK (
  teto_maximo_usd > 0 AND (
    teto_maximo_usd <= 3
    OR (chave = 'px-e1-24g-ensaio' AND empresa_id = 5 AND teto_maximo_usd <= 10)
    OR (chave = 'px-real-1924-20261224' AND empresa_id = 5 AND teto_maximo_usd <= 25)));
ALTER TABLE odonto_ia_campanhas DROP CONSTRAINT IF EXISTS odonto_ia_campanhas_cota_desc_ck;
ALTER TABLE odonto_ia_campanhas ADD CONSTRAINT odonto_ia_campanhas_cota_desc_ck CHECK (
  (cota_desconhecida_autorizada_em IS NULL AND cota_desconhecida_autorizada_por IS NULL AND cota_desconhecida_max_chamadas IS NULL)
  OR (chave = 'px-e1-24g-ensaio' AND empresa_id = 5 AND cota_desconhecida_autorizada_em IS NOT NULL AND length(cota_desconhecida_autorizada_por) > 0 AND cota_desconhecida_max_chamadas BETWEEN 1 AND 6)
  OR (chave = 'px-real-1924-20261224' AND empresa_id = 5 AND cota_desconhecida_autorizada_em IS NOT NULL AND length(cota_desconhecida_autorizada_por) > 0 AND cota_desconhecida_max_chamadas BETWEEN 1 AND 12));

-- 2) Estudo real: uma linha por execução, com data, entradas (hashes), medidas do STL, saída das 3 IAs, recibos e custo.
CREATE TABLE IF NOT EXISTS odonto_estudos_reais (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  client_id integer NOT NULL,
  numero integer NOT NULL,
  data_estudo timestamptz NOT NULL DEFAULT now(),
  data_ref date NOT NULL,
  estado text NOT NULL DEFAULT 'em_andamento' CHECK (estado IN ('em_andamento', 'consolidado', 'falhou', 'incerto')),
  motivo text,
  campanha_chave text,
  entradas jsonb NOT NULL DEFAULT '{}'::jsonb,
  medidas jsonb,
  alinhamento jsonb,
  ia1 jsonb, ia2 jsonb, ia3 jsonb,
  chamadas jsonb NOT NULL DEFAULT '[]'::jsonb,
  custo_usd numeric(14, 6) NOT NULL DEFAULT 0,
  parecer text,
  arquivos jsonb NOT NULL DEFAULT '{}'::jsonb,
  cofre_item_id integer,
  criado_por text,
  UNIQUE (empresa_id, client_id, numero)
);
CREATE INDEX IF NOT EXISTS idx_odonto_estudos_reais_cliente ON odonto_estudos_reais (client_id, data_estudo DESC);
