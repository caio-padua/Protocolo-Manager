-- PAX DentalWorks: atalhos do cockpit ampliados de 2 para 7 posições (ordem do Dr. Caio, 20/12/2026:
-- "substituir esses e outros que um protético nunca usaria"). Só DEV. Idempotente. Nada é apagado.
-- Reversão: UPDATE protetico_atalhos SET ativo = false WHERE slot > 2; (desativar devolve cada botão original).

DO $$
DECLARE c record;
BEGIN
  -- Troca a faixa de posições (antes 1 e 2). Remove só a restrição antiga que fala da coluna slot.
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'protetico_atalhos'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%slot%'
             AND conname <> 'protetico_atalhos_slot_faixa'
  LOOP
    EXECUTE format('ALTER TABLE protetico_atalhos DROP CONSTRAINT %I', c.conname);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'protetico_atalhos'::regclass AND conname = 'protetico_atalhos_slot_faixa') THEN
    ALTER TABLE protetico_atalhos ADD CONSTRAINT protetico_atalhos_slot_faixa CHECK (slot BETWEEN 1 AND 7);
  END IF;
END $$;

DO $$
DECLARE lab integer;
BEGIN
  SELECT id INTO lab FROM empresas WHERE slug = 'instituto-anderson';
  IF lab IS NULL THEN RETURN; END IF;
  -- Proposta (configurável): cada botão clínico que o protético não usa vira um atalho do DentalWorks.
  INSERT INTO protetico_atalhos (empresa_id, slot, substitui, atalho, rotulo) VALUES
    (lab, 3, 'antropometria', 'ordens',      'Ordens de serviço'),
    (lab, 4, 'dinamometria',  'forno',       'Forno'),
    (lab, 5, 'ultrassom',     'estoque',     'Estoque e compras'),
    (lab, 6, 'outras',        'clinicas',    'Clínicas'),
    (lab, 7, 'pulso_diario',  'visao_geral', 'Visão geral')
    ON CONFLICT DO NOTHING;
END $$;
