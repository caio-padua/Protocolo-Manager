-- PAX DentalWorks, etapa 4, passo 1: tela populada com o caso navegável do paciente fictício "Anderson M.".
-- Só DEV. Idempotente (rodar duas vezes não duplica nada). Nada existente é alterado ou apagado:
--   1) coluna nova protetico_casos.quantidade (padrão 1; o valor total continua em valor_centavos);
--   2) casos novos de clínicas parceiras fictícias (apenas texto em clinica_origem_nome; nenhuma empresa nova);
--   3) histórico retroativo ACRESCENTADO aos 7 casos antigos (linhas anteriores à linha de partida que já existe);
--   4) pastilhas de dissilicato A1 e A2 no estoque (não existiam).
-- Reversão: scripts/migrations/rollback/20261220f_dentalworks_jornada_anderson.down.sql (não executar sem ordem escrita).
-- Todos os nomes de pacientes e clínicas abaixo são fictícios (simulado = true).

ALTER TABLE protetico_casos ADD COLUMN IF NOT EXISTS quantidade integer NOT NULL DEFAULT 1;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'protetico_casos'::regclass AND conname = 'protetico_casos_quantidade_check') THEN
    ALTER TABLE protetico_casos ADD CONSTRAINT protetico_casos_quantidade_check CHECK (quantidade BETWEEN 1 AND 99);
  END IF;
END $$;

