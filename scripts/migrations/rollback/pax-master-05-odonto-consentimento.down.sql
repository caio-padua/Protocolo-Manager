-- Reversão sem apagar dado: tudo fica guardado com outro nome.
ALTER TABLE IF EXISTS odonto_consent_derivados_exclusoes RENAME TO odonto_consent_derivados_exclusoes_desativada;
ALTER TABLE IF EXISTS odonto_consent_derivados RENAME TO odonto_consent_derivados_desativada;
ALTER TABLE IF EXISTS odonto_consent_aceites RENAME TO odonto_consent_aceites_desativada;
ALTER TABLE IF EXISTS odonto_consent_textos RENAME TO odonto_consent_textos_desativada;
ALTER TABLE IF EXISTS odonto_consent_catalogo RENAME TO odonto_consent_catalogo_desativada;
ALTER TABLE IF EXISTS odonto_anamnese_registros RENAME TO odonto_anamnese_registros_desativada;
ALTER TABLE IF EXISTS odonto_anamnese_perguntas RENAME TO odonto_anamnese_perguntas_desativada;
