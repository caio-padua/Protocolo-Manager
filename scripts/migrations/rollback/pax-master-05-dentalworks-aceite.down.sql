-- Reversão da trava de aceite do DentalWorks, SEM apagar dado (Regra de Ouro). Os registros de aceite ficam guardados com outro nome.
UPDATE protetico_etapas SET exige_aceite = false;
ALTER TABLE IF EXISTS protetico_caso_aceites RENAME TO protetico_caso_aceites_desativada;
