-- 09/12/2026: leitura agregada da agenda para o PAXMKT (onda 7). Funcao SECURITY DEFINER: devolve SOMENTE contagens por situacao,
-- sempre da empresa da sessao (paxmkt_empresa_atual()), sem sessoes arquivadas. O papel paxmkt_app nao ganha acesso a tabela sessions.
CREATE OR REPLACE FUNCTION paxmkt_agenda_contagem(p_de text, p_ate text)
RETURNS TABLE(status text, n integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.status, COUNT(*)::int FROM sessions s
   WHERE s.empresa_id = paxmkt_empresa_atual() AND s.agenda_archived = false AND s.scheduled_date >= p_de AND s.scheduled_date <= p_ate
   GROUP BY s.status ORDER BY s.status
$$;
REVOKE ALL ON FUNCTION paxmkt_agenda_contagem(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION paxmkt_agenda_contagem(text, text) TO paxmkt_app;
