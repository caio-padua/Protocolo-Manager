-- Linha Única 3D (PAX-MASTER-05, frente A). Aditivo, repetível, só DESENVOLVIMENTO. Casos sintéticos nesta onda.
-- Nunca apaga nem sobrescreve: cada gravação é uma versão nova. Sem cobrança, sem envio, sem IA.
CREATE TABLE IF NOT EXISTS odonto_linha_unica_casos (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL,
  chave TEXT NOT NULL,
  nome TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, chave)
);
CREATE TABLE IF NOT EXISTS odonto_linha_unica_versoes (
  id SERIAL PRIMARY KEY,
  caso_id INTEGER NOT NULL REFERENCES odonto_linha_unica_casos(id),
  empresa_id INTEGER NOT NULL,
  versao INTEGER NOT NULL,
  profissional_id INTEGER,
  nome TEXT NOT NULL,
  -- Caso normalizado pelo servidor (campo desconhecido descartado). Nunca é o texto cru recebido.
  payload JSONB NOT NULL,
  -- Validação RECALCULADA pelo servidor (falhas, avisos, não medido). Métrica enviada pelo navegador é ignorada.
  validacao JSONB NOT NULL,
  impressao TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (caso_id, versao)
);
CREATE INDEX IF NOT EXISTS odonto_linha_unica_versoes_emp_idx ON odonto_linha_unica_versoes (empresa_id, caso_id, versao DESC);

-- Revisão independente: o banco também garante "só dado sintético" e "só se acrescenta" (nunca editar nem apagar caso ou versão).
-- Apagar só é permitido na faixa de empresa >= 990000, reservada a testes sintéticos.
ALTER TABLE odonto_linha_unica_casos ADD COLUMN IF NOT EXISTS sintetico boolean NOT NULL DEFAULT true CHECK (sintetico);
CREATE OR REPLACE FUNCTION odonto_linha_unica_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser alterado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' AND OLD.empresa_id < 990000 THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser apagado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_linha_unica_casos_so_acrescenta ON odonto_linha_unica_casos;
CREATE TRIGGER odonto_linha_unica_casos_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_linha_unica_casos FOR EACH ROW EXECUTE FUNCTION odonto_linha_unica_so_acrescenta();
DROP TRIGGER IF EXISTS odonto_linha_unica_versoes_so_acrescenta ON odonto_linha_unica_versoes;
CREATE TRIGGER odonto_linha_unica_versoes_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_linha_unica_versoes FOR EACH ROW EXECUTE FUNCTION odonto_linha_unica_so_acrescenta();
