-- Pedido de compra e cotação: somente tabelas novas (Regra de Ouro: nada existente é alterado).
-- Idempotente. Depende de: empresas, professionals, fornecedores_cadastrados, substance_variantes, substances.
BEGIN;

-- Classificação humana do fornecedor para a compra. Sem linha = "sem classificação" (nunca adivinhada).
CREATE TABLE IF NOT EXISTS fornecedor_tipo_compra (
  empresa_id integer NOT NULL REFERENCES empresas(id),
  fornecedor_id integer NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('manipulacao','injetavel')),
  profissional_id integer REFERENCES professionals(id),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, fornecedor_id),
  FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES fornecedores_cadastrados(empresa_id, id)
);

CREATE TABLE IF NOT EXISTS pedidos_compra (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  fornecedor_id integer NOT NULL,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','aprovado','exportado','recebido','cancelado')),
  observacao text,
  total_centavos bigint NOT NULL DEFAULT 0 CHECK (total_centavos >= 0),
  criado_por integer REFERENCES professionals(id),
  aprovado_por integer REFERENCES professionals(id),
  aprovado_em timestamptz,
  exportado_em timestamptz,
  recebido_em timestamptz,
  cancelado_em timestamptz,
  versao integer NOT NULL DEFAULT 1,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES fornecedores_cadastrados(empresa_id, id),
  CONSTRAINT pedidos_compra_aprovacao_ck CHECK (
    status IN ('rascunho','cancelado') OR (aprovado_por IS NOT NULL AND aprovado_em IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS pedidos_compra_empresa_id_uq ON pedidos_compra (empresa_id, id);
CREATE INDEX IF NOT EXISTS pedidos_compra_empresa_status_idx ON pedidos_compra (empresa_id, status, id DESC);

CREATE TABLE IF NOT EXISTS pedido_compra_itens (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  pedido_id integer NOT NULL,
  variante_id integer NOT NULL,
  substance_id integer NOT NULL REFERENCES substances(id),
  descricao text NOT NULL,
  caixas integer NOT NULL CHECK (caixas BETWEEN 1 AND 9999),
  quantidade_embalagem integer NOT NULL CHECK (quantidade_embalagem > 0),
  custo_embalagem_centavos integer NOT NULL CHECK (custo_embalagem_centavos >= 0),
  custo_unitario_centavos integer NOT NULL CHECK (custo_unitario_centavos >= 0),
  necessidade_unidades integer NOT NULL DEFAULT 0,
  preco_em timestamptz,
  preco_documento text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (empresa_id, pedido_id) REFERENCES pedidos_compra(empresa_id, id),
  FOREIGN KEY (empresa_id, variante_id) REFERENCES substance_variantes(empresa_id, id),
  CONSTRAINT pedido_compra_itens_variante_uq UNIQUE (pedido_id, variante_id)
);

CREATE TABLE IF NOT EXISTS pedido_compra_eventos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  pedido_id integer NOT NULL,
  tipo text NOT NULL,
  profissional_id integer REFERENCES professionals(id),
  detalhe jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (empresa_id, pedido_id) REFERENCES pedidos_compra(empresa_id, id)
);
CREATE INDEX IF NOT EXISTS pedido_compra_eventos_pedido_idx ON pedido_compra_eventos (empresa_id, pedido_id, id);

-- Ambientes que já criaram a tabela antes do estado "recebido": ajuste aditivo e idempotente.
ALTER TABLE pedidos_compra ADD COLUMN IF NOT EXISTS recebido_em timestamptz;
ALTER TABLE pedidos_compra DROP CONSTRAINT IF EXISTS pedidos_compra_status_check;
ALTER TABLE pedidos_compra ADD CONSTRAINT pedidos_compra_status_check
  CHECK (status IN ('rascunho','aprovado','exportado','recebido','cancelado'));
COMMIT;
