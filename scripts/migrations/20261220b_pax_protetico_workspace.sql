-- Pax Protético etapa 2 (tela completa do laboratório). Só DEV. Idempotente. Dados SIMULADOS de protótipo rotulados.
-- Reversão: DROP TABLE protetico_modulos, protetico_estoque_mov, protetico_equipamentos; ALTER TABLE ... DROP COLUMN valor_centavos / maximo.

ALTER TABLE protetico_casos ADD COLUMN IF NOT EXISTS valor_centavos integer NOT NULL DEFAULT 0 CHECK (valor_centavos >= 0);
ALTER TABLE protetico_estoque ADD COLUMN IF NOT EXISTS maximo numeric(10,2) NOT NULL DEFAULT 0 CHECK (maximo >= 0);

CREATE TABLE IF NOT EXISTS protetico_equipamentos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo text NOT NULL CHECK (tipo IN ('fresadora','impressora')),
  nome text NOT NULL,
  status text NOT NULL DEFAULT 'disponivel' CHECK (status IN ('disponivel','em_producao','manutencao')),
  caso_id integer REFERENCES protetico_casos(id),
  observacao text,
  ativo boolean NOT NULL DEFAULT true,
  simulado boolean NOT NULL DEFAULT true,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS protetico_equip_empresa_idx ON protetico_equipamentos (empresa_id);

CREATE TABLE IF NOT EXISTS protetico_estoque_mov (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  estoque_id integer NOT NULL REFERENCES protetico_estoque(id),
  delta numeric(10,2) NOT NULL,
  motivo text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS protetico_estoque_mov_idx ON protetico_estoque_mov (empresa_id, estoque_id);

CREATE TABLE IF NOT EXISTS protetico_modulos (
  empresa_id integer NOT NULL REFERENCES empresas(id),
  chave text NOT NULL,
  nome text NOT NULL,
  descricao text NOT NULL,
  estado text NOT NULL DEFAULT 'disponivel' CHECK (estado IN ('ativo','disponivel')),
  ordem integer NOT NULL DEFAULT 0,
  PRIMARY KEY (empresa_id, chave)
);

DO $$
DECLARE lab integer;
BEGIN
  SELECT id INTO lab FROM empresas WHERE slug = 'instituto-anderson';
  IF lab IS NULL THEN RETURN; END IF;

  -- Nova etapa "Ajuste e aprovação" na posição 2 (desloca as seguintes sem violar a unicidade).
  IF NOT EXISTS (SELECT 1 FROM protetico_etapas WHERE empresa_id = lab AND rotulo = 'Ajuste e aprovação') THEN
    UPDATE protetico_etapas SET ordem = -(ordem + 1) WHERE empresa_id = lab AND ordem >= 2;
    UPDATE protetico_etapas SET ordem = -ordem WHERE empresa_id = lab AND ordem < 0;
    UPDATE protetico_casos SET etapa_ordem = etapa_ordem + 1 WHERE empresa_id = lab AND etapa_ordem >= 2;
    INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (lab, 2, 'Ajuste e aprovação');
  END IF;

  INSERT INTO protetico_rotulos (empresa_id, chave, valor) VALUES
    (lab, 'produto_nome', 'Pax Protético'),
    (lab, 'produto_subtitulo', 'Manufatura odontológica')
    ON CONFLICT DO NOTHING;

  -- Valores fictícios por tipo de serviço (só onde ainda está zerado).
  UPDATE protetico_casos SET valor_centavos = CASE
      WHEN servico ILIKE 'Lente%' THEN 35000 WHEN servico ILIKE 'Coroa%' THEN 48000
      WHEN servico ILIKE 'Ponte%' THEN 120000 WHEN servico ILIKE 'Dentadura%' THEN 150000 ELSE 0 END
    WHERE empresa_id = lab AND valor_centavos = 0;

  UPDATE protetico_estoque SET maximo = CASE WHEN minimo > 0 THEN minimo * 2 ELSE 0 END WHERE empresa_id = lab AND maximo = 0;

  IF NOT EXISTS (SELECT 1 FROM protetico_equipamentos WHERE empresa_id = lab) THEN
    INSERT INTO protetico_equipamentos (empresa_id, tipo, nome, status, caso_id, observacao) VALUES
      (lab, 'fresadora', 'Fresadora 01', 'em_producao',
        (SELECT c.id FROM protetico_casos c JOIN protetico_etapas e ON e.empresa_id = c.empresa_id AND e.ordem = c.etapa_ordem
          WHERE c.empresa_id = lab AND e.rotulo = 'Na fresadora' ORDER BY c.id LIMIT 1), 'Dados de protótipo'),
      (lab, 'fresadora', 'Fresadora 02', 'disponivel', NULL, 'Dados de protótipo'),
      (lab, 'impressora', 'Impressora 3D 01', 'manutencao', NULL, 'Troca de plataforma (protótipo)');
  END IF;

  INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem) VALUES
    (lab, 'base', 'Base do laboratório', 'Ordens de serviço, clínicas e esteira de produção.', 'ativo', 1),
    (lab, 'visualizador_3d', 'Visualizador 3D', 'Conferência da peça, linha de término e versões do desenho.', 'disponivel', 2),
    (lab, 'maquinas', 'Máquinas e forno', 'Fila de fresadoras, impressoras e ciclos de forno.', 'ativo', 3),
    (lab, 'estoque', 'Estoque e compras', 'Materiais, mínimos, máximos e reposição sugerida.', 'ativo', 4),
    (lab, 'financeiro', 'Financeiro', 'Valor das ordens, por etapa e por clínica.', 'ativo', 5),
    (lab, 'rede', 'Rede de produção', 'Conexão com laboratórios parceiros.', 'disponivel', 6),
    (lab, 'inteligencia', 'Inteligência', 'Capacidade e previsões de produção.', 'disponivel', 7)
    ON CONFLICT DO NOTHING;
END $$;
