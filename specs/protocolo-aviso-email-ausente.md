# Aviso de e-mail ausente na emissão do protocolo

## Objetivo
Orientar o CEO a cadastrar o e-mail quando a emissão terminar sem envio por falta de endereço.

## Requisitos
1. Consumir `emailSent: false` e `emailError: "Cliente sem e-mail cadastrado."` da resposta existente.
2. Exibir aviso amarelo no resultado da emissão: e-mail não enviado e orientação para cadastrar o endereço.
3. Não bloquear a emissão, repetir envios ou alterar geração, Drive, auditoria ou Slack.
4. Preservar avisos de outras falhas e de RASP FAP não gerado.

## Impacto e falhas previstas
Alteração aditiva no texto do aviso existente na tela de detalhes do protocolo.
Nenhuma alteração de banco, permissão, rota ou contrato.
Não confundir indisponibilidade do Gmail com falta de cadastro.
Não afirmar que houve salvamento no Drive quando não confirmado.

## Pronto
Teste com respostas sintéticas comprova a orientação no aviso amarelo e a preservação
dos demais resultados, sem envio externo real.
