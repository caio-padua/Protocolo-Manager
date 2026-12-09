-- -----------------------------------------------------------------------------
-- MIGRAÇÕES DE SCHEMA DO PROJETO
-- Aplicado automaticamente a cada merge de task agent por scripts/post-merge.sh
-- -----------------------------------------------------------------------------

--
-- REGRAS DE ESCRITA (obrigatórias):
--
--   1. TODO comando é IDEMPOTENTE (IF NOT EXISTS / IF EXISTS).
--      O arquivo INTEIRO roda de novo a cada merge, então rodar duas vezes
--      não pode dar erro nem mudar nada na segunda vez.
--
--   2. REGRA DE OURO DO CEO — nunca destruir:
--      permitido  : ADD COLUMN, CREATE TABLE, CREATE INDEX
--      proibido   : DROP, TRUNCATE, DELETE, ALTER COLUMN ... TYPE
--      Coluna que não serve mais fica no banco, parada. Não se apaga.
--
--   3. Migração nova vai no FIM do arquivo, com um comentário dizendo
--      PARA QUE SERVE — em português, uma frase, legível pelo CEO.
--
--   4. Nunca rodar `drizzle-kit push` / `db push` no post-merge.
--      Há drift preexistente no schema: o push propõe DROP de colunas com
--      dados reais. Schema muda por ALTER TABLE escrito aqui, à mão.
--
-- -----------------------------------------------------------------------------


-- Canal de entrega da mensagem.
-- Serve para o histórico distinguir o que saiu pelo Telegram do que saiu pelo
-- WhatsApp, em vez de registrar tudo como se fosse WhatsApp.
ALTER TABLE whatsapp_mensagens_log
  ADD COLUMN IF NOT EXISTS via TEXT NOT NULL DEFAULT 'whatsapp';

-- Data de vinculação do Telegram do paciente.
-- Serve para exibir no cockpit quando o paciente ativou o canal.
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS telegram_vinculado_em TIMESTAMPTZ;

-- Resultado do último envio real ao chatId do paciente.
-- true = entregue, false = falhou (chatId suspeito), null = nunca testado.
-- Alimentado pelo endpoint POST /cockpit/:id/telegram-inbox/enviar.
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS telegram_last_test_ok BOOLEAN;

-- Unique partial index for assinatura_solicitacoes.zapsign_external_id.
-- Enforces that only ONE provider envelope is created per deterministic external
-- ID, even under concurrent requests (INSERT ... ON CONFLICT DO NOTHING relies on
-- this index in enviarAssinatura). WHERE NOT NULL allows multiple rows without an
-- external ID (e.g., drafts) to coexist without conflict.
CREATE UNIQUE INDEX IF NOT EXISTS idx_assinatura_solicitacoes_external_id_unique
  ON assinatura_solicitacoes (zapsign_external_id)
  WHERE zapsign_external_id IS NOT NULL;

-- ── LINK MÁGICO DO TELEGRAM ────────────────────────────────────────────────
-- Token de uso único, com validade, enviado no botão do e-mail de onboarding.
-- O paciente toca no botão, o Telegram abre o bot e envia "/start <token>"
-- sozinho — sem precisar digitar a senha de validação.
-- telegram_magic_usado_em NULL = ainda não gasto; preenchido = já vinculou.
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS telegram_magic_token TEXT;
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS telegram_magic_expira_em TIMESTAMPTZ;
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS telegram_magic_usado_em TIMESTAMPTZ;

-- Um token nunca pode pertencer a dois pacientes.
-- NULL não colide em índice único no Postgres, então os pacientes sem token
-- convivem sem conflito.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_clients_telegram_magic_token
  ON clients (telegram_magic_token)
  WHERE telegram_magic_token IS NOT NULL;

-- Um celular nunca pode pertencer a dois pacientes.
-- Sem este índice, dois links mágicos tocados no MESMO aparelho criariam dois
-- donos para o mesmo chat e o inbox passaria a misturar prontuários.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_clients_telegram_chat_id
  ON clients (telegram_chat_id)
  WHERE telegram_chat_id IS NOT NULL;

-- Impede reenvio duplicado de pedidos, inclusive em duas janelas simultâneas.
\ir migrations/exam-request-dispatch-operations.sql

