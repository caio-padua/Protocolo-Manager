-- PX-E1-24F (aditivo ao E1/R3): rodada de 3 inferências (visão, projeto, auditoria) com reserva ANTES da chamada, recibo por chamada, limite de custo autorizado
-- e modelo configurável por papel. Só DEV (produção exige ordem escrita do Dr. Caio). Aditiva e repetível; nada é apagado nem renomeado.
-- Pré-requisitos: pax-odonto-e1-manifesto.sql, pax-odonto-e1-r3.sql.
-- Reversão sem apagar dado:
--   UPDATE odonto_ia_limites SET ativo = false;                      (bloqueia toda chamada real; sem linha ativa o padrão já é BLOQUEADO)
--   UPDATE odonto_ia_config SET ativo = false;                       (nenhum papel tem serviço configurado)
--   As colunas rodada_id/chamada_id de odonto_ia_saidas ficam nulas para o legado; lerPapeis continua lendo as saídas sem rodada exatamente como antes.

-- 1) Serviço e modelo POR PAPEL (editável sem mexer no código). Preço opcional por milhão de tokens: sem preço informado o custo fica "não informado" (nunca inventado).
CREATE TABLE IF NOT EXISTS odonto_ia_config (
  papel text PRIMARY KEY CHECK (papel IN ('visao', 'projeto', 'auditoria')),
  servico text NOT NULL CHECK (servico IN ('anthropic', 'gemini', 'openai', 'openrouter')),
  modelo text NOT NULL CHECK (length(modelo) BETWEEN 1 AND 120),
  ativo boolean NOT NULL DEFAULT true,
  preco_entrada_usd_por_mtok numeric(12, 6) CHECK (preco_entrada_usd_por_mtok IS NULL OR preco_entrada_usd_por_mtok >= 0),
  preco_saida_usd_por_mtok numeric(12, 6) CHECK (preco_saida_usd_por_mtok IS NULL OR preco_saida_usd_por_mtok >= 0),
  max_tokens_saida integer NOT NULL DEFAULT 8192 CHECK (max_tokens_saida BETWEEN 256 AND 65536),
  timeout_ms integer NOT NULL DEFAULT 90000 CHECK (timeout_ms BETWEEN 1000 AND 600000),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
-- Partida: visão em Gemini (imagem), projeto em Anthropic, auditoria em OpenAI. Serviços DIFERENTES para a auditoria ser independente do projeto. Editável na tabela.
INSERT INTO odonto_ia_config (papel, servico, modelo) VALUES
  ('visao', 'gemini', 'gemini-4-neon'),
  ('projeto', 'anthropic', 'claude-sonnet-5-6'),
  ('auditoria', 'openai', 'gpt-6.1-sol')
ON CONFLICT (papel) DO NOTHING;

-- 2) Limite de custo AUTORIZADO por clínica. SEM LINHA ATIVA = BLOQUEADO (padrão). Quem cadastra é quem tem autoridade no Manager; o código nunca inventa limite.
CREATE TABLE IF NOT EXISTS odonto_ia_limites (
  empresa_id integer PRIMARY KEY,
  ativo boolean NOT NULL DEFAULT false,
  teto_custo_usd numeric(12, 4) NOT NULL CHECK (teto_custo_usd >= 0),
  custo_max_chamada_usd numeric(12, 4) NOT NULL CHECK (custo_max_chamada_usd >= 0),
  teto_chamadas integer NOT NULL CHECK (teto_chamadas >= 0),
  autorizado_por text NOT NULL CHECK (length(autorizado_por) > 0),
  autorizado_em timestamptz NOT NULL DEFAULT now(),
  -- Contadores ATÔMICOS (uma linha, uma atualização): a reserva só passa se couber no teto. Custo desconhecido conta como o máximo autorizado por chamada (conservador).
  usado_usd numeric(12, 4) NOT NULL DEFAULT 0 CHECK (usado_usd >= 0),
  chamadas_usadas integer NOT NULL DEFAULT 0 CHECK (chamadas_usadas >= 0)
);

