-- Reversão sem apagar dado: tudo fica guardado com outro nome.
ALTER TABLE IF EXISTS odonto_metricas_marcos RENAME TO odonto_metricas_marcos_desativada;
ALTER TABLE IF EXISTS odonto_metricas_coortes RENAME TO odonto_metricas_coortes_desativada;
ALTER TABLE IF EXISTS odonto_metricas_etapas_catalogo RENAME TO odonto_metricas_etapas_catalogo_desativada;
ALTER TABLE IF EXISTS odonto_metricas_parametros RENAME TO odonto_metricas_parametros_desativada;
