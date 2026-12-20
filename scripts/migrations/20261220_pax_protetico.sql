-- Pax Protético (Coroa): tabelas por empresa + duas empresas FICTÍCIAS de protótipo (SANDBOX). Só DEV. Idempotente.
-- Reversão: DROP TABLE protetico_forno_lotes, protetico_estoque, protetico_casos, protetico_etapas, protetico_rotulos;
--           e desativar (nunca apagar) as empresas slug 'instituto-anderson' e 'clinica-odontologica-aurora'.

CREATE TABLE IF NOT EXISTS protetico_rotulos (
  empresa_id integer NOT NULL REFERENCES empresas(id),
  chave text NOT NULL,
  valor text NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, chave)
);
CREATE TABLE IF NOT EXISTS protetico_etapas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  ordem integer NOT NULL,
  rotulo text NOT NULL,
  ativa boolean NOT NULL DEFAULT true,
  UNIQUE (empresa_id, ordem)
);
CREATE TABLE IF NOT EXISTS protetico_casos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  clinica_origem_nome text,
  cliente_ref text NOT NULL,
  dente text NOT NULL,
  servico text NOT NULL,
  material text,
  cor text,
  etapa_ordem integer NOT NULL DEFAULT 0,
  prazo date,
  espessura_min_mm numeric(4,2),
  simulado boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS protetico_casos_empresa_idx ON protetico_casos (empresa_id, etapa_ordem);
