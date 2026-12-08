-- Base isolada de PAXCARE Credits. Não instala rotas nem ativa cobranças.
-- Pré-requisitos: empresas e paxcare_contas já existentes.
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

CREATE TABLE IF NOT EXISTS paxcare_credits_movimentos (
  id BIGSERIAL PRIMARY KEY,
  carteira_id BIGINT NOT NULL REFERENCES paxcare_credits_carteiras(id),
  reserva_id BIGINT NOT NULL,
  chave TEXT NOT NULL CHECK (length(chave) BETWEEN 1 AND 200 AND btrim(chave) = chave),
  natureza TEXT NOT NULL CHECK (natureza IN ('reserva', 'liquidacao', 'liberacao', 'estorno')),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos BETWEEN 1 AND 2147483647),
  disponivel_apos_centavos BIGINT NOT NULL CHECK (disponivel_apos_centavos BETWEEN 0 AND 2147483647),
  reservado_apos_centavos BIGINT NOT NULL CHECK (reservado_apos_centavos BETWEEN 0 AND 2147483647),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (carteira_id, reserva_id) REFERENCES paxcare_credits_reservas(carteira_id, id),
  UNIQUE (carteira_id, chave),
  UNIQUE (carteira_id, reserva_id, natureza)
);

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