-- Personal selections are independent of issued documents; catalogue snapshots survive removal.
CREATE TABLE IF NOT EXISTS personal_exam_sets (
  id SERIAL PRIMARY KEY,
  professional_id INTEGER NOT NULL REFERENCES professionals(id),
  location_id INTEGER NOT NULL REFERENCES locations(id),
  empresa_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  items JSONB NOT NULL,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS personal_exam_sets_owner
  ON personal_exam_sets (professional_id, location_id, empresa_id);

-- Vínculo explícito do colaborador à empresa, já existente na base original.
-- Não inferir nem sobrescrever vínculos ao instalar em outra clínica.
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS empresa_id INTEGER;

-- Direção da mensagem no inbox Telegram do cockpit.
-- Serve para distinguir mensagens enviadas pelo CEO ('saida') das recebidas
-- do paciente ('entrada'), permitindo alertas Slack quando o paciente responde.
ALTER TABLE telegram_inbox_messages
  ADD COLUMN IF NOT EXISTS direcao TEXT NOT NULL DEFAULT 'entrada';

-- Identidade administrativa e revogacao de sessoes do colaborador.
-- A autoridade global fica separada do marcador clinico de Medico Principal.
ALTER TABLE professionals
  ADD COLUMN IF NOT EXISTS is_platform_owner BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE professionals
  ADD COLUMN IF NOT EXISTS credential_version INTEGER NOT NULL DEFAULT 0;

-- Garante um unico proprietario global e identificadores de login sem colisao.
-- Se houver e-mails ou CPFs duplicados, esta migracao para sem alterar esses dados.
CREATE UNIQUE INDEX IF NOT EXISTS professionals_platform_owner_singleton_uk
  ON professionals (is_platform_owner)
  WHERE is_platform_owner IS TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS professionals_email_normalized_uk
  ON professionals (lower(btrim(email)))
  WHERE email IS NOT NULL AND btrim(email) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS professionals_cpf_digits_uk
  ON professionals (regexp_replace(cpf, '[^0-9]', '', 'g'))
  WHERE cpf IS NOT NULL AND regexp_replace(cpf, '[^0-9]', '', 'g') <> '';

-- Atribuicao de proprietario nao e feita por migracao: cada clinica licenciada
-- pode ter seu proprio Medico Principal. O perfil escolhido pelo CEO foi
-- marcado explicitamente apenas no banco de desenvolvimento; producao exige
-- mapeamento operacional revisado, sem promover automaticamente um medico.

-- E-mail secundário e identificação do titular/contexto da clínica no histórico
-- profissional; preserva rastreabilidade sem substituir o ator que executou a mudança.
ALTER TABLE professionals
  ADD COLUMN IF NOT EXISTS secondary_email TEXT;

ALTER TABLE collaborator_audit
  ADD COLUMN IF NOT EXISTS subject_professional_id INTEGER;

ALTER TABLE collaborator_audit
  ADD COLUMN IF NOT EXISTS subject_professional_name TEXT;

ALTER TABLE collaborator_audit
  ADD COLUMN IF NOT EXISTS empresa_id INTEGER;

CREATE INDEX IF NOT EXISTS collaborator_audit_subject_created_idx
  ON collaborator_audit (subject_professional_id, created_at);

-- Permissões clínicas por unidade, pedidos de conferência e trilhas que não podem
-- ser apagadas pela aplicação. Os acessos existentes começam desligados.
CREATE TABLE IF NOT EXISTS clinical_access_grants (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  professional_id INTEGER NOT NULL REFERENCES professionals(id),
  can_prescribe BOOLEAN NOT NULL DEFAULT FALSE,
  can_request_exams BOOLEAN NOT NULL DEFAULT FALSE,
  is_clinic_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_responsible_doctor BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by_professional_id INTEGER NOT NULL REFERENCES professionals(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT clinical_access_grants_positive_scope_ck
    CHECK (empresa_id > 0 AND location_id > 0 AND professional_id > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS clinical_access_grants_professional_location_uk
  ON clinical_access_grants (professional_id, location_id);
CREATE UNIQUE INDEX IF NOT EXISTS clinical_access_grants_one_responsible_per_location_uk
  ON clinical_access_grants (location_id)
  WHERE is_responsible_doctor IS TRUE;
CREATE INDEX IF NOT EXISTS clinical_access_grants_location_company_idx
  ON clinical_access_grants (location_id, empresa_id);

CREATE TABLE IF NOT EXISTS clinical_approval_requests (
  id SERIAL PRIMARY KEY,
  request_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('prescricao', 'pedido_exames')),
  status TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'processando', 'aprovado', 'rejeitado', 'conferir_resultado')),
  empresa_id INTEGER NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  client_id INTEGER NOT NULL REFERENCES clients(id),
  prepared_by_professional_id INTEGER NOT NULL REFERENCES professionals(id),
  payload JSONB NOT NULL,
  result JSONB,
  rejection_reason TEXT,
  decided_by_professional_id INTEGER REFERENCES professionals(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ,
  CONSTRAINT clinical_approval_requests_positive_scope_ck
    CHECK (empresa_id > 0 AND location_id > 0 AND client_id > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS clinical_approval_requests_requester_key_uk
  ON clinical_approval_requests (prepared_by_professional_id, request_key);
CREATE INDEX IF NOT EXISTS clinical_approval_requests_review_queue_idx
  ON clinical_approval_requests (empresa_id, location_id, status, created_at);
CREATE INDEX IF NOT EXISTS clinical_approval_requests_requester_history_idx
  ON clinical_approval_requests (prepared_by_professional_id, created_at);

CREATE TABLE IF NOT EXISTS clinical_approval_events (
  id SERIAL PRIMARY KEY,
  request_id INTEGER NOT NULL REFERENCES clinical_approval_requests(id),
  actor_professional_id INTEGER NOT NULL REFERENCES professionals(id),
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS clinical_approval_events_request_timeline_idx
  ON clinical_approval_events (request_id, created_at);

CREATE TABLE IF NOT EXISTS clinical_access_audit (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL,
  location_id INTEGER NOT NULL REFERENCES locations(id),
  subject_professional_id INTEGER NOT NULL REFERENCES professionals(id),
  actor_professional_id INTEGER NOT NULL REFERENCES professionals(id),
  before JSONB,
  after JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS clinical_access_audit_scope_timeline_idx
  ON clinical_access_audit (empresa_id, location_id, created_at);
CREATE INDEX IF NOT EXISTS clinical_access_audit_subject_timeline_idx
  ON clinical_access_audit (subject_professional_id, created_at);

ALTER TABLE prescriptions
  ADD COLUMN IF NOT EXISTS approval_request_id INTEGER;
ALTER TABLE exam_request_pdfs
  ADD COLUMN IF NOT EXISTS approval_request_id INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS prescriptions_approval_request_unique
  ON prescriptions (approval_request_id)
  WHERE approval_request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS exam_request_pdfs_approval_request_idx
  ON exam_request_pdfs (approval_request_id)
  WHERE approval_request_id IS NOT NULL;

-- Código semântico interno por unidade clínica.
-- A classificação não representa propriedade legal, filial jurídica,
-- licenciamento ou cobrança. O código emitido fica congelado na unidade.
CREATE SEQUENCE IF NOT EXISTS locations_semantic_code_seq;

ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS codigo_vinculo_semantico TEXT;
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS codigo_base_semantico TEXT;

ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS codigo_semantico TEXT;
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS codigo_sequencial INTEGER;

-- Numera unidades já cadastradas por ordem de criação; id técnico serve só
-- como desempate determinístico e não compõe o código visível.
WITH unidades_ordenadas AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id)::INTEGER AS numero
  FROM locations
  WHERE codigo_sequencial IS NULL
)
UPDATE locations AS l
SET codigo_sequencial = u.numero
FROM unidades_ordenadas AS u
WHERE l.id = u.id;

ALTER TABLE locations
  ALTER COLUMN codigo_sequencial
  SET DEFAULT nextval('locations_semantic_code_seq')::INTEGER;
ALTER TABLE locations
  ALTER COLUMN codigo_sequencial
  SET NOT NULL;

DO $$
DECLARE
  maior_numero INTEGER;
BEGIN
  SELECT COALESCE(MAX(codigo_sequencial), 0)
    INTO maior_numero
    FROM locations;

  IF maior_numero = 0 THEN
    PERFORM setval('locations_semantic_code_seq', 1, false);
  ELSE
    PERFORM setval(
      'locations_semantic_code_seq',
      GREATEST(maior_numero, (SELECT last_value FROM locations_semantic_code_seq)),
      true
    );
  END IF;
END $$;

-- Registra se cada prescrição foi assinada, sem presumir o estado dos
-- documentos antigos. A validade é uma fotografia no momento da emissão.
ALTER TABLE prescriptions
  ADD COLUMN IF NOT EXISTS signature_status TEXT NOT NULL DEFAULT 'legacy_unknown';
ALTER TABLE prescriptions
  ADD COLUMN IF NOT EXISTS certificate_valid_to TIMESTAMPTZ;

-- Campos separados para o cadastro empresarial da planilha.
-- referencia_planilha é informativa: não alimenta empresa_mae_id nem códigos oficiais.
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS nome_fantasia TEXT;
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS numero TEXT;
ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS referencia_planilha JSONB;

CREATE UNIQUE INDEX IF NOT EXISTS locations_codigo_sequencial_unique
  ON locations (codigo_sequencial)
  WHERE codigo_sequencial IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS locations_codigo_semantico_unique
  ON locations (codigo_semantico)
  WHERE codigo_semantico IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'empresas_codigo_vinculo_semantico_check'
      AND conrelid = 'empresas'::regclass
  ) THEN
    ALTER TABLE empresas
      ADD CONSTRAINT empresas_codigo_vinculo_semantico_check
      CHECK (
        codigo_vinculo_semantico IS NULL
        OR codigo_vinculo_semantico IN (
          'propria', 'filial_interna', 'licenciada_direta',
          'licenciada_por_clinica', 'independente', 'parceira'
        )
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'empresas_codigo_base_semantico_check'
      AND conrelid = 'empresas'::regclass
  ) THEN
    ALTER TABLE empresas
      ADD CONSTRAINT empresas_codigo_base_semantico_check
      CHECK (codigo_base_semantico IS NULL OR codigo_base_semantico ~ '^[A-Z]{4}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'locations_codigo_semantico_check'
      AND conrelid = 'locations'::regclass
  ) THEN
    ALTER TABLE locations
      ADD CONSTRAINT locations_codigo_semantico_check
      CHECK (
        codigo_semantico IS NULL
        OR codigo_semantico ~ '^[A-Z]{4}\.[A-Z]{4}\.[0-9]{4}\.[0-9]{4}$'
      );
  END IF;
END $$;

-- QR público da receita: token aleatório somente em hash, validade curta e
-- resumo do PDF assinado para conferir integridade antes de servir o arquivo.
ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS qr_token_hash TEXT;
ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS qr_expires_at TIMESTAMPTZ;
ALTER TABLE recipes
  ADD COLUMN IF NOT EXISTS qr_pdf_sha256 TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS recipes_qr_token_hash_unique
  ON recipes (qr_token_hash)
  WHERE qr_token_hash IS NOT NULL;

-- Cadastro isolado da identidade visual do Modelo 2B.
\ir migrations/20261107_paxmed_2b_identidade.sql
\ir migrations/20261107_paxmed_2b_empresa.sql
\ir migrations/20261107_paxmed_2b_exemplos.sql

-- Modalidade dos locais de atendimento (presencial/online + mesmo endereco da empresa).
\ir migrations/20261107_locais_modalidade.sql

-- Aba Agenda Google no cadastro do local (papel, observacao, compromissos importados).
\ir migrations/20261107_agenda_google_local.sql

-- Precisão da duração de substâncias: somente coluna, não altera dados.
\ir migrations/20261108_substancias_duracao_precisa.sql

-- Participação médica desconhecida até ser definida no catálogo.
\ir migrations/20261108_substancias_participacao_medica.sql

-- Arquivamento lógico de preferências de agenda sem excluir registros.
\ir migrations/20261108_preferencias_agendas_ativas.sql

-- Revisões não destrutivas de dias e horários preferenciais.
\ir migrations/20261108_preferencias_visitas.sql
\ir migrations/20261108_preferencias_visitas_proveniencia.sql

-- Janelas com recorrência semanal ou quinzenal, preservando as antigas.
\ir migrations/20261108_agenda_janelas_quinzenais.sql

-- Autoria do registro clínico, sem reescrever aplicações históricas.
\ir migrations/20261108_autoria_confirmacao_aplicacoes.sql

-- Reserva durável para identificar tentativas externas com resultado incerto.
\ir migrations/20261108_agenda_google_reserva_envio.sql

-- Preservação de vias clínicas revisadas ao importar catálogos.
\ir migrations/20261108_catalogo_via_revisada.sql

-- Clínica de origem independente da empresa de acesso e do local operacional.
\ir migrations/20261109_clinica_origem_cliente.sql

-- Agendas padrao por tipo no cadastro de clientes.
\ir migrations/20261109_agendas_padrao_cliente.sql

-- Vinculo empresarial do profissional (originario + ate 4 adicionais) e carga inicial dos acessos existentes.
\ir migrations/20261109_profissional_empresas.sql

-- Cadastro de locais externos (consultorios sublocados do mesmo CNPJ), usado pela agenda EXTERNA.
\ir migrations/20261116_locais_externos.sql

-- Locais externos com os mesmos campos do cadastro da empresa (interno, sem ligacao com outras tabelas).
\ir migrations/20261117_locais_externos_cadastro.sql
-- Locais externos: exclusao definitiva so com confirmacao do CEO (carimbo, sem apagar a linha).
\ir migrations/20261118_locais_externos_exclusao.sql

-- Classificacao da empresa: porte assistencial e grau de complexidade (opcionais, sem preenchimento automatico).
\ir migrations/20261119_empresa_classificacao.sql

-- Vocabulario unico da agenda: "remoto" vira "online" (papel gravado e sufixo do nome). Ver specs/agenda-forma-online.md.
\ir migrations/20261120_agenda_online.sql

-- Classificacao (A a D) e plano do cliente, ambos com padrao D e bronze.
\ir migrations/20261121_cliente_classificacao_plano.sql

-- Medicoes corporais do cliente (avaliacoes do Cockpit).
\ir migrations/20261124_client_avaliacoes.sql
\ir migrations/20261125_antropometria_figuras.sql

-- Niveis do cliente: Prata, Ouro, Platinum e Diamond. So bronze vira prata; os demais valores antigos
-- ficam preservados como 'legado:<valor>' (A REVISAR). Execucao unica; rollback manual em migrations/rollback/.
\ir migrations/20261125_cliente_plano_niveis.sql

-- 20261126_client_body_photos
CREATE TABLE IF NOT EXISTS client_body_photos (
  id serial PRIMARY KEY,
  client_id integer NOT NULL,
  empresa_id integer NOT NULL,
  taken_on text NOT NULL,
  angle text NOT NULL,
  storage_path text NOT NULL,
  bytes integer NOT NULL,
  width integer NOT NULL,
  height integer NOT NULL,
  source text NOT NULL DEFAULT 'cliente',
  consent_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS client_body_photos_cliente_idx ON client_body_photos (client_id, taken_on);
CREATE UNIQUE INDEX IF NOT EXISTS client_body_photos_slot_ativo_uq
  ON client_body_photos (client_id, taken_on, angle) WHERE deleted_at IS NULL;
-- Marca o cadastro de cliente que representa o CELULAR OFICIAL da empresa/licenca (WhatsApp e Telegram da clinica).
-- Somente o CEO (administrador da plataforma) liga ou desliga. Aditiva e reversivel: nao altera nome, CPF, telefone,
-- chat do Telegram nem situacao do cadastro. Um unico cadastro ativo por empresa pode ter a marca.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS numero_oficial_empresa boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_clients_numero_oficial_empresa
  ON clients (empresa_id) WHERE numero_oficial_empresa AND deleted_at IS NULL;
-- Auditoria do canal oficial da clinica: quem, quando, antes e depois. Somente acrescenta linhas.
CREATE TABLE IF NOT EXISTS canal_clinica_auditoria (
  id              serial PRIMARY KEY,
  empresa_id      integer NOT NULL,
  client_id       integer NOT NULL,
  professional_id integer,
  acao            text NOT NULL,
  antes           boolean NOT NULL,
  depois          boolean NOT NULL,
  tinha_historico boolean NOT NULL DEFAULT false,
  confirmou_historico boolean NOT NULL DEFAULT false,
  em              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS canal_clinica_auditoria_cliente_idx ON canal_clinica_auditoria (client_id, em DESC);
-- Logo (nome da marca, imagem larga) por empresa. O simbolo ja existe em paxmed_2b_empresa_identidade. Aditiva.
CREATE TABLE IF NOT EXISTS empresa_marca_logo (
  empresa_id      integer PRIMARY KEY REFERENCES empresas(id),
  logo_path       text NOT NULL,
  atualizado_por  integer,
  atualizado_em   timestamptz NOT NULL DEFAULT now()
);
-- Identidade do CEO da PaxMed (entidade empresarial) + interruptor "Profissional Médico".
-- O interruptor liga/desliga o uso do cadastro MÉDICO (profissional) do CEO para emitir documentos.
-- Aditiva: nada é apagado. Começa LIGADO para não mudar o comportamento atual.
CREATE TABLE IF NOT EXISTS ceo_identidade (
  id                       integer PRIMARY KEY CHECK (id = 1),
  foto_path                text,
  medico_ativo             boolean NOT NULL DEFAULT true,
  medico_professional_id   integer,
  atualizado_por           integer,
  atualizado_em            timestamptz NOT NULL DEFAULT now()
);
INSERT INTO ceo_identidade (id, medico_professional_id)
SELECT 1, (SELECT id FROM professionals WHERE is_primary_doctor AND active ORDER BY id LIMIT 1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ceo_identidade_auditoria (
  id            serial PRIMARY KEY,
  campo         text NOT NULL,
  valor_antes   text,
  valor_depois  text,
  por           integer,
  em            timestamptz NOT NULL DEFAULT now()
);

-- Administrador e Responsável técnico por clínica (escolhidos em lista; não cria login nem senha).
CREATE TABLE IF NOT EXISTS empresa_responsaveis (
  empresa_id                    integer PRIMARY KEY REFERENCES empresas(id),
  administrador_professional_id integer,
  responsavel_tecnico_professional_id integer,
  atualizado_por                integer,
  atualizado_em                 timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS empresa_responsaveis_auditoria (
  id            serial PRIMARY KEY,
  empresa_id    integer NOT NULL,
  funcao        text NOT NULL,
  antes         integer,
  depois        integer,
  por           integer,
  em            timestamptz NOT NULL DEFAULT now()
);

-- 19/11/2026: precificação por categoria + estoque estático/dinâmico (ver lib/db/migrations/20261119-precificacao-estoque.sql)
-- Precificação por categoria + estoque estático/dinâmico (reserva por protocolo).
-- Aditiva e idempotente (Regra de Ouro: nunca DROP/DELETE). Pode rodar mais de uma vez.

-- 1) Parâmetros de custos e encargos (uma linha por clínica). Zero = ainda não preenchido.
CREATE TABLE IF NOT EXISTS precificacao_parametros (
  empresa_id      integer PRIMARY KEY REFERENCES empresas(id),
  frete_pct       numeric(5,2) NOT NULL DEFAULT 0,
  perda_pct       numeric(5,2) NOT NULL DEFAULT 0,
  impostos_pct    numeric(5,2) NOT NULL DEFAULT 0,
  cartao_pct      numeric(5,2) NOT NULL DEFAULT 0,
  comissao_pct    numeric(5,2) NOT NULL DEFAULT 0,
  despesas_pct    numeric(5,2) NOT NULL DEFAULT 0,
  arredondamento  text NOT NULL DEFAULT 'nenhum',
  referencia_modo text NOT NULL DEFAULT 'maior',
  atualizado_por  integer,
  atualizado_em   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT precificacao_parametros_faixa_ck CHECK (
    frete_pct BETWEEN 0 AND 95 AND perda_pct BETWEEN 0 AND 95 AND impostos_pct BETWEEN 0 AND 95 AND
    cartao_pct BETWEEN 0 AND 95 AND comissao_pct BETWEEN 0 AND 95 AND despesas_pct BETWEEN 0 AND 95),
  CONSTRAINT precificacao_parametros_arred_ck CHECK (arredondamento IN ('nenhum','inteiro','90')),
  CONSTRAINT precificacao_parametros_ref_ck CHECK (referencia_modo IN ('maior','media','menor'))
);

-- 2) Margem por categoria e interruptor (auto = preço acompanha; congelado = preço parado).
CREATE TABLE IF NOT EXISTS precificacao_categorias (
  empresa_id     integer NOT NULL REFERENCES empresas(id),
  categoria      text NOT NULL,
  margem_pct     numeric(5,2) NOT NULL DEFAULT 0,
  modo           text NOT NULL DEFAULT 'congelado',
  atualizado_por integer,
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, categoria),
  CONSTRAINT precificacao_categorias_cat_ck CHECK (categoria IN ('IM','SC','IMPLANTE','OUTRAS','SEM_VIA')),
  CONSTRAINT precificacao_categorias_margem_ck CHECK (margem_pct BETWEEN 0 AND 95),
  CONSTRAINT precificacao_categorias_modo_ck CHECK (modo IN ('auto','congelado'))
);

-- 3) Preço de venda publicado por apresentação (é o que o "congelado" preserva).
CREATE TABLE IF NOT EXISTS preco_publicado (
  empresa_id                 integer NOT NULL,
  variante_id                integer NOT NULL,
  preco_centavos             integer NOT NULL,
  custo_referencia_centavos  integer,
  margem_pct                 numeric(5,2),
  origem                     text NOT NULL,
  publicado_em               timestamptz NOT NULL DEFAULT now(),
  publicado_por              integer,
  PRIMARY KEY (empresa_id, variante_id),
  CONSTRAINT preco_publicado_valores_ck CHECK (preco_centavos >= 0 AND origem IN ('auto','aplicar_agora','congelamento'))
);

-- 4) Histórico append-only: toda mudança de preço (matriz, orçamento ou substância) deixa rastro.
CREATE TABLE IF NOT EXISTS preco_publicado_historico (
  id             serial PRIMARY KEY,
  empresa_id     integer NOT NULL,
  variante_id    integer NOT NULL,
  alvo           text NOT NULL,
  alvo_id        integer,
  antes_centavos integer,
  depois_centavos integer NOT NULL,
  origem         text NOT NULL,
  criado_por     integer,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT preco_publicado_historico_alvo_ck CHECK (alvo IN ('matriz','orcamento','substancia'))
);
CREATE INDEX IF NOT EXISTS preco_publicado_historico_variante_idx ON preco_publicado_historico (empresa_id, variante_id, criado_em DESC);

-- 5) Reserva de estoque por item de protocolo (o "dinâmico").
CREATE TABLE IF NOT EXISTS estoque_reservas (
  id                    serial PRIMARY KEY,
  empresa_id            integer NOT NULL,
  protocol_id           integer NOT NULL,
  protocol_item_id      integer NOT NULL,
  client_id             integer,
  substance_id          integer NOT NULL,
  quantidade_reservada  integer NOT NULL,
  quantidade_consumida  integer NOT NULL DEFAULT 0,
  quantidade_liberada   integer NOT NULL DEFAULT 0,
  status                text NOT NULL DEFAULT 'ativa',
  criado_em             timestamptz NOT NULL DEFAULT now(),
  atualizado_em         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT estoque_reservas_item_uq UNIQUE (protocol_item_id),
  CONSTRAINT estoque_reservas_valores_ck CHECK (
    quantidade_reservada > 0 AND quantidade_consumida >= 0 AND quantidade_liberada >= 0 AND
    quantidade_consumida + quantidade_liberada <= quantidade_reservada),
  CONSTRAINT estoque_reservas_status_ck CHECK (status IN ('ativa','concluida','liberada'))
);
CREATE INDEX IF NOT EXISTS estoque_reservas_empresa_status_idx ON estoque_reservas (empresa_id, status, substance_id);
CREATE INDEX IF NOT EXISTS estoque_reservas_protocolo_idx ON estoque_reservas (protocol_id);

-- 6) Livro de movimentos (append-only; chave de idempotência impede baixa em dobro).
CREATE TABLE IF NOT EXISTS estoque_movimentos (
  id                 serial PRIMARY KEY,
  empresa_id         integer NOT NULL,
  substance_id       integer NOT NULL,
  tipo               text NOT NULL,
  quantidade         integer NOT NULL,
  reserva_id         integer REFERENCES estoque_reservas(id),
  stock_item_id      integer,
  lote               text,
  protocol_id        integer,
  application_id     integer,
  chave_idempotencia text NOT NULL,
  criado_em          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT estoque_movimentos_chave_uq UNIQUE (chave_idempotencia),
  CONSTRAINT estoque_movimentos_valores_ck CHECK (quantidade > 0 AND tipo IN ('RESERVA','CONSUMO','LIBERACAO'))
);
CREATE INDEX IF NOT EXISTS estoque_movimentos_substancia_idx ON estoque_movimentos (empresa_id, substance_id, criado_em DESC);

