-- PX-ODONTO-08-R3 (aditivo ao E1): perfil EXP (4 STL + 4 GLB), vínculo de cada GLB ao STL de origem, vínculo de cada execução de IA à própria entrada,
-- limites de leitura do GLB e tolerâncias de superfície no banco (Zero Hardcode). Aditiva e repetível. Só DEV (produção exige ordem escrita do Dr. Caio).
-- Pré-requisitos: pax-odonto-e1-manifesto.sql, pax-odonto-e1-elo-aceite.sql, 20261214_odonto_motor.sql.
-- Nada é apagado nem renomeado; todas as colunas novas são anuláveis ou têm padrão que reproduz o comportamento do E1 (perfil 'legado', contrato 1).
-- Reversão sem apagar dado:
--   UPDATE odonto_manifesto_parametros SET valor = 0 WHERE chave = 'perfil_exp_habilitado';     (desliga o perfil EXP para todas as clínicas)
--   UPDATE odonto_manifesto_perfil_empresa SET ativo = false;                                    (desautoriza cada clínica)
--   UPDATE odonto_manifesto_parametros SET valor = 0 WHERE chave = 'glb_recusar_invalido_no_envio'; (volta a aceitar GLB com limite falso no envio)
--   As colunas novas ficam sem uso; o perfil 'legado' continua lendo e selando exatamente como no E1.

-- 1) O manifesto passa a dizer de qual PERFIL e de qual versão de CONTRATO ele é. versao continua sendo a REVISÃO do conteúdo (nova versão a cada mudança).
ALTER TABLE odonto_manifestos ADD COLUMN IF NOT EXISTS perfil text NOT NULL DEFAULT 'legado';
ALTER TABLE odonto_manifestos ADD COLUMN IF NOT EXISTS contrato_versao integer NOT NULL DEFAULT 1;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_manifestos_perfil_ck') THEN
    ALTER TABLE odonto_manifestos ADD CONSTRAINT odonto_manifestos_perfil_ck CHECK (perfil IN ('legado', 'exp') AND ((perfil = 'legado' AND contrato_versao = 1) OR (perfil = 'exp' AND contrato_versao = 2)));
  END IF;
END $do$;

-- 2) Clínicas autorizadas a usar o perfil EXP (além do interruptor global perfil_exp_habilitado). Quem decide é o servidor, nunca o corpo da requisição.
CREATE TABLE IF NOT EXISTS odonto_manifesto_perfil_empresa (
  empresa_id integer NOT NULL,
  perfil text NOT NULL CHECK (perfil IN ('exp')),
  ativo boolean NOT NULL DEFAULT true,
  autorizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, perfil)
);

