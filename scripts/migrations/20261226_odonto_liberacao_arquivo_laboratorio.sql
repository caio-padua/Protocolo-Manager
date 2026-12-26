-- Liberação de UM arquivo odontológico a UM laboratório (decidida pelo cliente ou pela clínica, revogável na hora).
-- Aditiva e repetível. Só DEV nesta onda (produção exige ordem escrita do Dr. Caio). Nada é apagado: revogar = liberado=false.
-- Reversão sem apagar dado: UPDATE odonto_exame_lab_liberacao SET liberado = false;
CREATE TABLE IF NOT EXISTS odonto_exame_lab_liberacao (
  id serial PRIMARY KEY,
  exame_id integer NOT NULL REFERENCES odonto_exames(id),
  client_id integer NOT NULL REFERENCES clients(id),
  clinica_empresa_id integer NOT NULL REFERENCES empresas(id),
  laboratorio_empresa_id integer NOT NULL REFERENCES empresas(id),
  liberado boolean NOT NULL DEFAULT false,
  por text NOT NULL CHECK (por IN ('cliente', 'clinica')),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT odonto_exame_lab_liberacao_unica UNIQUE (exame_id, laboratorio_empresa_id),
  CONSTRAINT odonto_exame_lab_liberacao_distintas CHECK (laboratorio_empresa_id <> clinica_empresa_id)
);
CREATE INDEX IF NOT EXISTS odonto_exame_lab_liberacao_lab_idx ON odonto_exame_lab_liberacao (laboratorio_empresa_id, liberado);

-- Histórico só se acrescenta: quem liberou, quem revogou e cada leitura feita pelo laboratório.
CREATE TABLE IF NOT EXISTS odonto_exame_lab_historico (
  id serial PRIMARY KEY,
  exame_id integer NOT NULL,
  client_id integer NOT NULL,
  clinica_empresa_id integer NOT NULL,
  laboratorio_empresa_id integer NOT NULL,
  acao text NOT NULL CHECK (acao IN ('liberou', 'revogou', 'leu')),
  por text NOT NULL,
  quando timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS odonto_exame_lab_historico_exame_idx ON odonto_exame_lab_historico (exame_id, quando);

CREATE OR REPLACE FUNCTION odonto_exame_lab_historico_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser alterado nem apagado', TG_TABLE_NAME;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_exame_lab_historico_so_acrescenta ON odonto_exame_lab_historico;
CREATE TRIGGER odonto_exame_lab_historico_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_exame_lab_historico FOR EACH ROW EXECUTE FUNCTION odonto_exame_lab_historico_so_acrescenta();
