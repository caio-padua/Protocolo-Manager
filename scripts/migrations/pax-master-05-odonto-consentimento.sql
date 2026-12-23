-- PAX-MASTER-05, frente B: anamnese odontológica SEPARADA da médica, autorização por finalidade e categoria, derivados rastreados.
-- Aditiva e repetível. Só DESENVOLVIMENTO nesta onda (produção exige ordem escrita). Textos de autorização são PROVISÓRIOS: validar com jurista (LGPD) antes de qualquer uso real.
-- Regras no banco: aceites e derivados só se acrescentam; revogação é uma linha nova que aponta para o aceite revogado (nada é apagado); cada aceite aponta para o texto versionado que a pessoa leu.
-- Reversão (sem apagar dado): renomear as tabelas odonto_anamnese_*, odonto_consent_* para *_desativada.

CREATE TABLE IF NOT EXISTS odonto_anamnese_perguntas (
  chave text PRIMARY KEY,
  rotulo text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('sim_nao','texto')),
  ordem integer NOT NULL,
  ativa boolean NOT NULL DEFAULT true
);
INSERT INTO odonto_anamnese_perguntas (chave, rotulo, tipo, ordem) VALUES
  ('queixa_principal','Queixa principal (nas palavras do cliente)','texto',1),
  ('dor_atual','Sente dor nos dentes ou na gengiva agora?','sim_nao',2),
  ('sangramento_gengival','A gengiva sangra ao escovar ou passar fio?','sim_nao',3),
  ('sensibilidade','Tem sensibilidade ao frio, ao calor ou ao doce?','sim_nao',4),
  ('ranger_apertar_dentes','Range ou aperta os dentes?','sim_nao',5),
  ('fuma','Fuma?','sim_nao',6),
  ('alergia_anestesico_ou_latex','Tem alergia a anestésico local ou a látex?','sim_nao',7),
  ('usa_anticoagulante','Usa medicamento anticoagulante?','sim_nao',8),
  ('gestante_ou_amamentando','Está gestante ou amamentando?','sim_nao',9),
  ('ultimo_atendimento_odontologico','Quando foi o último atendimento odontológico?','texto',10),
  ('observacoes','Observações do dentista','texto',11)
ON CONFLICT (chave) DO NOTHING;

CREATE TABLE IF NOT EXISTS odonto_anamnese_registros (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  cliente_id integer NOT NULL,
  versao integer NOT NULL,
  respostas jsonb NOT NULL,
  impressao text NOT NULL,
  profissional_id integer,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, cliente_id, versao)
);

CREATE TABLE IF NOT EXISTS odonto_consent_catalogo (
  finalidade text NOT NULL,
  categoria text NOT NULL,
  rotulo_finalidade text NOT NULL,
  rotulo_categoria text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  PRIMARY KEY (finalidade, categoria)
);
INSERT INTO odonto_consent_catalogo (finalidade, categoria, rotulo_finalidade, rotulo_categoria)
SELECT f.fin, c.cat, f.rot, c.rotc FROM (VALUES
  ('captura_guiada','Captura guiada de imagens para o prontuário odontológico'),
  ('treino_ia_clinica','Treinar os modelos de IA desta clínica'),
  ('treino_ia_global','Treinar o modelo global de IA com dados sem identificação'),
  ('estatistica_agregada','Compor estatísticas agregadas (grupo mínimo)')) AS f(fin, rot)
CROSS JOIN (VALUES ('rosto','Fotos do rosto e do sorriso'),('perfil','Fotos de perfil e giro'),('intraoral','Fotos intraorais'),
  ('oclusal','Fotos oclusais'),('escaneamento_3d','Escaneamento 3D (STL)'),('anamnese_odontologica','Anamnese odontológica')) AS c(cat, rotc)
WHERE (f.fin = 'captura_guiada' AND c.cat IN ('rosto','perfil','intraoral','oclusal'))
   OR (f.fin IN ('treino_ia_clinica','treino_ia_global'))
   OR (f.fin = 'estatistica_agregada' AND c.cat IN ('escaneamento_3d','anamnese_odontologica'))
ON CONFLICT (finalidade, categoria) DO NOTHING;

CREATE TABLE IF NOT EXISTS odonto_consent_textos (
  id serial PRIMARY KEY,
  finalidade text NOT NULL,
  categoria text NOT NULL,
  versao integer NOT NULL,
  texto text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (finalidade, categoria, versao),
  FOREIGN KEY (finalidade, categoria) REFERENCES odonto_consent_catalogo (finalidade, categoria)
);
INSERT INTO odonto_consent_textos (finalidade, categoria, versao, texto)
SELECT finalidade, categoria, 1,
  'TEXTO PROVISÓRIO (validar com jurista antes de uso real). Esta autorização é OPCIONAL e específica: ' || lower(rotulo_finalidade) || ', somente para ' || lower(rotulo_categoria) ||
  '. Recusar não muda em nada o seu atendimento. Você pode revogar a qualquer momento: depois da revogação nenhum novo uso será feito, e o que já foi gerado a partir desta autorização fica registrado e identificado para exclusão.'
FROM odonto_consent_catalogo
ON CONFLICT (finalidade, categoria, versao) DO NOTHING;