-- 3) Cada GLB guarda a FINALIDADE (glb1 a glb4) e o hash do STL de origem calculado pelo servidor no momento do envio. Colunas nulas = GLB do E1 (sem prova de origem).
ALTER TABLE odonto_resultados_3d ADD COLUMN IF NOT EXISTS finalidade text;
ALTER TABLE odonto_resultados_3d ADD COLUMN IF NOT EXISTS origem_sha256 text;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_resultados_3d_finalidade_ck') THEN
    ALTER TABLE odonto_resultados_3d ADD CONSTRAINT odonto_resultados_3d_finalidade_ck CHECK (finalidade IS NULL OR finalidade IN ('glb1', 'glb2', 'glb3', 'glb4'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_resultados_3d_origem_ck') THEN
    ALTER TABLE odonto_resultados_3d ADD CONSTRAINT odonto_resultados_3d_origem_ck CHECK (origem_sha256 IS NULL OR origem_sha256 ~ '^[0-9a-f]{64}$');
  END IF;
END $do$;

-- 4) Cada execução de IA fica ligada à SUA entrada: hash da entrada, versão do contrato, modelo e hash da saída do papel anterior (cadeia visão -> projeto -> auditoria).
ALTER TABLE odonto_ia_saidas ADD COLUMN IF NOT EXISTS entrada_sha256 text;
ALTER TABLE odonto_ia_saidas ADD COLUMN IF NOT EXISTS contrato_versao integer;
ALTER TABLE odonto_ia_saidas ADD COLUMN IF NOT EXISTS modelo text;
ALTER TABLE odonto_ia_saidas ADD COLUMN IF NOT EXISTS origem_sha256 text;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_saidas_entrada_ck') THEN
    ALTER TABLE odonto_ia_saidas ADD CONSTRAINT odonto_ia_saidas_entrada_ck CHECK ((entrada_sha256 IS NULL OR entrada_sha256 ~ '^[0-9a-f]{64}$') AND (origem_sha256 IS NULL OR origem_sha256 ~ '^[0-9a-f]{64}$'));
  END IF;
END $do$;

-- 5) Parâmetros novos (Zero Hardcode). Valores de partida de HOMOLOGAÇÃO SINTÉTICA: confirmar com o laboratório antes de qualquer uso clínico. Tela administrativa ainda NÃO existe.
INSERT INTO odonto_manifesto_parametros (chave, valor, unidade, descricao) VALUES
  ('perfil_exp_habilitado', 0, '0 ou 1', 'Interruptor global do perfil EXP (4 STL + 4 GLB). Em 0 nenhuma clínica o usa, mesmo autorizada.'),
  ('glb_recusar_invalido_no_envio', 1, '0 ou 1', 'Se 1, o envio de GLB cujos vértices não batem com os limites declarados (ou truncado, ou com número não finito) é recusado e nada é gravado nem medido.'),
  ('glb_max_bytes', 209715200, 'bytes', 'Maior GLB que o servidor confere. Acima disso fica "não verificável" (nunca válido).'),
  ('glb_max_json_bytes', 2000000, 'bytes', 'Maior bloco JSON de um GLB que o servidor confere.'),
  ('glb_max_nos', 512, 'nós', 'Maior número de nós de um GLB que o servidor confere.'),
  ('glb_max_acessores', 1024, 'acessores', 'Maior número de acessores de um GLB que o servidor confere.'),
  ('glb_max_vertices', 4000000, 'vértices', 'Maior número de vértices de um acessor de posição que o servidor confere.'),
  ('superficie_amostras_max', 400000, 'amostras', 'Orçamento de amostras por sentido na comparação de superfícies (GLB x STL).'),
  ('superficie_triangulos_max', 300000, 'triângulos', 'Maior superfície (em triângulos) que a comparação aceita. Acima disso a comparação fica "não medida" e bloqueia.'),
  ('superficie_celulas_mapa', 8, 'células por eixo', 'Resolução do mapa de desvios (1 a 32).'),
  ('tolerancia_superficie_glb1_mm', 0.5, 'mm', 'GLB1 (original leve) x STL1: maior distância entre as duas superfícies, nos dois sentidos. Leve = simplificado, por isso a folga é maior.'),
  ('tolerancia_superficie_glb2_mm', 0.2, 'mm', 'GLB2 (superfícies de estudo) x STL2: maior distância entre as duas superfícies, nos dois sentidos.'),
  ('tolerancia_cobertura_glb3_mm', 0.2, 'mm', 'GLB3 (projeto) x STL3: todo ponto do STL3 precisa estar a esta distância, no máximo, da superfície do GLB3 (o GLB3 pode ter linhas e implantes a mais).'),
  ('tolerancia_cobertura_glb4_mm', 0.2, 'mm', 'GLB4 (apresentação) x STL4: todo ponto do STL4 precisa estar a esta distância, no máximo, da superfície do GLB4 (o GLB4 pode ter gengiva, lentes e rosto opcional a mais).'),
  ('glb3_excesso_max_mm', 10, 'mm', 'Quanto a caixa do GLB3 pode passar da caixa do STL3 em cada lado (margens, contatos, implantes).'),
  ('glb4_excesso_max_mm', 60, 'mm', 'Quanto a caixa do GLB4 pode passar da caixa do STL4 em cada lado (gengiva, lentes e rosto opcional).')
ON CONFLICT (chave) DO NOTHING;