-- 19/11/2026: matriz — todas as vias + nome comercial da fonte (ver lib/db/migrations/20261119-matriz-vias-produto-fonte.sql)
-- Matriz de fornecedores: todas as vias de uso como categoria + nome comercial da fonte.
-- Aditiva e idempotente. A restrição de valores é trocada por outra MAIS LARGA (nenhum dado é apagado).

-- 1) Novas categorias de via: EV (endovenosa) e ID (intradérmica).
ALTER TABLE precificacao_categorias DROP CONSTRAINT IF EXISTS precificacao_categorias_cat_ck;
ALTER TABLE precificacao_categorias ADD CONSTRAINT precificacao_categorias_cat_ck
  CHECK (categoria IN ('IM','EV','SC','ID','IMPLANTE','OUTRAS','SEM_VIA'));

-- 2) EV e ID nascem com a margem e o modo que OUTRAS já tinha (hoje 0 % e automático), em cada clínica.
INSERT INTO precificacao_categorias (empresa_id, categoria, margem_pct, modo, atualizado_por)
SELECT empresa_id, nv.categoria, margem_pct, modo, atualizado_por
  FROM precificacao_categorias CROSS JOIN (VALUES ('EV'), ('ID')) AS nv(categoria)
 WHERE precificacao_categorias.categoria = 'OUTRAS'