DO $$
DECLARE
  lab constant integer := 143;
  r record;
  novo integer;
  i integer;
  partida timestamptz;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM empresas WHERE id = lab) OR (SELECT count(*) FROM protetico_etapas WHERE empresa_id = lab AND ativa) < 7 THEN
    RAISE NOTICE 'Laboratório de homologação (empresa %) ou etapas ausentes: nada a fazer.', lab;
    RETURN;
  END IF;

  -- 2) Casos novos. Valor total = quantidade x valor unitário (65000 x 4 = 260000 etc.).
  FOR r IN
    SELECT * FROM (VALUES
      ('Clínica Odontológica Aurora', 'Anderson M.',  '12, 11, 21, 22',  4, 'Lente de contato dental', 'Dissilicato de lítio', 'BL1', 2, '2026-12-28'::date, 260000, 0.35, '2026-12-18 14:10'::timestamp, '2026-12-20 07:40'::timestamp),
      ('Odonto Vila Verde',           'Camila T.',    '26',              1, 'Coroa',                   'Zircônia',             'A2',  0, '2026-12-31'::date,  55000, 0.80, '2026-12-20 09:15'::timestamp, '2026-12-20 09:15'::timestamp),
      ('Odonto Vila Verde',           'Henrique B.',  '16, 17',          2, 'Coroa',                   'Zircônia',             'A3',  5, '2026-12-23'::date,  96000, 0.90, '2026-12-14 10:30'::timestamp, '2026-12-19 15:00'::timestamp),
      ('Clínica Bosque Dental',       'Larissa P.',   'Arcada inferior', 1, 'Dentadura',               'Resina acrílica',      'A2',  1, '2027-01-05'::date, 135000, NULL, '2026-12-19 11:00'::timestamp, '2026-12-19 17:30'::timestamp),
      ('Clínica Bosque Dental',       'Murilo F.',    '13, 14, 23',      3, 'Lente de contato dental', 'Dissilicato de lítio', 'BL2', 3, '2026-12-18'::date, 180000, 0.32, '2026-12-11 08:45'::timestamp, '2026-12-17 13:20'::timestamp),
      ('Odontologia Mares',           'Sofia G.',     '36',              1, 'Coroa',                   'Dissilicato de lítio', 'A1',  6, '2026-12-19'::date,  46000, 1.10, '2026-12-09 16:10'::timestamp, '2026-12-18 17:45'::timestamp)
    ) AS v(clinica, paciente, dente, qtd, servico, material, cor, etapa, prazo, valor, espessura, chegada, ultimo)
  LOOP
    IF NOT EXISTS (SELECT 1 FROM protetico_casos WHERE empresa_id = lab AND cliente_ref = r.paciente AND dente = r.dente) THEN
      INSERT INTO protetico_casos (empresa_id, clinica_origem_nome, cliente_ref, dente, servico, material, cor, etapa_ordem, prazo, espessura_min_mm, valor_centavos, quantidade, simulado, criado_em, atualizado_em)
      VALUES (lab, r.clinica, r.paciente, r.dente, r.servico, r.material, r.cor, r.etapa, r.prazo, r.espessura, r.valor, r.qtd, true,
              r.chegada AT TIME ZONE 'America/Sao_Paulo', r.ultimo AT TIME ZONE 'America/Sao_Paulo')
      RETURNING id INTO novo;
      -- Histórico completo: chegada na etapa 0 e um avanço por etapa, com horários distribuídos entre a chegada e o último movimento.
      FOR i IN 0..r.etapa LOOP
        INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo, criado_em)
        VALUES (lab, novo,
          CASE WHEN i = 0 THEN NULL ELSE (SELECT id FROM protetico_etapas WHERE empresa_id = lab AND ordem = i - 1) END,
          (SELECT id FROM protetico_etapas WHERE empresa_id = lab AND ordem = i),
          CASE WHEN i = 0 THEN 'Chegada do caso' ELSE 'Avanço de etapa' END,
          (r.chegada + (r.ultimo - r.chegada) * (CASE WHEN r.etapa = 0 THEN 0 ELSE i::numeric / r.etapa END)) AT TIME ZONE 'America/Sao_Paulo');
      END LOOP;
    END IF;
  END LOOP;

  -- 3) Histórico retroativo dos 7 casos antigos: só ACRESCENTA as linhas de chegada até a etapa anterior à atual.
  -- A linha "Registro de partida do histórico" (já existente) continua sendo o último movimento de cada caso.
  FOR r IN
    SELECT c.id AS caso_id, c.etapa_ordem AS k, a.chegada
    FROM protetico_casos c
    JOIN (VALUES (1, '2026-12-15 09:00'::timestamp), (2, '2026-12-15 09:20'), (3, '2026-12-12 10:20'), (4, '2026-12-19 16:00'),
                 (5, '2026-12-10 11:00'), (7, '2026-12-11 14:00')) AS a(caso_id, chegada) ON a.caso_id = c.id
    WHERE c.empresa_id = lab AND c.etapa_ordem > 0
      AND NOT EXISTS (SELECT 1 FROM protetico_caso_historico h WHERE h.caso_id = c.id AND h.motivo = 'Chegada do caso')
  LOOP
    SELECT min(criado_em) INTO partida FROM protetico_caso_historico WHERE caso_id = r.caso_id AND motivo = 'Registro de partida do histórico';
    CONTINUE WHEN partida IS NULL;
    FOR i IN 0..r.k - 1 LOOP
      INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo, criado_em)
      VALUES (lab, r.caso_id,
        CASE WHEN i = 0 THEN NULL ELSE (SELECT id FROM protetico_etapas WHERE empresa_id = lab AND ordem = i - 1) END,
        (SELECT id FROM protetico_etapas WHERE empresa_id = lab AND ordem = i),
        CASE WHEN i = 0 THEN 'Chegada do caso' ELSE 'Avanço de etapa' END,
        (r.chegada AT TIME ZONE 'America/Sao_Paulo') + (partida - (r.chegada AT TIME ZONE 'America/Sao_Paulo')) * (i::numeric / r.k));
    END LOOP;
  END LOOP;

  -- 4) Estoque: pastilhas de dissilicato A1 (abaixo do mínimo) e A2 (acima), que os casos de coroa em dissilicato A1/A2 consomem.
  INSERT INTO protetico_estoque (empresa_id, item, cor, unidade, quantidade, minimo, maximo, custo_centavos, ativo)
  SELECT lab, 'Pastilha dissilicato de lítio', v.cor, 'un', v.qtd, v.minimo, v.maximo, 18000, true
  FROM (VALUES ('A1', 3.00, 6.00, 12.00), ('A2', 9.00, 6.00, 12.00)) AS v(cor, qtd, minimo, maximo)
  WHERE NOT EXISTS (SELECT 1 FROM protetico_estoque e WHERE e.empresa_id = lab AND e.item = 'Pastilha dissilicato de lítio' AND e.cor = v.cor);
END $$;
