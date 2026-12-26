---
name: Liberação de arquivo odontológico ao laboratório
description: regras de quem libera, quem lê e o que fica registrado na liberação por arquivo ao laboratório
---
Liberação ao laboratório é POR ARQUIVO e separada da liberação por categoria à clínica ("Quem vê o quê", cofre_liberacao), que continua valendo para o dentista.
- Arquivo enviado pelo cliente (origem paciente): só o cliente libera; a clínica só retira. Arquivo da clínica: só a clínica libera.
- Laboratório lê apenas com liberação ligada AGORA + vínculo laboratório×clínica ativo + clínica ainda ligada ao cliente; checado a cada leitura, sem cache.
- Retirar = liberado=false; histórico só se acrescenta (trigger bloqueia alterar/apagar) e registra cada leitura do laboratório.
- Laboratório vê "Cliente nº N" e o nome da clínica, nunca o nome do cliente.
**Why:** decisão do Dr. Caio em 26/12/2026 ("liberar ao dentista e/ou laboratório"); privacidade e Regra de Ouro (nunca apagar).
**How to apply:** não mexer em visivelParaEmpresa para isso (fragmento compartilhado, quebra testes sem a tabela nova); a migração está só no banco de desenvolvimento, produção exige ordem escrita.