ON CONFLICT (empresa_id, categoria) DO NOTHING;

-- 3) Nome comercial do produto como veio na tabela do laboratório (ex.: "Pill Food", "Bioprolin").
ALTER TABLE substance_ofertas ADD COLUMN IF NOT EXISTS produto_fonte text;
UPDATE substance_ofertas
   SET produto_fonte = btrim(split_part(fonte_texto, '|', 3))
 WHERE produto_fonte IS NULL AND origem_chave LIKE 'farmatec-%' AND split_part(fonte_texto, '|', 3) <> '';

-- Propostas de sinapses clínicas ficam separadas das ligações ativas até revisão humana.
CREATE TABLE IF NOT EXISTS sinapses_clinicas_propostas (
  id SERIAL PRIMARY KEY,
  pergunta_id TEXT NOT NULL,
  categoria TEXT NOT NULL,
  destino_tipo TEXT NOT NULL,
  destino_id INTEGER NOT NULL,
  eixo TEXT NOT NULL,
  justificativa TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDENTE'
    CHECK (status IN ('PENDENTE', 'APROVADA', 'RECUSADA')),
  criado_por INTEGER,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sinapses_clinicas_propostas_uk
    UNIQUE (pergunta_id, categoria, destino_tipo, destino_id)
);
CREATE INDEX IF NOT EXISTS sinapses_clinicas_propostas_status_idx
  ON sinapses_clinicas_propostas (status, id);

