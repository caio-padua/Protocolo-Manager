-- Rollback explícito da migração 20261209_paxcare_credits_completo.sql
-- NÃO executar automaticamente. Usar somente mediante decisão expressa do CEO em homologação.
-- Preserva tabelas pré-existentes (paxcare_planos, paxcare_assinaturas, paxcare_consumo, paxcare_contas).

DROP TABLE IF EXISTS cam_voice_consentimentos;
DROP TABLE IF EXISTS cam_voice_licencas;
DROP TABLE IF EXISTS cam_voice_vozes;
DROP TABLE IF EXISTS paxcare_credits_tarifas;
DROP TABLE IF EXISTS paxcare_credits_recargas;
DROP TABLE IF EXISTS paxcare_credits_movimentos;
DROP TABLE IF EXISTS paxcare_credits_reservas;
DROP TABLE IF EXISTS paxcare_credits_carteiras;
DROP FUNCTION IF EXISTS paxcare_credits_impedir_alteracao_movimento();

DROP INDEX IF EXISTS ux_paxcare_consumo_estorno_chave;
DROP INDEX IF EXISTS idx_paxcare_assinaturas_conta_status;
DROP INDEX IF EXISTS ux_paxcare_planos_codigo_versao;

ALTER TABLE paxcare_consumo
  DROP COLUMN IF EXISTS estorno_motivo,
  DROP COLUMN IF EXISTS estorno_chave,
  DROP COLUMN IF EXISTS estornado_em;

ALTER TABLE paxcare_assinaturas
  DROP COLUMN IF EXISTS plano_anterior_id,
  DROP COLUMN IF EXISTS vigenci_inicio,
  DROP COLUMN IF EXISTS conta_id;

ALTER TABLE paxcare_planos
  DROP COLUMN IF EXISTS credor_entidade_id,
  DROP COLUMN IF EXISTS ordem,
  DROP COLUMN IF EXISTS versao,
  DROP COLUMN IF EXISTS codigo;
