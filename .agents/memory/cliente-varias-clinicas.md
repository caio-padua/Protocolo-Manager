---
name: Cliente em várias clínicas
description: vínculo adicional cliente x clínica sem mudar a empresa protetora; regra de entrega por emissora
---
Cliente tem UMA empresa protetora (clients.empresa_id, nunca muda) e pode ter clínicas adicionais em tabela própria aditiva (revogar marca data, nunca apaga).
**Why:** a mesma pessoa é atendida em clínicas distintas (Pádua e Padumann); o isolamento entre clínicas não pode enfraquecer.
**How to apply:** o vínculo só faz a clínica vinculada RECONHECER o cliente (hoje só no e-mail); documento sai só pela clínica que o emitiu (nota fiscal filtra por empresa emissora). Só o dono da plataforma acrescenta/revoga. WhatsApp e Telegram ainda NÃO usam o vínculo (chat é preso a um cliente de uma empresa).

Decisão do Dr. Caio: quando a própria cliente seleciona uma clínica onde é atendida, essa seleção também autoriza documentos pelo e-mail cadastrado.
**Why:** a escolha da clínica deve valer para o atendimento por e-mail.
**How to apply:** distinguir a seleção comprovada da cliente de um vínculo criado administrativamente; a regra ainda não foi implementada nem substitui a confirmação técnica existente.
