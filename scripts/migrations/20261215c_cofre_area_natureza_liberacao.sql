-- Área, natureza e liberação por clínica do cofre de exames (aditivo; nada é apagado).
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia';
ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
ALTER TABLE paciente_exames_cofre ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'medicina';
ALTER TABLE paciente_exames_cofre ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';

UPDATE odonto_exames SET natureza = CASE WHEN COALESCE(subtipo, categoria) = 'request' THEN 'documento' WHEN COALESCE(subtipo, categoria) = 'report' THEN 'laudo' ELSE 'exame' END;
UPDATE paciente_exames_cofre SET natureza = CASE WHEN tipo = 'laudo' THEN 'laudo' WHEN tipo IN ('receita','atestado','comprovante_pagamento') THEN 'documento' ELSE 'exame' END;

CREATE TABLE IF NOT EXISTS cofre_liberacao (
  id serial PRIMARY KEY,
  client_id integer NOT NULL REFERENCES clients(id),
  empresa_id integer NOT NULL REFERENCES empresas(id),
  area text NOT NULL,
  natureza text NOT NULL CHECK (natureza IN ('exame','laudo','documento')),
  liberado boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, empresa_id, area, natureza)
);
CREATE TABLE IF NOT EXISTS cofre_liberacao_historico (
  id serial PRIMARY KEY,
  client_id integer NOT NULL,
  empresa_id integer NOT NULL,
  area text NOT NULL,
  natureza text NOT NULL,
  liberado boolean NOT NULL,
  por text NOT NULL,
  quando timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cofre_liberacao_empresa_idx ON cofre_liberacao (empresa_id, client_id);

-- Preservar: o que a clínica de origem já via continua visível a ela (o cliente pode revogar depois).
INSERT INTO cofre_liberacao (client_id, empresa_id, area, natureza, liberado)
SELECT DISTINCT o.client_id, o.empresa_id, o.area, o.natureza, true FROM odonto_exames o WHERE o.origem = 'paciente'
ON CONFLICT DO NOTHING;
INSERT INTO cofre_liberacao (client_id, empresa_id, area, natureza, liberado)
SELECT DISTINCT p.client_id, c.empresa_id, p.area, p.natureza, true FROM paciente_exames_cofre p JOIN clients c ON c.id = p.client_id WHERE c.empresa_id IS NOT NULL
ON CONFLICT DO NOTHING;
