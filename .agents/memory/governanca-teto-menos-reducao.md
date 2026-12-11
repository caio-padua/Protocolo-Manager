---
name: Governança por empresa — teto menos redução
description: Como a matriz de telas por empresa é guardada e obedecida pelo servidor, e o que ainda não é imposto.
---
O CEO define o teto (app_settings `governanca.matriz`); cada empresa só reduz (`governanca.reducoes.<id>`); vagas por empresa e preço por cargo (centavos) ficam em app_settings. Servidor obedece teto menos redução via carregarMatrizEfetiva(empresaId); sem empresa válida usa o teto.

**Why:** CEO decidiu que clínica nunca amplia, só reduz; preço é pela vaga do cargo, não pela tela.

**How to apply:** consumidor novo de permissão usa carregarMatrizEfetiva, nunca lê a matriz crua. Mocks de getJsonSetting em testes devem filtrar pela chave `governanca.matriz`. Limites declarados: colunas da matriz são os 5 cargos-base (tabela `cargos` por empresa não ligada); vagas só contadas, não impostas no cadastro; preços simulados; chaves só existem no banco de desenvolvimento.