-- ── Papéis por clínica (Fatia 1 do Plano Mestre de Permissões) ─────────────
-- Cinco interruptores INDEPENDENTES por profissional e por clínica (empresa_id).
-- Aditivo e idempotente. Não substitui category/role atuais (Regra de Ouro).
CREATE TABLE IF NOT EXISTS professional_papeis_empresa (
  id              SERIAL PRIMARY KEY,
  professional_id INTEGER NOT NULL REFERENCES professionals(id),
  empresa_id      INTEGER NOT NULL REFERENCES empresas(id),
  is_clinic_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_doctor       BOOLEAN NOT NULL DEFAULT FALSE,
  is_nurse        BOOLEAN NOT NULL DEFAULT FALSE,
  is_reception    BOOLEAN NOT NULL DEFAULT FALSE,
  is_finance      BOOLEAN NOT NULL DEFAULT FALSE,
  origem          TEXT NOT NULL DEFAULT 'categoria',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT professional_papeis_empresa_uk UNIQUE (professional_id, empresa_id)
);
CREATE INDEX IF NOT EXISTS professional_papeis_empresa_empresa_idx
  ON professional_papeis_empresa (empresa_id);

-- Preenchimento inicial SÓ a partir da categoria já cadastrada (nada inventado).
INSERT INTO professional_papeis_empresa
  (professional_id, empresa_id, is_clinic_admin, is_doctor, is_nurse, is_reception, is_finance, origem)
