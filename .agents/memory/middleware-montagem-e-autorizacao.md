---
name: Autorização precisa ser testada no caminho montado
description: Guardas de rota devem ser exercitadas na composição real do roteador, não apenas como funções isoladas.
---

A prova de autorização deve incluir o caminho e a montagem reais do roteador.

**Why:** uma guarda correta isoladamente pode não reconhecer a operação depois que o roteador remove um prefixo do caminho, deixando de aplicar a proteção.

**How to apply:** para recusas por identidade e empresa, testar a requisição no roteador composto e conferir ausência de gravação; manter testes da função isolada como complemento, nunca como única evidência.
