---
name: Inicialização do preview e da API
description: Corrida de inicialização entre o frontend do preview e a API em serviços separados.
---

O preview web pode estar disponível antes de a API local terminar a inicialização; nesse intervalo, o proxy do frontend pode falhar ao conectar e a tela de login mostrar erro de rede.

**Why:** Os serviços do frontend e da API reiniciam de forma independente, então a disponibilidade visual do preview não garante que o servidor de autenticação já esteja aceitando conexões.

**How to apply:** Diagnosticar o endpoint público de saúde e os logs do proxy. Se a interface precisar de espera, repetir apenas a checagem de prontidão e enviar a tentativa de login uma única vez; não repetir operações com efeitos colaterais ou credenciais.

## Processo anterior ocupando a porta

Um reinício do fluxo web pode deixar o processo anterior respondendo na porta configurada, enquanto a nova instância escolhe a porta seguinte.

**Why:** A mensagem de fluxo iniciado não comprova que a instância nova está na porta conectada à prévia.

**How to apply:** Conferir os logs, a porta configurada e os processos antes de agir. Se o processo antigo for comprovadamente uma sobra do próprio reinício, encerrá-lo pontualmente, reiniciar o fluxo gerenciado e verificar novamente a porta; não encerrar processos de outros serviços.