SELECT p.id, p.empresa_id,
  p.category = 'administrador_clinica',
  p.category = 'medico',
  p.category = 'enfermagem',
  p.category = 'recepcao',
  p.category = 'financeiro',
  'categoria'
FROM professionals p
WHERE p.empresa_id IS NOT NULL
  AND p.category IN ('administrador_clinica','medico','enfermagem','recepcao','financeiro')
ON CONFLICT (professional_id, empresa_id) DO NOTHING;

-- Decisão do Dr. Caio (cenário 3): médico + administrador na própria clínica.
UPDATE professional_papeis_empresa SET is_clinic_admin = TRUE, origem = 'decisao_ceo', updated_at = NOW()
 WHERE professional_id = 6 AND empresa_id = 5 AND NOT is_clinic_admin;
INSERT INTO professional_papeis_empresa (professional_id, empresa_id, is_clinic_admin, is_doctor, origem)
SELECT 7, 2, TRUE, TRUE, 'decisao_ceo'
WHERE EXISTS (SELECT 1 FROM professionals WHERE id = 7) AND EXISTS (SELECT 1 FROM empresas WHERE id = 2)
ON CONFLICT (professional_id, empresa_id) DO NOTHING;

-- Pré-cadastro obrigatório da área do cliente (/area): só quem foi convidado é exigido.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS pre_cadastro_exigido BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS pre_cadastro_completo_em TIMESTAMPTZ;

-- Preserva o histórico de acesso e o consentimento da vitrine PAXMED.
-- Estas estruturas são administradas por SQL direto, fora do esquema Drizzle.
-- A migração é aditiva e idempotente: não remove nem substitui registros existentes.
CREATE TABLE IF NOT EXISTS acesso_primeiro_registro (
  id SERIAL PRIMARY KEY,
  tipo TEXT NOT NULL,
  pessoa_id INTEGER NOT NULL,
  primeiro_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  primeira_origem TEXT NOT NULL,
  ultimo_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT acesso_primeiro_tipo_ck CHECK (tipo IN ('cliente','profissional')),
  CONSTRAINT acesso_primeiro_unico UNIQUE (tipo, pessoa_id)
);

