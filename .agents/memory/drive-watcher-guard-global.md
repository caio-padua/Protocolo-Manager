---
name: Escopo de proteções por rota
description: Proteções sem prefixo em um sub-roteador podem interceptar caminhos de outros módulos; limite cada proteção às rotas que ela guarda.
---

## Regra

Em um sub-roteador da interface de programação de aplicações, uma proteção como `router.use(requireCollaborator)` sem prefixo recebe também requisições que não pertencem às rotas daquele módulo. Se o roteador for montado antes de outro, pode responder primeiro e bloquear login, status ou rotas públicas não relacionadas.

Associe a proteção ao prefixo real das rotas protegidas, por exemplo `router.use("/modulo", requireCollaborator)`. Se um módulo possuir caminhos separados, informe os prefixos que ele realmente atende. Não remova a proteção nem a mova para outro lugar sem verificar as rotas e permissões correspondentes.

**Por quê:** uma proteção ampla dentro de um sub-roteador pode responder `401` antes do destino correto, mesmo quando o usuário não está tentando acessar esse módulo. A correção precisa impedir a interceptação indevida sem abrir rotas clínicas ou administrativas.

**Como aplicar:** ao adicionar ou alterar proteções gerais em sub-roteadores, confira os caminhos reais das rotas, limite cada proteção a esses caminhos e teste uma rota permitida, uma rota negada e caminhos de login, saúde e Portal do Paciente.
