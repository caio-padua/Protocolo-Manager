# Configuração do alerta de sucesso de campanha

## Objetivo
Permitir que o CEO ative ou desative no PADCOM o alerta Slack enviado após uma campanha terminar sem erros.

## Requisitos
1. A aba de campanhas exibe o switch “Alerta Slack ao concluir campanha com sucesso”.
2. O valor é persistido em configuração global no banco e pode ser alterado sem reiniciar o servidor.
3. O worker consulta o valor persistido antes de enviar cada alerta de sucesso.
4. A variável `PADAXOR_ALERTA_CAMPANHA_SUCESSO` serve somente como valor inicial da configuração quando ela ainda não existe.
5. Falhas ao carregar ou salvar a configuração são mostradas no painel; não podem ser apresentadas como uma gravação bem-sucedida.

## Casos extremos
- Banco indisponível ao ler a configuração: o alerta não é enviado e o worker registra a falha já tratada pelo chamador.
- Banco indisponível ao salvar: o PADCOM informa erro e mantém o valor anterior.
- Configuração ausente: a inicialização cria o registro uma única vez, preservando o valor legado da variável de ambiente.
- O roteador já recebe o prefixo `/api`: os caminhos internos da nova rota não o repetem e continuam protegidos para o proprietário da plataforma.

## Definição de pronto
- A consulta GET mostra o valor persistido e o PUT altera somente o booleano do alerta.
- O alerta de sucesso é enviado quando ativo e não é enviado quando inativo.
- O envio da campanha continua independente do alerta.
- A interface mostra o switch, estados de carregamento/erro/gravação e funciona em desktop e celular.

## Linhas vermelhas
- Não alterar o comportamento de alertas de campanhas com erro.
- Não mudar o fluxo de envio de campanhas nem o canal Slack de destino.
