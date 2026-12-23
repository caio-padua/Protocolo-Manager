-- PAX-MASTER-05, frente E: cronômetro por etapa (fluxo PaxMed x fluxo habitual) em casos com elegibilidade fixada ANTES, e agregados com grupo mínimo.
-- Aditiva, repetível, só DESENVOLVIMENTO. Esta onda só aceita dado SINTÉTICO (coluna sintetico com CHECK): nenhum número real é inventado nem aceito.
-- Parâmetros e etapas moram no banco (Zero hardcode); a tela administrativa deles é pendência declarada.
-- Reversão sem apagar dado: renomear as tabelas odonto_metricas_* para *_desativada.
CREATE TABLE IF NOT EXISTS odonto_metricas_parametros (
  chave text PRIMARY KEY,
  valor integer NOT NULL CHECK (valor > 0),
  descricao text NOT NULL
);
INSERT INTO odonto_metricas_parametros (chave, valor, descricao) VALUES
  ('grupo_minimo_casos', 10, 'Menor número de casos concluídos para um agregado aparecer. Valor inicial de estudo: o Dr. Caio decide o definitivo.'),
  ('grupo_minimo_empresas', 3, 'Menor número de clínicas diferentes para um agregado aparecer (uma clínica sozinha nunca é exposta). Valor inicial de estudo.'),
  ('meta_prazo_dias', 7, 'Hipótese declarada pelo Dr. Caio: caso concluído em até 7 dias. Estado: A TESTAR. Definição de início e fim a confirmar.')
ON CONFLICT (chave) DO NOTHING;

CREATE TABLE IF NOT EXISTS odonto_metricas_etapas_catalogo (
  etapa text PRIMARY KEY,
  rotulo text NOT NULL,
  ordem integer NOT NULL UNIQUE,
  ativa boolean NOT NULL DEFAULT true
);
INSERT INTO odonto_metricas_etapas_catalogo (etapa, rotulo, ordem) VALUES
  ('relato','Relato do cliente',1), ('confirmacao','Confirmação do dentista',2), ('projeto','Projeto da peça',3),
  ('conferencia','Conferência com a máquina',4), ('laboratorio','Laboratório (ordem e ajuste)',5), ('aceite','Aceite da peça',6), ('entrega','Entrega',7)
ON CONFLICT (etapa) DO NOTHING;

-- A coorte fixa o critério de elegibilidade de cada caso ANTES de qualquer tempo ser marcado. O critério não pode ser alterado depois.
CREATE TABLE IF NOT EXISTS odonto_metricas_coortes (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  caso_chave text NOT NULL,
  criterio_versao text NOT NULL CHECK (length(btrim(criterio_versao)) > 0),
  criterio_texto text NOT NULL CHECK (length(btrim(criterio_texto)) > 0),
  sintetico boolean NOT NULL DEFAULT true CHECK (sintetico),
  fixado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, caso_chave)
);

CREATE TABLE IF NOT EXISTS odonto_metricas_marcos (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  caso_chave text NOT NULL,
  fluxo text NOT NULL CHECK (fluxo IN ('paxmed','habitual')),
  etapa text NOT NULL REFERENCES odonto_metricas_etapas_catalogo(etapa),
  tipo text NOT NULL CHECK (tipo IN ('inicio','fim')),
  em timestamptz NOT NULL,
  origem text NOT NULL CHECK (origem IN ('cronometro','informado')),
  profissional_id integer,
  chave text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, chave),
  UNIQUE (empresa_id, caso_chave, fluxo, etapa, tipo),
  FOREIGN KEY (empresa_id, caso_chave) REFERENCES odonto_metricas_coortes (empresa_id, caso_chave)
);

CREATE OR REPLACE FUNCTION odonto_metricas_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser alterado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' AND OLD.empresa_id < 990000 THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser apagado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_metricas_coortes_so_acrescenta ON odonto_metricas_coortes;
CREATE TRIGGER odonto_metricas_coortes_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_metricas_coortes FOR EACH ROW EXECUTE FUNCTION odonto_metricas_so_acrescenta();
DROP TRIGGER IF EXISTS odonto_metricas_marcos_so_acrescenta ON odonto_metricas_marcos;
CREATE TRIGGER odonto_metricas_marcos_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_metricas_marcos FOR EACH ROW EXECUTE FUNCTION odonto_metricas_so_acrescenta();

-- A ordem temporal é garantida no BANCO (não só na rota): marco nunca é anterior à elegibilidade fixada, e o fim nunca é anterior ao início da mesma etapa.
CREATE OR REPLACE FUNCTION odonto_metricas_marco_ordem() RETURNS trigger AS $fn$
DECLARE fix timestamptz; ini timestamptz;
BEGIN
  SELECT fixado_em INTO fix FROM odonto_metricas_coortes WHERE empresa_id = NEW.empresa_id AND caso_chave = NEW.caso_chave;
  IF fix IS NULL OR NEW.em < fix THEN RAISE EXCEPTION 'marco anterior a elegibilidade fixada do caso'; END IF;
  IF NEW.tipo = 'fim' THEN
    SELECT em INTO ini FROM odonto_metricas_marcos WHERE empresa_id = NEW.empresa_id AND caso_chave = NEW.caso_chave AND fluxo = NEW.fluxo AND etapa = NEW.etapa AND tipo = 'inicio';
    IF ini IS NULL OR NEW.em < ini THEN RAISE EXCEPTION 'fim anterior ao inicio da etapa'; END IF;
  END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_metricas_marcos_ordem ON odonto_metricas_marcos;
CREATE TRIGGER odonto_metricas_marcos_ordem BEFORE INSERT ON odonto_metricas_marcos FOR EACH ROW EXECUTE FUNCTION odonto_metricas_marco_ordem();