CREATE TABLE IF NOT EXISTS vitrine_contatos (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  telefone TEXT,
  clinica TEXT NOT NULL,
  especialidade TEXT NOT NULL,
  volume_protocolos TEXT,
  necessidade TEXT NOT NULL,
  user_agent TEXT,
  utm JSONB,
  source TEXT,
  contatado BOOLEAN NOT NULL DEFAULT false,
  contatado_em TIMESTAMPTZ,
  observacao TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE vitrine_contatos
  ADD COLUMN IF NOT EXISTS consentimento BOOLEAN;
ALTER TABLE vitrine_contatos
  ADD COLUMN IF NOT EXISTS consentimento_em TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS vitrine_contatos_email_idx
  ON vitrine_contatos (email);
CREATE INDEX IF NOT EXISTS vitrine_contatos_criado_em_idx
  ON vitrine_contatos (criado_em DESC);

-- 09/12/2026: preço-padrão de venda POR APLICAÇÃO, fixo por clínica.
-- Só amplia a lista de origens aceitas em preco_publicado. Nenhum dado é alterado; idempotente.
DO $$
BEGIN
  IF to_regclass('preco_publicado') IS NOT NULL THEN
    ALTER TABLE preco_publicado DROP CONSTRAINT IF EXISTS preco_publicado_valores_ck;
    ALTER TABLE preco_publicado ADD CONSTRAINT preco_publicado_valores_ck
      CHECK (preco_centavos >= 0 AND origem IN ('auto','aplicar_agora','congelamento','padrao_comercial'));
  END IF;
END $$;

-- === 20261209-paxmkt-base (PAXMKT etapa 1, aditivo) ===
-- 09/12/2026: PAXMKT etapa 1 (base). SOMENTE tabelas novas (aditivo); nenhuma tabela existente e alterada. Idempotente.
-- Sem preco, sem cobranca, sem metricas: so licenca, perfil, categorias, acessos e trilha de eventos.
CREATE TABLE IF NOT EXISTS paxmkt_categorias (
  slug text PRIMARY KEY,
  nome text NOT NULL CHECK (btrim(nome) <> ''),
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0
);
INSERT INTO paxmkt_categorias (slug, nome, ordem) VALUES
  ('clinica_medica','Clínica médica',1),('odontologia','Odontologia',2),('fisioterapia_pilates','Fisioterapia e Pilates',3),
  ('personal','Personal trainer',4),('nutricao','Nutrição',5),('estetica','Estética',6),('outra','Outra categoria',99)
ON CONFLICT (slug) DO NOTHING;

-- Licenca: SEM linha = NAO contratado (padrao bloqueado). So o dono da plataforma grava.
CREATE TABLE IF NOT EXISTS paxmkt_licencas (
  empresa_id integer PRIMARY KEY REFERENCES empresas(id),
  status text NOT NULL DEFAULT 'revogada' CHECK (status IN ('ativa','revogada')),
  submodulos text[] NOT NULL DEFAULT '{}',
  concedida_em timestamptz,
  revogada_em timestamptz,
  atualizado_por integer,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT paxmkt_licencas_submodulos_ck CHECK (submodulos <@ ARRAY['paxtraffic','paxlead','paxcrm','paxbrand']::text[])
);

-- Perfil comercial do tenant: empresa (PJ) ou profissional autonomo (PF), e a categoria.
CREATE TABLE IF NOT EXISTS paxmkt_perfil_empresa (
  empresa_id integer PRIMARY KEY REFERENCES empresas(id),
  tipo_pessoa text NOT NULL CHECK (tipo_pessoa IN ('PF','PJ')),
  categoria_slug text NOT NULL REFERENCES paxmkt_categorias(slug),
  corporate boolean NOT NULL DEFAULT false,
  atualizado_por integer,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- Acessos: corporate (equipe) ou cliente. Revogar = marcar, nunca apagar.
CREATE TABLE IF NOT EXISTS paxmkt_acessos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  tipo text NOT NULL CHECK (tipo IN ('corporate','cliente')),
  professional_id integer,
  client_id integer,
  concedido_por integer,
  concedido_em timestamptz NOT NULL DEFAULT now(),
  revogado_em timestamptz,
  revogado_por integer,
  CONSTRAINT paxmkt_acessos_alvo_ck CHECK (
    (tipo='corporate' AND professional_id IS NOT NULL AND client_id IS NULL) OR
    (tipo='cliente'   AND client_id IS NOT NULL AND professional_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS paxmkt_acessos_prof_ativo_uk ON paxmkt_acessos (empresa_id, professional_id) WHERE revogado_em IS NULL AND professional_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS paxmkt_acessos_cli_ativo_uk ON paxmkt_acessos (empresa_id, client_id) WHERE revogado_em IS NULL AND client_id IS NOT NULL;

-- Trilha de eventos (so acrescenta).
CREATE TABLE IF NOT EXISTS paxmkt_eventos (
  id bigserial PRIMARY KEY,
  empresa_id integer NOT NULL,
  acao text NOT NULL,
  detalhe jsonb NOT NULL DEFAULT '{}',
  ator integer,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS paxmkt_eventos_empresa_idx ON paxmkt_eventos (empresa_id, id DESC);
-- 09/12/2026: PAXMKT ciclo RLS. Idempotente. Protege as 5 tabelas paxmkt_* NO BANCO.
-- Motivo: a conexao da API e superusuaria (ignora RLS). Por isso a API troca para o papel paxmkt_app (sem privilegio)
-- DENTRO de cada transacao (SET LOCAL ROLE) e informa a empresa em app.paxmkt_empresa. Sem empresa informada = zero linhas.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paxmkt_app') THEN
    CREATE ROLE paxmkt_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;
-- quem conecta precisa poder assumir o papel (SET ROLE)
DO $$ BEGIN EXECUTE format('GRANT paxmkt_app TO %I', current_user); END $$;

CREATE OR REPLACE FUNCTION paxmkt_empresa_atual() RETURNS integer LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.paxmkt_empresa', true), '')::integer $$;

REVOKE ALL ON paxmkt_categorias, paxmkt_licencas, paxmkt_perfil_empresa, paxmkt_acessos, paxmkt_eventos FROM paxmkt_app;
GRANT USAGE ON SCHEMA public TO paxmkt_app;
GRANT EXECUTE ON FUNCTION paxmkt_empresa_atual() TO paxmkt_app;
GRANT SELECT ON paxmkt_categorias TO paxmkt_app;
GRANT SELECT, INSERT, UPDATE ON paxmkt_licencas, paxmkt_perfil_empresa, paxmkt_acessos TO paxmkt_app;
GRANT SELECT, INSERT ON paxmkt_eventos TO paxmkt_app;            -- trilha: so acrescenta
GRANT USAGE, SELECT ON SEQUENCE paxmkt_acessos_id_seq, paxmkt_eventos_id_seq TO paxmkt_app;
-- leitura minima (colunas) das tabelas de identidade, so para validar vinculo; nenhuma coluna clinica ou pessoal
GRANT SELECT (id, ativa) ON empresas TO paxmkt_app;
GRANT SELECT (id, empresa_id, active) ON professionals TO paxmkt_app;
GRANT SELECT (professional_id, empresa_id) ON professional_empresas TO paxmkt_app;
GRANT SELECT (id, empresa_id) ON clients TO paxmkt_app;

ALTER TABLE paxmkt_categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_licencas ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_perfil_empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_acessos ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_licencas FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_perfil_empresa FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_acessos FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_eventos FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS paxmkt_categorias_ler ON paxmkt_categorias;
CREATE POLICY paxmkt_categorias_ler ON paxmkt_categorias FOR SELECT TO paxmkt_app USING (true);
DROP POLICY IF EXISTS paxmkt_licencas_tenant ON paxmkt_licencas;
CREATE POLICY paxmkt_licencas_tenant ON paxmkt_licencas FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_perfil_tenant ON paxmkt_perfil_empresa;
CREATE POLICY paxmkt_perfil_tenant ON paxmkt_perfil_empresa FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_acessos_tenant ON paxmkt_acessos;
CREATE POLICY paxmkt_acessos_tenant ON paxmkt_acessos FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_eventos_ler ON paxmkt_eventos;
CREATE POLICY paxmkt_eventos_ler ON paxmkt_eventos FOR SELECT TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_eventos_inserir ON paxmkt_eventos;
CREATE POLICY paxmkt_eventos_inserir ON paxmkt_eventos FOR INSERT TO paxmkt_app WITH CHECK (empresa_id = paxmkt_empresa_atual());
-- 09/12/2026: PAXMKT contrato v1 do Lovable. Aditiva e idempotente. Fonte unica da licenca por modulo (5 estados) e dos precos versionados.
CREATE TABLE IF NOT EXISTS paxmkt_licenca_modulo (
  empresa_id integer NOT NULL,
  modulo text NOT NULL CHECK (modulo IN ('traffic','lead','crm','brand')),
  estado text NOT NULL DEFAULT 'nao_contratado' CHECK (estado IN ('nao_contratado','solicitado','em_implantacao','ativo','suspenso')),
  atualizado_por integer,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, modulo)
);
CREATE TABLE IF NOT EXISTS paxmkt_precos (
  versao text NOT NULL,
  modulo text NOT NULL CHECK (modulo IN ('traffic','lead','crm','brand')),
  implantacao_centavos integer NOT NULL CHECK (implantacao_centavos >= 0),
  mensalidade_centavos integer NOT NULL CHECK (mensalidade_centavos >= 0),
  vigente_desde date NOT NULL,
  PRIMARY KEY (versao, modulo)
);
CREATE TABLE IF NOT EXISTS paxmkt_descontos (
  versao text NOT NULL,
  min_modulos integer NOT NULL CHECK (min_modulos BETWEEN 1 AND 4),
  percentual integer NOT NULL CHECK (percentual BETWEEN 0 AND 100),
  PRIMARY KEY (versao, min_modulos)
);
-- Regra vigente ate revisao do Dr. Caio: 1 modulo 0%; 2 ou 3 modulos 10%; 4 modulos 18%.
INSERT INTO paxmkt_precos (versao, modulo, implantacao_centavos, mensalidade_centavos, vigente_desde) VALUES
 ('2026-12-v1','traffic',150000,250000,'2026-12-09'),
 ('2026-12-v1','lead',250000,120000,'2026-12-09'),
 ('2026-12-v1','crm',200000,150000,'2026-12-09'),
 ('2026-12-v1','brand',180000,220000,'2026-12-09') ON CONFLICT DO NOTHING;
INSERT INTO paxmkt_descontos (versao, min_modulos, percentual) VALUES ('2026-12-v1',1,0),('2026-12-v1',2,10),('2026-12-v1',4,18) ON CONFLICT DO NOTHING;
-- Sessoes v1 encerradas (DELETE /session). Token e guardado so como hash. Fora do alcance do papel paxmkt_app.
CREATE TABLE IF NOT EXISTS paxmkt_sessoes_revogadas (
  token_hash text PRIMARY KEY,
  professional_id integer,
  expira_em timestamptz NOT NULL,
  revogada_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE paxmkt_licenca_modulo ENABLE ROW LEVEL SECURITY; ALTER TABLE paxmkt_licenca_modulo FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_precos ENABLE ROW LEVEL SECURITY; ALTER TABLE paxmkt_descontos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON paxmkt_licenca_modulo, paxmkt_precos, paxmkt_descontos, paxmkt_sessoes_revogadas FROM paxmkt_app;
GRANT SELECT, INSERT, UPDATE ON paxmkt_licenca_modulo TO paxmkt_app;
GRANT SELECT ON paxmkt_precos, paxmkt_descontos TO paxmkt_app;
DROP POLICY IF EXISTS paxmkt_licmod_tenant ON paxmkt_licenca_modulo;
CREATE POLICY paxmkt_licmod_tenant ON paxmkt_licenca_modulo FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_precos_ler ON paxmkt_precos;
CREATE POLICY paxmkt_precos_ler ON paxmkt_precos FOR SELECT TO paxmkt_app USING (true);
DROP POLICY IF EXISTS paxmkt_descontos_ler ON paxmkt_descontos;
CREATE POLICY paxmkt_descontos_ler ON paxmkt_descontos FOR SELECT TO paxmkt_app USING (true);
-- Mais uma coluna minima de identidade lida pelo papel: empresas.nome/cidade/estado/criado_em sao lidos pela API (conexao normal), nao pelo papel.
