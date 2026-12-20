-- PAX DentalWorks (laboratório): licença por módulo e perfil, espessura mínima por material e indicação,
-- atalhos configuráveis do cockpit e histórico de etapas dos casos. Só DEV. Idempotente.
-- Reversão: DROP TABLE protetico_caso_historico, protetico_atalhos, protetico_espessura_minima; ALTER TABLE protetico_modulos DROP COLUMN perfis.
-- Nada é apagado: as colunas e tabelas antigas continuam como estavam.

ALTER TABLE protetico_modulos ADD COLUMN IF NOT EXISTS perfis text[] NOT NULL DEFAULT '{}';

-- Espessura mínima por material e indicação (nunca um valor único para todos). Sem linha = "sem limite cadastrado".
CREATE TABLE IF NOT EXISTS protetico_espessura_minima (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  material text NOT NULL,
  indicacao text NOT NULL,
  minimo_mm numeric(4,2) NOT NULL CHECK (minimo_mm > 0 AND minimo_mm <= 20),
  ativo boolean NOT NULL DEFAULT true,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS protetico_espessura_unica ON protetico_espessura_minima (empresa_id, lower(material), lower(indicacao));

-- Atalhos do DentalWorks no cockpit: ocupam o lugar de até dois botões de avaliação. A escolha do Dr. Caio ainda está aberta.
CREATE TABLE IF NOT EXISTS protetico_atalhos (
  empresa_id integer NOT NULL REFERENCES empresas(id),
  slot smallint NOT NULL CHECK (slot IN (1, 2)),
  substitui text NOT NULL,
  atalho text NOT NULL,
  rotulo text NOT NULL CHECK (char_length(rotulo) BETWEEN 1 AND 24),
  ativo boolean NOT NULL DEFAULT true,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, slot)
);
CREATE UNIQUE INDEX IF NOT EXISTS protetico_atalhos_substitui_unico ON protetico_atalhos (empresa_id, substitui) WHERE ativo;

-- Histórico das etapas do caso: só acrescenta. Guarda os IDs das etapas (os IDs nunca mudam; só a ordem pode mudar).
CREATE TABLE IF NOT EXISTS protetico_caso_historico (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  caso_id integer NOT NULL REFERENCES protetico_casos(id),
  etapa_de_id integer REFERENCES protetico_etapas(id),
  etapa_para_id integer NOT NULL REFERENCES protetico_etapas(id),
  motivo text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS protetico_caso_historico_idx ON protetico_caso_historico (empresa_id, caso_id, id);

DO $$
DECLARE lab integer;
BEGIN
  SELECT id INTO lab FROM empresas WHERE slug = 'instituto-anderson';
  IF lab IS NULL THEN RETURN; END IF;

  -- Nome do produto na tela (decisão do Dr. Caio): PAX DentalWorks. Nome editado à mão é preservado.
  UPDATE protetico_rotulos SET valor = 'PAX DentalWorks', atualizado_em = now()
    WHERE empresa_id = lab AND chave = 'produto_nome' AND valor IN ('DentalWorks', 'Pax Protético');

  -- Homologação privada: a tela não carrega rótulo de simulação. Os dados continuam marcados como sintéticos na coluna "simulado".
  UPDATE protetico_equipamentos SET observacao = NULL WHERE empresa_id = lab AND observacao = 'Dados de protótipo';
  UPDATE protetico_equipamentos SET observacao = 'Troca de plataforma' WHERE empresa_id = lab AND observacao = 'Troca de plataforma (protótipo)';
  UPDATE protetico_casos SET cliente_ref = CASE cliente_ref
      WHEN 'Cliente Fictício A' THEN 'Marina A.' WHEN 'Cliente Fictício B' THEN 'Rafael C.' WHEN 'Cliente Fictício C' THEN 'Helena S.'
      WHEN 'Cliente Fictício D' THEN 'Paulo M.' WHEN 'Cliente Fictício E' THEN 'Beatriz L.' WHEN 'Cliente Fictício F' THEN 'Otávio R.'
      ELSE cliente_ref END
    WHERE empresa_id = lab AND cliente_ref LIKE 'Cliente Fictício %';
  UPDATE protetico_casos SET clinica_origem_nome = 'Clínica Sorriso Norte' WHERE empresa_id = lab AND clinica_origem_nome = 'Clínica Parceira Fictícia';

  -- Parâmetros sintéticos de espessura por material e indicação. Precisam de validação do responsável técnico do laboratório.
  INSERT INTO protetico_espessura_minima (empresa_id, material, indicacao, minimo_mm) VALUES
    (lab, 'Dissilicato de lítio', 'Lente de contato dental', 0.30),
    (lab, 'Dissilicato de lítio', 'Coroa', 1.00),
    (lab, 'Zircônia', 'Coroa', 0.50),
    (lab, 'Zircônia', 'Ponte', 0.70),
    (lab, 'Resina acrílica', 'Dentadura', 2.00)
    ON CONFLICT DO NOTHING;

  -- Proposta de atalhos (configurável): Produção 3D no lugar de BIOIMPEDÂNCIA e Fresadora no lugar de CALORIMETRIA.
  INSERT INTO protetico_atalhos (empresa_id, slot, substitui, atalho, rotulo) VALUES
    (lab, 1, 'bioimpedancia', 'producao_3d', 'Produção 3D'),
    (lab, 2, 'calorimetria', 'fresadora', 'Fresadora')
    ON CONFLICT DO NOTHING;

  -- Módulo do Odontograma 3D do laboratório e permissão por perfil do Financeiro.
  INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem) VALUES
    (lab, 'odontograma_3d', 'Odontograma 3D', 'Odontograma e atlas anatômico de referência ao lado do DentalWorks.', 'ativo', 8)
    ON CONFLICT DO NOTHING;
  UPDATE protetico_modulos SET perfis = ARRAY['admin'] WHERE empresa_id = lab AND chave = 'financeiro' AND perfis = '{}';

  -- Histórico: registro de partida dos casos que já existiam (não há histórico anterior a esta data).
  INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo)
    SELECT c.empresa_id, c.id, NULL, e.id, 'Registro de partida do histórico'
    FROM protetico_casos c JOIN protetico_etapas e ON e.empresa_id = c.empresa_id AND e.ordem = c.etapa_ordem
    WHERE c.empresa_id = lab AND NOT EXISTS (SELECT 1 FROM protetico_caso_historico h WHERE h.caso_id = c.id);
END $$;