CREATE TABLE IF NOT EXISTS odonto_consent_aceites (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  cliente_id integer NOT NULL,
  finalidade text NOT NULL,
  categoria text NOT NULL,
  decisao text NOT NULL CHECK (decisao IN ('autorizou','recusou','revogou')),
  texto_id integer REFERENCES odonto_consent_textos(id),
  revoga_id integer REFERENCES odonto_consent_aceites(id),
  profissional_id integer,
  chave text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, chave),
  FOREIGN KEY (finalidade, categoria) REFERENCES odonto_consent_catalogo (finalidade, categoria),
  CONSTRAINT odonto_consent_aceite_traz_texto CHECK (decisao = 'revogou' OR texto_id IS NOT NULL),
  CONSTRAINT odonto_consent_revogacao_aponta CHECK ((decisao = 'revogou') = (revoga_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS odonto_consent_uma_revogacao ON odonto_consent_aceites (revoga_id) WHERE decisao = 'revogou';
CREATE INDEX IF NOT EXISTS odonto_consent_escopo_idx ON odonto_consent_aceites (empresa_id, cliente_id, finalidade, categoria, id DESC);

CREATE TABLE IF NOT EXISTS odonto_consent_derivados (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  aceite_id integer NOT NULL REFERENCES odonto_consent_aceites(id),
  cliente_id integer NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('conjunto_treino','modelo','exportacao_agregada','imagem_derivada')),
  referencia text NOT NULL,
  chave text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, chave)
);
CREATE TABLE IF NOT EXISTS odonto_consent_derivados_exclusoes (
  derivado_id integer PRIMARY KEY REFERENCES odonto_consent_derivados(id),
  empresa_id integer NOT NULL,
  profissional_id integer,
  nota text NOT NULL CHECK (length(btrim(nota)) > 0),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION odonto_consent_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser alterado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' AND OLD.empresa_id < 990000 THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser apagado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_consent_aceites_so_acrescenta ON odonto_consent_aceites;
CREATE TRIGGER odonto_consent_aceites_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_consent_aceites FOR EACH ROW EXECUTE FUNCTION odonto_consent_so_acrescenta();
DROP TRIGGER IF EXISTS odonto_consent_derivados_so_acrescenta ON odonto_consent_derivados;
CREATE TRIGGER odonto_consent_derivados_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_consent_derivados FOR EACH ROW EXECUTE FUNCTION odonto_consent_so_acrescenta();
DROP TRIGGER IF EXISTS odonto_anamnese_registros_so_acrescenta ON odonto_anamnese_registros;
CREATE TRIGGER odonto_anamnese_registros_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_anamnese_registros FOR EACH ROW EXECUTE FUNCTION odonto_consent_so_acrescenta();
DROP TRIGGER IF EXISTS odonto_consent_exclusoes_so_acrescenta ON odonto_consent_derivados_exclusoes;
CREATE TRIGGER odonto_consent_exclusoes_so_acrescenta BEFORE UPDATE OR DELETE ON odonto_consent_derivados_exclusoes FOR EACH ROW EXECUTE FUNCTION odonto_consent_so_acrescenta();

-- Coerência sob concorrência (achado da revisão independente): toda transição de um escopo (cliente x finalidade x categoria) é SERIALIZADA por trava de aviso do Postgres (advisory lock)
-- e conferida no banco. Assim, derivado nunca nasce de autorização já revogada, e "recusou" nunca cobre uma autorização ainda ativa, mesmo com duas requisições simultâneas.
CREATE OR REPLACE FUNCTION odonto_consent_aceite_guarda() RETURNS trigger AS $fn$
DECLARE ult text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(format('odonto_consent:%s:%s:%s:%s', NEW.empresa_id, NEW.cliente_id, NEW.finalidade, NEW.categoria), 0));
  IF NEW.decisao = 'recusou' THEN
    SELECT a.decisao INTO ult FROM odonto_consent_aceites a
      WHERE a.empresa_id = NEW.empresa_id AND a.cliente_id = NEW.cliente_id AND a.finalidade = NEW.finalidade AND a.categoria = NEW.categoria ORDER BY a.id DESC LIMIT 1;
    IF ult = 'autorizou' THEN RAISE EXCEPTION 'consent_corrida: ja existe autorizacao ativa neste escopo; use a revogacao'; END IF;
  END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_consent_aceites_guarda ON odonto_consent_aceites;
CREATE TRIGGER odonto_consent_aceites_guarda BEFORE INSERT ON odonto_consent_aceites FOR EACH ROW EXECUTE FUNCTION odonto_consent_aceite_guarda();

CREATE OR REPLACE FUNCTION odonto_consent_derivado_guarda() RETURNS trigger AS $fn$
DECLARE a record;
BEGIN
  SELECT id, empresa_id, cliente_id, finalidade, categoria, decisao INTO a FROM odonto_consent_aceites WHERE id = NEW.aceite_id;
  IF a.id IS NULL OR a.decisao <> 'autorizou' OR a.empresa_id <> NEW.empresa_id OR a.cliente_id <> NEW.cliente_id THEN
    RAISE EXCEPTION 'consent_corrida: o derivado precisa apontar para uma autorizacao da mesma clinica e do mesmo cliente';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(format('odonto_consent:%s:%s:%s:%s', a.empresa_id, a.cliente_id, a.finalidade, a.categoria), 0));
  IF EXISTS (SELECT 1 FROM odonto_consent_aceites v WHERE v.revoga_id = NEW.aceite_id) THEN RAISE EXCEPTION 'consent_corrida: a autorizacao ja foi revogada'; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS odonto_consent_derivados_guarda ON odonto_consent_derivados;
CREATE TRIGGER odonto_consent_derivados_guarda BEFORE INSERT ON odonto_consent_derivados FOR EACH ROW EXECUTE FUNCTION odonto_consent_derivado_guarda();