-- 3) Rodada: escopo vinculado no servidor (clínica, ordem, dente, revisão) + hash do envelope de entradas. O mesmo envelope na mesma clínica/ordem/dente é a MESMA rodada (duas abas não duplicam).
CREATE TABLE IF NOT EXISTS odonto_ia_rodadas (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  caso_chave text NOT NULL,
  fdi integer NOT NULL CHECK (fdi BETWEEN 11 AND 85),
  revisao integer NOT NULL CHECK (revisao >= 1),
  envelope_sha256 text NOT NULL CHECK (envelope_sha256 ~ '^[0-9a-f]{64}$'),
  entradas_sha256 jsonb NOT NULL,
  estado text NOT NULL DEFAULT 'aberta' CHECK (estado IN ('aberta', 'consolidada', 'bloqueada')),
  motivo text,
  -- métricas por dente da revisão (média, P95, cobertura, pontos reservados), calculadas pelo servidor; servem para PRESERVAR a revisão anterior se a nova piorar
  metricas jsonb,
  real boolean NOT NULL DEFAULT false,
  criado_por integer,
  criado_em timestamptz NOT NULL DEFAULT now(),
  consolidada_em timestamptz,
  UNIQUE (id, empresa_id),
  UNIQUE (empresa_id, caso_chave, fdi, revisao),
  UNIQUE (empresa_id, caso_chave, fdi, envelope_sha256)
);

-- 4) Chamada: UMA linha por papel e tentativa, criada (reservada) ANTES de qualquer rede. FK composta amarra a chamada à MESMA clínica da rodada.
CREATE TABLE IF NOT EXISTS odonto_ia_chamadas (
  id serial PRIMARY KEY,
  rodada_id integer NOT NULL,
  empresa_id integer NOT NULL,
  papel text NOT NULL CHECK (papel IN ('visao', 'projeto', 'auditoria')),
  tentativa integer NOT NULL DEFAULT 1 CHECK (tentativa >= 1),
  estado text NOT NULL CHECK (estado IN ('reservada', 'enviada', 'incerta', 'concluida', 'falhou', 'reconciliada', 'bloqueada')),
  servico text NOT NULL,
  modelo_pedido text NOT NULL,
  modelo_resolvido text,
  duble boolean NOT NULL DEFAULT false,
  teste_cego boolean NOT NULL DEFAULT false,
  entrada_sha256 text NOT NULL CHECK (entrada_sha256 ~ '^[0-9a-f]{64}$'),
  origem_sha256 text,
  saida_sha256 text,
  recibo_id text,
  recibo_sha256 text,
  tokens_entrada integer,
  tokens_saida integer,
  latencia_ms integer,
  custo_usd numeric(12, 6),
  custo_reservado_usd numeric(12, 4) NOT NULL DEFAULT 0,
  motivo text,
  reservada_em timestamptz NOT NULL DEFAULT now(),
  enviada_em timestamptz,
  concluida_em timestamptz,
  UNIQUE (rodada_id, papel, tentativa),
  FOREIGN KEY (rodada_id, empresa_id) REFERENCES odonto_ia_rodadas (id, empresa_id)
);
-- No máximo UMA tentativa viva por papel dentro da rodada: a segunda aba encontra a primeira e não reenvia.
CREATE UNIQUE INDEX IF NOT EXISTS odonto_ia_chamadas_viva_idx ON odonto_ia_chamadas (rodada_id, papel) WHERE estado IN ('reservada', 'enviada', 'incerta', 'concluida', 'reconciliada');
CREATE INDEX IF NOT EXISTS odonto_ia_chamadas_empresa_idx ON odonto_ia_chamadas (empresa_id, id DESC);

-- 5) A saída gravada passa a apontar para a rodada e a chamada que a produziu (nulo = legado). Uma chamada gera no máximo uma saída.
ALTER TABLE odonto_ia_saidas ADD COLUMN IF NOT EXISTS rodada_id integer;
ALTER TABLE odonto_ia_saidas ADD COLUMN IF NOT EXISTS chamada_id integer;
CREATE UNIQUE INDEX IF NOT EXISTS odonto_ia_saidas_chamada_uq ON odonto_ia_saidas (chamada_id) WHERE chamada_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS odonto_ia_saidas_rodada_idx ON odonto_ia_saidas (rodada_id) WHERE rodada_id IS NOT NULL;
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_saidas_rodada_fk') THEN
    ALTER TABLE odonto_ia_saidas ADD CONSTRAINT odonto_ia_saidas_rodada_fk FOREIGN KEY (rodada_id, empresa_id) REFERENCES odonto_ia_rodadas (id, empresa_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'odonto_ia_saidas_chamada_fk') THEN
    ALTER TABLE odonto_ia_saidas ADD CONSTRAINT odonto_ia_saidas_chamada_fk FOREIGN KEY (chamada_id) REFERENCES odonto_ia_chamadas (id);
  END IF;
END $do$;
