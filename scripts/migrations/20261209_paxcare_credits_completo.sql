-- PAXCARE Credits completo + Identidade Global + Reversão/Franquia + Recarga Pix Sandbox + CAM Voice (homologação).
-- Aditiva, idempotente e preservando integralmente tabelas e contratos existentes (Regra de Ouro: nunca DROP).
-- Pré-requisitos: empresas, clients, paxcare_contas, paxcare_planos, paxcare_assinaturas, paxcare_consumo.

-- 1. Base de carteiras, reservas e movimentos (compatível com 20261207_paxcare_credits_carteira_base.sql)
CREATE TABLE IF NOT EXISTS paxcare_credits_carteiras (
  id BIGSERIAL PRIMARY KEY,
  conta_id INTEGER NOT NULL REFERENCES paxcare_contas(id),
  entidade_id INTEGER NOT NULL REFERENCES empresas(id),
  ambiente TEXT NOT NULL CHECK (ambiente IN ('teste', 'real')),
  disponivel_centavos BIGINT NOT NULL DEFAULT 0 CHECK (disponivel_centavos BETWEEN 0 AND 2147483647),
  reservado_centavos BIGINT NOT NULL DEFAULT 0 CHECK (reservado_centavos BETWEEN 0 AND 2147483647),
  criada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (conta_id, entidade_id, ambiente)
);

ALTER TABLE paxcare_credits_carteiras
  ADD COLUMN IF NOT EXISTS entidade_credora_nome TEXT,
  ADD COLUMN IF NOT EXISTS conta_provedor_ref TEXT NOT NULL DEFAULT 'paxmed_homologacao',
  ADD COLUMN IF NOT EXISTS pagador_tipo TEXT NOT NULL DEFAULT 'cliente_b2c' CHECK (pagador_tipo = 'cliente_b2c');

CREATE TABLE IF NOT EXISTS paxcare_credits_reservas (
  id BIGSERIAL PRIMARY KEY,
  carteira_id BIGINT NOT NULL REFERENCES paxcare_credits_carteiras(id),
  chave TEXT NOT NULL CHECK (length(chave) BETWEEN 1 AND 200 AND btrim(chave) = chave),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos BETWEEN 1 AND 2147483647),
  estado TEXT NOT NULL CHECK (estado IN ('reservada', 'liquidada', 'liberada', 'estornada')),
  criada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (carteira_id, chave),
  UNIQUE (carteira_id, id)
);

ALTER TABLE paxcare_credits_reservas
  ADD COLUMN IF NOT EXISTS categoria_servico TEXT,
  ADD COLUMN IF NOT EXISTS canal TEXT,
  ADD COLUMN IF NOT EXISTS unidades INTEGER,
  ADD COLUMN IF NOT EXISTS preco_tabela_centavos BIGINT,
  ADD COLUMN IF NOT EXISTS franquia_abatida INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS desconto_centavos BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custo_estimado_microrreais BIGINT,
  ADD COLUMN IF NOT EXISTS plano_versao_ref TEXT,
  ADD COLUMN IF NOT EXISTS comprovante_ref TEXT;

CREATE TABLE IF NOT EXISTS paxcare_credits_movimentos (
  id BIGSERIAL PRIMARY KEY,
  carteira_id BIGINT NOT NULL REFERENCES paxcare_credits_carteiras(id),
  reserva_id BIGINT,
  chave TEXT NOT NULL CHECK (length(chave) BETWEEN 1 AND 200 AND btrim(chave) = chave),
  natureza TEXT NOT NULL CHECK (natureza IN ('reserva', 'liquidacao', 'liberacao', 'estorno', 'credito_recarga')),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos BETWEEN 1 AND 2147483647),
  disponivel_apos_centavos BIGINT NOT NULL CHECK (disponivel_apos_centavos BETWEEN 0 AND 2147483647),
  reservado_apos_centavos BIGINT NOT NULL CHECK (reservado_apos_centavos BETWEEN 0 AND 2147483647),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (carteira_id, reserva_id) REFERENCES paxcare_credits_reservas(carteira_id, id),
  UNIQUE (carteira_id, chave)
);

-- Ajusta restrições existentes caso a tabela tenha vindo de 20261207_paxcare_credits_carteira_base.sql
ALTER TABLE paxcare_credits_movimentos ALTER COLUMN reserva_id DROP NOT NULL;
ALTER TABLE paxcare_credits_movimentos DROP CONSTRAINT IF EXISTS paxcare_credits_movimentos_natureza_check;
ALTER TABLE paxcare_credits_movimentos
  ADD CONSTRAINT paxcare_credits_movimentos_natureza_check
  CHECK (natureza IN ('reserva', 'liquidacao', 'liberacao', 'estorno', 'credito_recarga'));

