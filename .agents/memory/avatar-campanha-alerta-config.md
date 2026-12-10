---
name: Configuração do alerta de sucesso das campanhas de avatar
description: Regra para a preferência persistida do alerta Slack e compatibilidade inicial com ambiente.
---

A preferência do alerta de sucesso das campanhas de avatar é global e pertence ao banco, pois o worker é assíncrono e deve obedecer à alteração do CEO sem reiniciar. `PADAXOR_ALERTA_CAMPANHA_SUCESSO` é somente valor inicial quando o registro ainda não existe; depois disso, a configuração do banco é a fonte da verdade.

**Why:** uma variável de ambiente não permite ao CEO alterar o comportamento pelo painel e fica defasada até reinicialização.

**How to apply:** ao alterar preferências do worker, ler a configuração persistida no momento da ação; usar valores de ambiente apenas em uma migração inicial de compatibilidade, nunca como substituto contínuo do banco.
