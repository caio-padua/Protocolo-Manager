-- PAX ODONTO (25/12/2026): proposta de vista fotográfica feita pela IA 1 sobre fotos JÁ gravadas (sem reimportar). Aditiva e repetível; nada é apagado nem alterado em odonto_exames.
-- A proposta guarda evidência, confiança e recibo. Confiança alta e sem ambiguidade aplica a vista (mesma linha da foto, auditável); o restante fica para revisão humana. Nunca marca dente (FDI).
CREATE TABLE IF NOT EXISTS odonto_fotos_propostas_vista (
  id serial PRIMARY KEY,
  empresa_id integer NOT NULL,
  client_id integer NOT NULL,
  exame_id integer NOT NULL,
  foto_sha256 text NOT NULL,
  vista_proposta text NOT NULL,
  confianca integer NOT NULL CHECK (confianca BETWEEN 0 AND 100),
  evidencia text NOT NULL,
  ambigua boolean NOT NULL DEFAULT false,
  alternativa text,
  estado text NOT NULL CHECK (estado IN ('aplicada_automatica', 'revisao_humana', 'confirmada_humana', 'rejeitada_humana')),
  recibo jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_odonto_fotos_propostas_exame ON odonto_fotos_propostas_vista (empresa_id, exame_id, criado_em DESC);