ALTER TABLE paxcare_credits_movimentos
  ADD COLUMN IF NOT EXISTS categoria_servico TEXT,
  ADD COLUMN IF NOT EXISTS canal TEXT,
  ADD COLUMN IF NOT EXISTS unidades INTEGER,
  ADD COLUMN IF NOT EXISTS preco_tabela_centavos BIGINT,
  ADD COLUMN IF NOT EXISTS franquia_abatida INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS desconto_centavos BIGINT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custo_estimado_microrreais BIGINT,
  ADD COLUMN IF NOT EXISTS custo_conciliado_centavos BIGINT,
  ADD COLUMN IF NOT EXISTS comprovante_ref TEXT,
  ADD COLUMN IF NOT EXISTS recarga_id BIGINT,
  ADD COLUMN IF NOT EXISTS entidade_credora_nome TEXT,
  ADD COLUMN IF NOT EXISTS conta_provedor_ref TEXT,
  ADD COLUMN IF NOT EXISTS plano_versao_ref TEXT,
  ADD COLUMN IF NOT EXISTS estado_operacao TEXT DEFAULT 'confirmado';

CREATE UNIQUE INDEX IF NOT EXISTS ux_paxcare_credits_mov_reserva_nat
  ON paxcare_credits_movimentos (carteira_id, reserva_id, natureza)
  WHERE reserva_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_paxcare_credits_mov_carteira_criado
  ON paxcare_credits_movimentos (carteira_id, criado_em DESC);

CREATE OR REPLACE FUNCTION paxcare_credits_impedir_alteracao_movimento() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Movimentos de PAXCARE Credits são imutáveis';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='paxcare_credits_movimentos'::regclass
                 AND tgname='paxcare_credits_movimento_imutavel' AND NOT tgisinternal) THEN
    CREATE TRIGGER paxcare_credits_movimento_imutavel
    BEFORE UPDATE OR DELETE ON paxcare_credits_movimentos
    FOR EACH ROW EXECUTE FUNCTION paxcare_credits_impedir_alteracao_movimento();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='paxcare_credits_movimentos'::regclass
                 AND tgname='paxcare_credits_movimento_sem_truncate' AND NOT tgisinternal) THEN
    CREATE TRIGGER paxcare_credits_movimento_sem_truncate
    BEFORE TRUNCATE ON paxcare_credits_movimentos
    FOR EACH STATEMENT EXECUTE FUNCTION paxcare_credits_impedir_alteracao_movimento();
  END IF;
END;
$$;

-- 2. Recargas Pix (sandbox Asaas + fotografia imutável de credor/ambiente/conta + conciliação)
CREATE TABLE IF NOT EXISTS paxcare_credits_recargas (
  id BIGSERIAL PRIMARY KEY,
  carteira_id BIGINT NOT NULL REFERENCES paxcare_credits_carteiras(id),
  conta_id INTEGER NOT NULL REFERENCES paxcare_contas(id),
  entidade_id INTEGER NOT NULL REFERENCES empresas(id),
  ambiente TEXT NOT NULL CHECK (ambiente IN ('teste', 'real')),
  entidade_credora_nome TEXT NOT NULL,
  conta_provedor_ref TEXT NOT NULL,
  provedor TEXT NOT NULL CHECK (provedor IN ('asaas_sandbox', 'asaas_producao')),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos BETWEEN 100 AND 2147483647),
  chave_idempotencia TEXT NOT NULL UNIQUE,
  provedor_cobranca_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('pendente', 'confirmada', 'cancelada', 'divergente', 'incerta')),
  pix_qr_code_base64 TEXT,
  pix_copia_cola TEXT,
  invoice_url TEXT,
  expira_em TIMESTAMPTZ,
  confirmada_em TIMESTAMPTZ,
  conciliada_em TIMESTAMPTZ,
  movimento_id BIGINT REFERENCES paxcare_credits_movimentos(id),
  webhook_evento_id TEXT,
  erro_detalhe TEXT,
  criada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizada_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_paxcare_recarga_provedor_id
  ON paxcare_credits_recargas (provedor, provedor_cobranca_id)
  WHERE provedor_cobranca_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_paxcare_recargas_carteira
  ON paxcare_credits_recargas (carteira_id, criada_em DESC);

