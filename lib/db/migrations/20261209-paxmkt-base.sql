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

-- Origem da revogação geral: true = decisão explícita do dono (PUT /paxmkt/licenca); false = sincronia automática dos módulos.
-- Revogação do dono nunca é desfeita por mudança de módulo.
ALTER TABLE paxmkt_licencas ADD COLUMN IF NOT EXISTS revogada_pelo_dono boolean NOT NULL DEFAULT false;
