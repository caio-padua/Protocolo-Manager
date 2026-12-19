# PAX Odonto • MATRIX 6D • homologação privada

Ramo de integração experimental sobre e37b93f2. Apenas etapa 1 aberta. Conciliar com o HEAD local antes de aplicar. Não tocar na árvore de origem DRESTEVES. Sem publicação, cobrança ou fabricação. Usar somente arquivos sintéticos. Este roteiro complementa os 19 itens do PAXTER Loop de 18/12/2026.

| Etapa | Fluxo | Evidência de saída | IDs anteriores |
|---|---|---|---|
| 1 | STL 1 original → STL 2 superfícies de estudo | ZIP salvo, mesmos bytes após nova sessão, separar, clicar, isolar, ocultar gengiva, voltar e rever sem cobrança | 01,04,06,14 |
| 2 | Confiabilidade da separação e persistência | Referência independente FDI, contato, ausência e margem, correção por linha, desfazer, guardar segmentação, GLB, câmera e imagens. Não sobrescrever versão | 03,06,07,16 |
| 3 | STL 3 projeto individual | Anamnese e elegibilidade, margem real revisada, espaço com vizinhos e antagonista. Mostrar lacunas sem simular medições. Usar o adaptador existente. Comparar alterações | 07–10 |
| 4 | STL 4 peça de estudo | Geometria da própria lente no referencial verificado em mm, fechamento, auto-interseção, margem, espessura, releitura independente, hash. Preservar bloqueios | 05,08,09,12,19 |
| 5 | Cara → Coroa → Cara | Ordem v1 persistente, duas sessões, baixar e reler arquivo idêntico, revisão ou OK técnico, v2 e revogação. Aceite técnico separado de fabricação | 02,03,10,12,13 |
| 6 | Operação e melhoria contínua | Uma reserva por operação autorizada, falha libera, reabrir e reproduzir sem débito, isolamento e concorrência. Comparar custos, tempos, regressão e validação externa. Registrar frentes futuras separadamente | 11,14–19 |

## Prova exigida agora
1. Registrar versão, comparar código local e GitHub. Usar o motor e o worker já portados. Executar testes da linha de base e verificar tipos antes/depois. Integrar em desenvolvimento, preservar as três vistas do Atlas e a iluminação.
2. Com duas clínicas sintéticas e dois pacientes, gravar ZIP de superior e inferior com mordidas. Reiniciar sessão, verificar lista e bytes ao abrir, sem nova escrita. ZIP antigo, ZIP sem inferior, inválido, alternância rápida e troca de cliente não podem misturar o contexto. Conferir acesso negado de outra clínica. Se o ZIP estiver ausente, criar a massa de teste sintética local.
3. Na própria tela de Painéis, selecionar o STL. Registrar captura antes, durante e depois, selecionar 11 e 16, ocultar e restaurar gengiva, isolar, girar e comparar o original na mesma câmera. Conservar superfícies sem classe e informar descartes. Cancelar e trocar de scan em andamento. Respeitar som desligado e movimento reduzido. A reprodução deve ser identificada, sem chamada de motor ou débito. Nenhuma porcentagem inventada durante o trabalho.
4. Conferir a frase “isolar o 11 sem excluir os demais” por estado visual e retorno à arcada, sem afirmar interpretação de voz se não existir. Conferir contagens e origem sem chamar isso de acurácia clínica. Verificar armazenamento, saldo e logs antes e depois, sem identificação pessoal.
5. Devolver provas de execução, ambiente, tela, versão e PASS/FAIL/PULADO por teste (determinístico, semântico, funcional, visual, segurança, regressão). Corrigir o que falhar dentro desta etapa, repetir e parar. Não começar a etapa 2 antes da revisão.

## Cuidados identificados
O caminho de demonstração usa uma caixa simplificada. Nunca enviá-la como lente. O exportador do Atlas converte unidades de atlas para mm e escreve origem Atlas. Não aplicá-lo diretamente ao escaneamento em mm. A geração de lentes em teste tem bloqueios conhecidos. A tela de estudo local não persiste uma segmentação após sair e não autoriza produção. O andamento do compilador representa trabalho, não percentual de anatomia reconhecida.

## Achado que impede aceite da numeração

Executei separadamente as rotinas originais em Node com os dois STL sintéticos de 3.652 faces, comparando vértices e ordem com o gerador de referência. Superior e inferior têm 16 objetos dentários de referência cada. O reconhecimento trouxe 14 identificadores por arcada. Não apareceram 18/28 e 38/48. Sem classe 81/70. A numeração inicial de arch-teeth considera até o sétimo para a lista de ausências, embora o detector considere a oitava posição. O posicionador ilustrativo de raízes usa 14 posições. Isso não prova a causa. Não forçar 16 dentes em um exame arbitrário nem fazer a aplicação ler as respostas do gerador. O teste de confronto de FDI deve expor a diferença e ficar vermelho enquanto a causa não for resolvida. Esta massa tem esferoides e superfícies que se atravessam, não comprova qualidade clínica.

Separar o teste do transporte da prova anatômica. Manter o estado de revisão explícito na tela. Se a correção exigir alteração no motor espelhado, relatar o bloqueio e parar. Para a etapa 2, comparar separação em referências anatômicas autorizadas com ausências e dentes adjacentes. Nunca promover confiança interna a acurácia.

## Implementação da etapa 1 (desenvolvimento, 19/12/2026)
Botão principal "RECONSTRUIR MINHA ARCADA • PAX MATRIX 6D" no alto da aba Painéis (matrix/BotaoMatrix.tsx), sobre o STL já aberto, sem Atlas. Três estados: executar, abrir resultado existente (sem recalcular) e rever animação (sem recalcular, sem cobrança). Estado em matrix/MatrixControle.tsx; varredura em matrix/varredura.ts (esquerda para a direita, coluna atual de cima para baixo, ligada ao andamento real do motor). Correção em relação à proposta: o armazenamento de atividade agora é entregue inteiro ao contexto de processamento (antes recebia só a função, e o andamento ficava em zero). Prova técnica: e2e/odonto-matrix-etapa1.spec.ts (arcada sintética). Pendente: numeração de terceiros molares (18/28/38/48), bloqueio para a etapa 2.
