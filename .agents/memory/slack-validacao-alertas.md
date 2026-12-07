---
name: Verificação de mensagens Slack
description: Representação canônica de emojis e confirmação de entrega externa.
---

O Slack converte emojis Unicode em nomes como `:warning:` no texto devolvido
pelo histórico. Comparações devem preservar o restante do texto e aceitar essa
representação canônica, sem confundir diferença de codificação com falta de entrega.

**Why:** uma mensagem de aviso realmente entregue foi inicialmente considerada
ausente por comparação literal com o símbolo Unicode original.

**How to apply:** em validações externas, reler a mensagem no canal configurado,
conferir o conteúdo completo com normalização estritamente necessária do emoji
e guardar o link da mensagem como evidência. HTTP 200 da rota não prova entrega.
