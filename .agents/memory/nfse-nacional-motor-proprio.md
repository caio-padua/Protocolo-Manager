---
name: NFS-e Nacional motor próprio
description: Motor próprio do Padrão Nacional (Sefin) paralelo ao da prefeitura de SP; descobertas do leiaute
---
Prestador no CNC (ex.: Instituto Padumann) deve emitir pelo ambiente nacional desde 04/12/2026; SP recusa (1207/1647).
**Why:** a prefeitura devolve 1647 para quem consta no CNC.
**How to apply:** usar lib/nfse-nacional.ts. Não informar IM se o CNC não tem complementos (E0120). Produção restrita exige finNFSe e indDest; produção real recusa esses campos. XML precisa de declaração UTF-8. DANFSe (adn) pode dar 503; link público de consulta serve como pdf_url. Nota real é ligada a notas_fiscais com asaas_invoice_id "nacional:<chave>".
