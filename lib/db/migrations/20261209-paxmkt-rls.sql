-- 09/12/2026: PAXMKT ciclo RLS. Idempotente. Protege as 5 tabelas paxmkt_* NO BANCO.
-- Motivo: a conexao da API e superusuaria (ignora RLS). Por isso a API troca para o papel paxmkt_app (sem privilegio)
-- DENTRO de cada transacao (SET LOCAL ROLE) e informa a empresa em app.paxmkt_empresa. Sem empresa informada = zero linhas.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'paxmkt_app') THEN
    CREATE ROLE paxmkt_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END $$;
-- quem conecta precisa poder assumir o papel (SET ROLE)
DO $$ BEGIN EXECUTE format('GRANT paxmkt_app TO %I', current_user); END $$;

CREATE OR REPLACE FUNCTION paxmkt_empresa_atual() RETURNS integer LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.paxmkt_empresa', true), '')::integer $$;

REVOKE ALL ON paxmkt_categorias, paxmkt_licencas, paxmkt_perfil_empresa, paxmkt_acessos, paxmkt_eventos FROM paxmkt_app;
GRANT USAGE ON SCHEMA public TO paxmkt_app;
GRANT EXECUTE ON FUNCTION paxmkt_empresa_atual() TO paxmkt_app;
GRANT SELECT ON paxmkt_categorias TO paxmkt_app;
GRANT SELECT, INSERT, UPDATE ON paxmkt_licencas, paxmkt_perfil_empresa, paxmkt_acessos TO paxmkt_app;
GRANT SELECT, INSERT ON paxmkt_eventos TO paxmkt_app;            -- trilha: so acrescenta
GRANT USAGE, SELECT ON SEQUENCE paxmkt_acessos_id_seq, paxmkt_eventos_id_seq TO paxmkt_app;
-- leitura minima (colunas) das tabelas de identidade, so para validar vinculo; nenhuma coluna clinica ou pessoal
GRANT SELECT (id, ativa) ON empresas TO paxmkt_app;
GRANT SELECT (id, empresa_id, active) ON professionals TO paxmkt_app;
GRANT SELECT (professional_id, empresa_id) ON professional_empresas TO paxmkt_app;
GRANT SELECT (id, empresa_id) ON clients TO paxmkt_app;

ALTER TABLE paxmkt_categorias ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_licencas ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_perfil_empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_acessos ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_licencas FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_perfil_empresa FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_acessos FORCE ROW LEVEL SECURITY;
ALTER TABLE paxmkt_eventos FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS paxmkt_categorias_ler ON paxmkt_categorias;
CREATE POLICY paxmkt_categorias_ler ON paxmkt_categorias FOR SELECT TO paxmkt_app USING (true);
DROP POLICY IF EXISTS paxmkt_licencas_tenant ON paxmkt_licencas;
CREATE POLICY paxmkt_licencas_tenant ON paxmkt_licencas FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_perfil_tenant ON paxmkt_perfil_empresa;
CREATE POLICY paxmkt_perfil_tenant ON paxmkt_perfil_empresa FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_acessos_tenant ON paxmkt_acessos;
CREATE POLICY paxmkt_acessos_tenant ON paxmkt_acessos FOR ALL TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual()) WITH CHECK (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_eventos_ler ON paxmkt_eventos;
CREATE POLICY paxmkt_eventos_ler ON paxmkt_eventos FOR SELECT TO paxmkt_app USING (empresa_id = paxmkt_empresa_atual());
DROP POLICY IF EXISTS paxmkt_eventos_inserir ON paxmkt_eventos;
CREATE POLICY paxmkt_eventos_inserir ON paxmkt_eventos FOR INSERT TO paxmkt_app WITH CHECK (empresa_id = paxmkt_empresa_atual());
