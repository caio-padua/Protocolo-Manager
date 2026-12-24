# PM-MED-01 / 01B — Ambiente de homologação e limitações (documento separado da tela)

## Ambiente
- Só desenvolvimento privado. A rota de tela `/pax-member-homologacao` só é registrada com `import.meta.env.DEV`.
- Rotas `/api/pax-member/homologacao/*` FALHAM FECHADO: respondem 404 sem as duas condições juntas: `NODE_ENV` igual a `development` ou `test` E variável `PM_HOMOLOGACAO_ATIVA=1`. Em produção, 404 mesmo com a variável.
- A variável `PM_HOMOLOGACAO_ATIVA=1` foi definida SÓ no ambiente `development` deste projeto. Para fechar: remover a variável e reiniciar a API.
- Token emitido apenas para os 3 clientes do registro `pm_homologacao` (Marina, Rafael, Elisa). Nunca para cadastro real; reinício apaga só esses 3.
- Os 3 perfis, as 3 clínicas e 2 profissionais são dados de teste criados do zero (sem copiar nem consultar nenhuma empresa existente; não depende da empresa 15).
- Risco aceito: com a variável ligada, quem alcançar a URL de desenvolvimento obtém sessão dos 3 perfis de teste. Não ligar em ambiente compartilhado.

## Limitações conhecidas
| Limitação | Situação |
|---|---|
| Verificação de contato | Não existe envio de código; contatos nascem "não verificado" e a tela diz isso. |
| Acessibilidade automática (axe) | Não executada (pacote indisponível). |
| `paxcare-consumo-postgres` (16 falhas) e `paxcare-banco-isolado` (1) | Pendência anterior e externa: os bancos de teste não criam as colunas `estornado_em`, `estorno_chave`, `estorno_motivo` de `paxcare_consumo` (no banco de desenvolvimento elas existem). Com as 3 colunas no banco do teste, o Dr. Caio reportou 21 de 21. Não alterado (finanças fora do escopo). `paxcare-chat` falha por falta de `initdb` no ambiente. |
