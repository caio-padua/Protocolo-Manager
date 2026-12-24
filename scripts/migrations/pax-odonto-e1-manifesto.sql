-- PX-ODONTO-08 (E1), item 4: MANIFESTO ÚNICO VERSIONADO (4 STL, 2 GLB, 3 papéis de IA) calculado no servidor. Aditiva e repetível. Só DEV nesta onda.
-- Pré-requisitos: clients, odonto_exames, odonto_resultados_3d (migração 20261214_odonto_motor.sql).
-- Nada é apagado nem renomeado. Reversão sem apagar dado:
--   ALTER TABLE odonto_manifestos RENAME TO odonto_manifestos_desativada;  (e o mesmo para odonto_manifesto_conferencias e odonto_ia_saidas)
--   O parâmetro aceita_duble_homologacao = 0 já impede que resultado de dublê libere saída.

-- 1) Parâmetros (Zero Hardcode): limites de posição, escala, orientação, margem e GLB ficam no banco. Valores iniciais são de HOMOLOGAÇÃO SINTÉTICA;
--    o valor clínico definitivo é decisão do Dr. Caio com o laboratório. A tela administrativa de edição ainda NÃO existe (pendência declarada).
CREATE TABLE IF NOT EXISTS odonto_manifesto_parametros (
  chave text PRIMARY KEY,
  valor numeric NOT NULL,
  unidade text NOT NULL,
  descricao text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
INSERT INTO odonto_manifesto_parametros (chave, valor, unidade, descricao) VALUES
  ('tolerancia_escala_mm', 0.5, 'mm', 'Diferença máxima, eixo a eixo, entre as dimensões do STL3 (projeto) e do STL4 (peça). Acima disso a escala ou a unidade está errada.'),
  ('tolerancia_posicao_mm', 1.0, 'mm', 'Distância máxima entre o centro da caixa do STL3 e o do STL4. Acima disso a peça está deslocada do projeto.'),
  ('tolerancia_arcada_mm', 1.0, 'mm', 'Folga com que o centro de STL2, STL3, STL4 e GLB2 pode sair da caixa do STL1 (arcada original) e ainda contar como "dentro da arcada".'),
  ('tolerancia_glb_mm', 1.0, 'mm', 'Diferença máxima, em cada canto, entre a caixa do GLB1 (cockpit leve) e a caixa do STL1 (arcada original).'),
  ('dimensao_maior_eixo_minima_mm', 3, 'mm', 'Menor valor aceito para o maior eixo de um dente ou peça (STL3 e STL4). Abaixo disso a unidade provavelmente está errada.'),
  ('dimensao_maior_eixo_maxima_mm', 20, 'mm', 'Maior valor aceito para o maior eixo de um dente ou peça (STL3 e STL4). Acima disso a unidade provavelmente está errada.'),
  ('volume_minimo_mm3', 1, 'mm3', 'Volume mínimo com sinal. Volume negativo ou nulo indica normais para dentro (peça invertida) ou casca vazia.'),
  ('margem_lente_minima_mm', 0.3, 'mm', 'Espessura mínima da margem da lente medida pelo servidor no STL4 relido. Valor de partida sintético: confirmar com o laboratório.'),
  ('margem_grade_amostras', 48, 'amostras por lado', 'Resolução da medida da margem: grade de raios por lado, lançados ao longo do menor eixo do STL4.'),
  ('margem_amostras_minimas', 20, 'amostras', 'Mínimo de amostras válidas na borda para a medida da margem valer. Abaixo disso a margem fica "não medida" e bloqueia a saída.'),
  ('glb_unidade_para_mm', 1, 'mm por unidade', 'Fator para converter as coordenadas do GLB em milímetros (1 = o GLB já está em mm; 1000 = o GLB está em metros).'),
  ('glb2_camadas_minimas', 2, 'camadas', 'Número mínimo de camadas (nós nomeados) no GLB2, o plano de tratamento em camadas.'),
  ('aceita_duble_homologacao', 0, '0 ou 1', 'Se 1, resultado de IA produzido por dublê de teste conta como presente. Em 0, só provedor real libera a saída. Ligar apenas na homologação sintética.')
ON CONFLICT (chave) DO NOTHING;

-- 2) Saída de cada IA, gravada pelo servidor no momento da execução (papel + hash canônico da saída). Só se acrescenta.
CREATE TABLE IF NOT EXISTS odonto_ia_saidas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  caso_chave text NOT NULL,
  papel text NOT NULL CHECK (papel IN ('visao', 'projeto', 'auditoria')),
  saida jsonb NOT NULL,
  saida_sha256 text NOT NULL CHECK (saida_sha256 ~ '^[0-9a-f]{64}$'),
  provedor_identificacao text NOT NULL,
  duble boolean NOT NULL,
  fdis integer[] NOT NULL DEFAULT '{}',
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS odonto_ia_saidas_idx ON odonto_ia_saidas (empresa_id, caso_chave, papel, id DESC);

-- 3) Manifesto por clínica + ordem + dente (FDI), versionado. O selo é o SHA-256 do conteúdo canônico: mudou arquivo, peça ativa ou saída de IA, o selo muda.
CREATE TABLE IF NOT EXISTS odonto_manifestos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  client_id integer NOT NULL REFERENCES clients(id),
  ordem_ref text NOT NULL,
  fdi integer NOT NULL CHECK (fdi BETWEEN 11 AND 85),
  versao integer NOT NULL CHECK (versao >= 1),
  slots jsonb NOT NULL,
  papeis jsonb NOT NULL,
  peca_versao integer,
  peca_sha256 text CHECK (peca_sha256 IS NULL OR peca_sha256 ~ '^[0-9a-f]{64}$'),
  verificacoes jsonb NOT NULL,
  sem_bloqueios boolean NOT NULL,
  selo_sha256 text NOT NULL CHECK (selo_sha256 ~ '^[0-9a-f]{64}$'),
  criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT odonto_manifesto_versao_unica UNIQUE (empresa_id, ordem_ref, fdi, versao)
);

-- 4) Cada pedido de saída fica registrado (permitido ou bloqueado, com os motivos). Só se acrescenta.
CREATE TABLE IF NOT EXISTS odonto_manifesto_conferencias (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  manifesto_id integer NOT NULL REFERENCES odonto_manifestos(id),
  fdi_pedido integer NOT NULL,
  permitido boolean NOT NULL,
  bloqueios jsonb NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION odonto_e1_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser alterado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' AND OLD.empresa_id < 990000 THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser apagado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_ia_saidas_so_acrescenta ON odonto_ia_saidas;
CREATE TRIGGER odonto_ia_saidas_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_ia_saidas FOR EACH ROW EXECUTE FUNCTION odonto_e1_so_acrescenta();
DROP TRIGGER IF EXISTS odonto_manifestos_so_acrescenta ON odonto_manifestos;
CREATE TRIGGER odonto_manifestos_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_manifestos FOR EACH ROW EXECUTE FUNCTION odonto_e1_so_acrescenta();
DROP TRIGGER IF EXISTS odonto_manifesto_conferencias_so_acrescenta ON odonto_manifesto_conferencias;
CREATE TRIGGER odonto_manifesto_conferencias_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_manifesto_conferencias FOR EACH ROW EXECUTE FUNCTION odonto_e1_so_acrescenta();
