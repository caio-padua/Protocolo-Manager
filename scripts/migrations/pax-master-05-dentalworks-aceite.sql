-- PAX-MASTER-05, frente D: trava de ACEITE DA PEÇA no DentalWorks. Aditiva e repetível. Só DEV nesta onda (produção exige ordem escrita).
-- Regra: etapa marcada com exige_aceite só deixa o caso avançar se o ÚLTIMO registro de aceite do caso for "aceita" e a validação mecânica gravada for ok.
-- Aceites e recusas só se acrescentam (nunca se editam nem se apagam): recusar depois de aceitar revoga o aceite.
-- Reversão (sem apagar dado): ALTER TABLE protetico_caso_aceites RENAME TO protetico_caso_aceites_desativada;  e  UPDATE protetico_etapas SET exige_aceite = false;
-- A flag nasce junto com a coluna: repetir a migração NUNCA reativa uma etapa que alguém desligou depois (revisão independente).
DO $do$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'protetico_etapas' AND column_name = 'exige_aceite') THEN
    ALTER TABLE protetico_etapas ADD COLUMN exige_aceite boolean NOT NULL DEFAULT false;
    -- Etapa de aprovação do laboratório de protótipo (rótulo criado pela migração 20261220b); nada acontece em quem não a tem.
    UPDATE protetico_etapas SET exige_aceite = true WHERE rotulo = 'Ajuste e aprovação';
  END IF;
END $do$;

CREATE TABLE IF NOT EXISTS protetico_caso_aceites (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL REFERENCES empresas(id),
  caso_id integer NOT NULL REFERENCES protetico_casos(id),
  decisao text NOT NULL CHECK (decisao IN ('aceita','recusada')),
  profissional_id integer,
  nota text,
  linha_chave text,
  linha_impressao text,
  linha_payload jsonb,
  validacao jsonb,
  nao_medido jsonb NOT NULL DEFAULT '[]'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT protetico_aceite_aceita_traz_linha CHECK (decisao <> 'aceita' OR (linha_impressao IS NOT NULL AND linha_payload IS NOT NULL AND validacao IS NOT NULL)),
  CONSTRAINT protetico_aceite_recusa_traz_nota CHECK (decisao <> 'recusada' OR (nota IS NOT NULL AND length(btrim(nota)) > 0))
);
CREATE INDEX IF NOT EXISTS protetico_caso_aceites_idx ON protetico_caso_aceites (empresa_id, caso_id, id DESC);

CREATE OR REPLACE FUNCTION protetico_aceites_so_acrescenta() RETURNS trigger AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser alterado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' AND OLD.empresa_id < 990000 THEN RAISE EXCEPTION '% so se acrescenta: o registro nao pode ser apagado', TG_TABLE_NAME; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS protetico_caso_aceites_so_acrescenta ON protetico_caso_aceites;
CREATE TRIGGER protetico_caso_aceites_so_acrescenta BEFORE UPDATE OR DELETE ON protetico_caso_aceites FOR EACH ROW EXECUTE FUNCTION protetico_aceites_so_acrescenta();