-- 3. Tarifas e custos versionados (Corporate / PAX Finance) — nada inventado, nasce NULL/rascunho
CREATE TABLE IF NOT EXISTS paxcare_credits_tarifas (
  id SERIAL PRIMARY KEY,
  codigo_servico TEXT NOT NULL,
  nome TEXT NOT NULL,
  categoria TEXT NOT NULL CHECK (categoria IN ('cam_texto', 'cam_voice', 'cam_voice_plus', 'solicitacao', 'documento_opcional', 'tecnico')),
  unidade TEXT NOT NULL,
  versao INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'ativo', 'encerrado')),
  preco_tabela_centavos BIGINT CHECK (preco_tabela_centavos IS NULL OR preco_tabela_centavos >= 0),
  custo_estimado_microrreais BIGINT CHECK (custo_estimado_microrreais IS NULL OR custo_estimado_microrreais >= 0),
  custo_conciliado_centavos BIGINT CHECK (custo_conciliado_centavos IS NULL OR custo_conciliado_centavos >= 0),
  margem_minima_pct NUMERIC(5,2) CHECK (margem_minima_pct IS NULL OR (margem_minima_pct >= 0 AND margem_minima_pct <= 100)),
  entidade_credora_id INTEGER REFERENCES empresas(id),
  ambiente TEXT NOT NULL DEFAULT 'teste' CHECK (ambiente IN ('teste', 'real')),
  aprovado_por TEXT,
  aprovado_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (codigo_servico, versao, ambiente)
);

-- 4. Evolução aditiva em paxcare_planos, paxcare_assinaturas e paxcare_consumo (identidade global + reversão/franquia)
ALTER TABLE paxcare_planos
  ADD COLUMN IF NOT EXISTS codigo TEXT,
  ADD COLUMN IF NOT EXISTS versao INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS ordem INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS credor_entidade_id INTEGER REFERENCES empresas(id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_paxcare_planos_codigo_versao
  ON paxcare_planos (codigo, versao)
  WHERE codigo IS NOT NULL;

ALTER TABLE paxcare_assinaturas
  ADD COLUMN IF NOT EXISTS conta_id INTEGER REFERENCES paxcare_contas(id),
  ADD COLUMN IF NOT EXISTS vigenci_inicio TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS plano_anterior_id INTEGER REFERENCES paxcare_planos(id);

CREATE INDEX IF NOT EXISTS idx_paxcare_assinaturas_conta_status
  ON paxcare_assinaturas (conta_id, status)
  WHERE conta_id IS NOT NULL;

ALTER TABLE paxcare_consumo
  ADD COLUMN IF NOT EXISTS estornado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS estorno_chave TEXT,
  ADD COLUMN IF NOT EXISTS estorno_motivo TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_paxcare_consumo_estorno_chave
  ON paxcare_consumo (assinatura_id, estorno_chave)
  WHERE estorno_chave IS NOT NULL;

-- 5. CAM Voice: catálogo das 9 vozes (sem inventar IDs reais) + licenças B2B (rascunho) + consentimentos
CREATE TABLE IF NOT EXISTS cam_voice_vozes (
  id SERIAL PRIMARY KEY,
  nome TEXT NOT NULL UNIQUE,
  genero_vocal TEXT NOT NULL CHECK (genero_vocal IN ('feminina', 'masculina')),
  idioma TEXT NOT NULL DEFAULT 'pt-BR',
  provedor TEXT,
  provider_voice_id TEXT,
  amostra_url TEXT,
  status_verificacao TEXT NOT NULL DEFAULT 'pendente_verificacao_provedor'
    CHECK (status_verificacao IN ('pendente_verificacao_provedor', 'verificada', 'indisponivel')),
  ativa BOOLEAN NOT NULL DEFAULT FALSE,
  atualizada_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cam_voice_licencas (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id),
  ambiente TEXT NOT NULL DEFAULT 'teste' CHECK (ambiente IN ('teste', 'real')),
  nivel TEXT NOT NULL CHECK (nivel IN ('texto', 'voice', 'voice_plus')),
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'ativa', 'suspensa', 'cancelada')),
  implantacao_centavos INTEGER,
  mensalidade_centavos INTEGER,
  aprovacao_cobranca BOOLEAN NOT NULL DEFAULT FALSE,
  voz_ativa BOOLEAN NOT NULL DEFAULT FALSE,
  expressividade_ativa BOOLEAN NOT NULL DEFAULT FALSE,
  privacidade_voz_aprovada BOOLEAN NOT NULL DEFAULT FALSE,
  privacidade_expressividade_aprovada BOOLEAN NOT NULL DEFAULT FALSE,
  vigencia_inicio TIMESTAMPTZ,
  vigencia_fim TIMESTAMPTZ,
  criada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizada_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_cam_voice_licenca_ativa
  ON cam_voice_licencas (empresa_id, ambiente)
  WHERE status = 'ativa';

CREATE TABLE IF NOT EXISTS cam_voice_consentimentos (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id),
  cliente_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  ambiente TEXT NOT NULL DEFAULT 'teste' CHECK (ambiente IN ('teste', 'real')),
  provedor TEXT NOT NULL,
  finalidade TEXT NOT NULL CHECK (finalidade IN ('transcricao', 'sintese', 'expressividade')),
  status TEXT NOT NULL CHECK (status IN ('ativo', 'revogado')),
  termo_hash TEXT NOT NULL,
  inicio_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  fim_em TIMESTAMPTZ,
  revogado_em TIMESTAMPTZ,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (empresa_id, cliente_id, ambiente, provedor, finalidade)
);