CREATE TABLE IF NOT EXISTS protetico_estoque (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  item text NOT NULL,
  cor text,
  unidade text NOT NULL DEFAULT 'un',
  quantidade numeric(10,2) NOT NULL DEFAULT 0,
  minimo numeric(10,2) NOT NULL DEFAULT 0,
  custo_centavos integer NOT NULL DEFAULT 0,
  ativo boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS protetico_estoque_empresa_idx ON protetico_estoque (empresa_id);
CREATE TABLE IF NOT EXISTS protetico_forno_lotes (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  programa text NOT NULL,
  casos integer NOT NULL DEFAULT 0,
  duracao_min integer NOT NULL,
  iniciado_em timestamptz,
  simulado boolean NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS protetico_forno_empresa_idx ON protetico_forno_lotes (empresa_id);

DO $$
DECLARE
  lab integer; cli integer; seg_p integer; seg_o integer;
BEGIN
  SELECT id INTO seg_p FROM segmentos_catalogo WHERE slug = 'protetico';
  SELECT id INTO seg_o FROM segmentos_catalogo WHERE slug = 'odontologia';

  SELECT id INTO lab FROM empresas WHERE slug = 'instituto-anderson';
  IF lab IS NULL THEN
    INSERT INTO empresas (nome, nick, nome_fantasia, razao_social, cnpj, tipo, tipo_unidade, status, ativa, dono_nome, slug,
        endereco, numero, bairro, cidade, estado, cep, telefone, email_geral, email_agenda, email_financeiro, email_enfermagem,
        cnae, cnae_descricao, natureza_juridica, regime_tributario, optante_simples, responsavel_legal_nome,
        tipo_licenciamento, tipo_relacionamento, area_atuacao, tipo_contrato)
    VALUES ('Instituto Anderson', 'Instituto Anderson', 'Instituto Anderson', 'INSTITUTO ANDERSON PROTESE DENTARIA LTDA (FICTICIA)',
        '00.000.101/0001-01', 'clinic', 'LABORATORIO_PROTESE', 'ATIVO', true, 'Anderson (fictício de protótipo)', 'instituto-anderson',
        'Rua dos Protéticos Fictícios', '100', 'Centro', 'São Paulo', 'SP', '01000-000', '(11) 90000-0101',
        'contato@instituto-anderson.invalid', 'agenda@instituto-anderson.invalid', 'financeiro@instituto-anderson.invalid', 'tecnico@instituto-anderson.invalid',
        '32.50-7-06', 'Serviços de prótese dentária', '206-2 - Sociedade Empresária Limitada', 'simples_nacional', true, 'Anderson (fictício de protótipo)',
        'independente', 'independente', 'protetico', 'por_demanda')
    RETURNING id INTO lab;
  END IF;

  SELECT id INTO cli FROM empresas WHERE slug = 'clinica-odontologica-aurora';
  IF cli IS NULL THEN
    INSERT INTO empresas (nome, nick, nome_fantasia, razao_social, cnpj, tipo, tipo_unidade, status, ativa, dono_nome, slug,
        endereco, numero, bairro, cidade, estado, cep, telefone, email_geral, email_agenda, email_financeiro, email_enfermagem,
        cnae, cnae_descricao, natureza_juridica, regime_tributario, optante_simples, responsavel_legal_nome,
        tipo_licenciamento, tipo_relacionamento, area_atuacao, tipo_contrato)
    VALUES ('Clínica Odontológica Aurora', 'Clínica Aurora', 'Clínica Odontológica Aurora', 'CLINICA ODONTOLOGICA AURORA LTDA (FICTICIA)',
        '00.000.102/0001-02', 'clinic', 'CLINICA_OPERACIONAL', 'ATIVO', true, 'Dra. Aurora (fictícia de protótipo)', 'clinica-odontologica-aurora',
        'Avenida dos Sorrisos Fictícios', '200', 'Jardins', 'São Paulo', 'SP', '01400-000', '(11) 90000-0102',
        'contato@clinica-aurora.invalid', 'agenda@clinica-aurora.invalid', 'financeiro@clinica-aurora.invalid', 'enfermagem@clinica-aurora.invalid',
        '86.30-5-04', 'Atividade odontológica', '206-2 - Sociedade Empresária Limitada', 'simples_nacional', true, 'Dra. Aurora (fictícia de protótipo)',
        'independente', 'independente', 'odontologia', 'por_demanda')
    RETURNING id INTO cli;
  END IF;

  -- Todas as especialidades de cada segmento
  INSERT INTO empresa_segmentos (empresa_id, segmento_id, especialidade_id)
    SELECT lab, seg_p, e.id FROM segmentos_especialidades e WHERE e.segmento_id = seg_p
    AND NOT EXISTS (SELECT 1 FROM empresa_segmentos x WHERE x.empresa_id = lab AND x.segmento_id = seg_p AND COALESCE(x.especialidade_id,0) = e.id);
  INSERT INTO empresa_segmentos (empresa_id, segmento_id, especialidade_id)
    SELECT cli, seg_o, e.id FROM segmentos_especialidades e WHERE e.segmento_id = seg_o
    AND NOT EXISTS (SELECT 1 FROM empresa_segmentos x WHERE x.empresa_id = cli AND x.segmento_id = seg_o AND COALESCE(x.especialidade_id,0) = e.id);

  -- Dados de protótipo do laboratório (rotulados como simulados)
  INSERT INTO protetico_rotulos (empresa_id, chave, valor) VALUES (lab, 'botao_recepcao', 'Chegada do Caso') ON CONFLICT DO NOTHING;
  INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES
    (lab,0,'Recebido'),(lab,1,'STL conferido'),(lab,2,'Na fresadora'),(lab,3,'No forno'),(lab,4,'Bancada e maquiagem'),(lab,5,'Pronto para envio')
    ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM protetico_casos WHERE empresa_id = lab) THEN
    INSERT INTO protetico_casos (empresa_id, clinica_origem_nome, cliente_ref, dente, servico, material, cor, etapa_ordem, prazo, espessura_min_mm) VALUES
      (lab,'Clínica Odontológica Aurora','Cliente Fictício A','11','Lente de contato dental','Dissilicato de lítio','BL1',2,'2026-12-23',0.40),
      (lab,'Clínica Odontológica Aurora','Cliente Fictício A','21','Lente de contato dental','Dissilicato de lítio','BL1',2,'2026-12-23',0.28),
      (lab,'Clínica Odontológica Aurora','Cliente Fictício B','36','Coroa','Zircônia','A2',3,'2026-12-22',1.20),
      (lab,'Clínica Odontológica Aurora','Cliente Fictício C','14','Coroa','Dissilicato de lítio','A1',1,'2026-12-26',0.90),
      (lab,'Clínica Parceira Fictícia','Cliente Fictício D','45-47','Ponte','Zircônia','A3',4,'2026-12-21',1.10),
      (lab,'Clínica Parceira Fictícia','Cliente Fictício E','Arcada superior','Dentadura','Resina acrílica','A2',0,'2026-12-30',NULL),
      (lab,'Clínica Odontológica Aurora','Cliente Fictício F','12','Lente de contato dental','Dissilicato de lítio','BL2',5,'2026-12-20',0.35);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM protetico_estoque WHERE empresa_id = lab) THEN
    INSERT INTO protetico_estoque (empresa_id, item, cor, unidade, quantidade, minimo, custo_centavos) VALUES
      (lab,'Pastilha dissilicato de lítio','BL1','un',12,10,18000),
      (lab,'Pastilha dissilicato de lítio','BL2','un',4,8,18000),
      (lab,'Bloco de zircônia','A2','un',6,5,24000),
      (lab,'Bloco de zircônia','A3','un',2,4,24000),
      (lab,'Resina acrílica para base','A2','kg',3.5,2,9500),
      (lab,'Pasta de glaze e maquiagem','—','un',5,3,4200);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM protetico_forno_lotes WHERE empresa_id = lab) THEN
    INSERT INTO protetico_forno_lotes (empresa_id, programa, casos, duracao_min, iniciado_em) VALUES
      (lab,'Cristalização dissilicato de lítio',2,25, now() - interval '9 minutes'),
      (lab,'Sinterização zircônia',1,90, NULL);
  END IF;
END $$;
