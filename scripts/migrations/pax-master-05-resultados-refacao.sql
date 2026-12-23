-- PAX-MASTER-05, frente D: LIVRO DE RESULTADOS das peças (acerto, falha ou desconhecido) e causa da falha. Aditiva e repetível. Só DEV nesta onda.
-- Regras: o livro só se acrescenta (o banco recusa alterar linha; só apaga empresas sintéticas de teste, faixa reservada a partir de 990000).
-- Sem FK para odonto4d_casos de propósito: restaurar a demonstração não apaga o livro. "Sem retorno" = desconhecido (nunca acerto, nunca falha).
-- Só a causa erro_desenho conta contra a IA; desvio_forno e outra ficam separados. Reversão (sem apagar dado): ALTER TABLE odonto4d_resultados RENAME TO odonto4d_resultados_desativada;
CREATE TABLE IF NOT EXISTS odonto4d_resultados (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  caso_id integer NOT NULL,
  fdi integer NOT NULL,
  peca_versao integer NOT NULL,
  resultado text NOT NULL CHECK (resultado IN ('acerto','falha','desconhecido')),
  causa text CHECK (causa IN ('erro_desenho','desvio_forno','outra')),
  observacao text,
  papel text NOT NULL,
  chave text NOT NULL,
  origem text NOT NULL DEFAULT 'registro' CHECK (origem IN ('registro','refacao')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT odonto4d_resultados_causa_coerente CHECK ((resultado = 'falha' AND causa IS NOT NULL) OR (resultado <> 'falha' AND causa IS NULL)),
  CONSTRAINT odonto4d_resultados_chave_unica UNIQUE (empresa_id, chave)
);
CREATE INDEX IF NOT EXISTS odonto4d_resultados_idx ON odonto4d_resultados (empresa_id, caso_id, fdi, peca_versao, id DESC);

CREATE OR REPLACE FUNCTION odonto4d_resultados_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'odonto4d_resultados so se acrescenta: o registro % nao pode ser alterado', OLD.id; END IF;
  IF TG_OP = 'DELETE' AND OLD.empresa_id < 990000 THEN RAISE EXCEPTION 'odonto4d_resultados so se acrescenta: o registro % nao pode ser apagado', OLD.id; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto4d_resultados_so_acrescenta ON odonto4d_resultados;
CREATE TRIGGER odonto4d_resultados_so_acrescenta BEFORE UPDATE OR DELETE ON odonto4d_resultados FOR EACH ROW EXECUTE FUNCTION odonto4d_resultados_so_acrescenta();
