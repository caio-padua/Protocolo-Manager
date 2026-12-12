# Padrão de wordmark PAX — composição geométrica, cursiva e ouro 3D

## Objetivo
Definir e aplicar um padrão reutilizável para montar novas marcas com prefixo PAX, combinando os alfabetos geométrico e cursivo já extraídos, com proporção preservada e opções de ouro 3D de baixo a alto reflexo.

## Referências medidas
1. A imagem limpa `PAXBEAUTY` mede 1.672 × 941 pixels.
2. A área visível aproximada das letras mede 1.466 × 164 pixels, proporção de 8,94 para 1.
3. As duas folhas verticais de marcas medem 1.122 × 1.402 pixels; uma é duplicata idêntica da outra.
4. A folha de nomes mede 1.122 × 1.402 pixels.
5. As folhas verticais têm ruído vermelho, amarelo e branco junto às letras; elas servem para confirmar nomes e composição, não para copiar o ruído como acabamento.
6. A renderização do alfabeto geométrico extraído para `PAXBEAUTY`, com altura configurada em 240 pixels, mediu proporção visível de 9,47:1.
7. A diferença de aproximadamente 5,9% em relação aos 8,94:1 da referência vem dos avanços naturais dos glifos extraídos; não corrigir por compressão horizontal.
8. A referência limpa `PAXBEAUTY` define o material dourado acetinado de baixo reflexo.

## Requisitos
1. A tela Font Packs oferece um modo de marca composta, com trechos digitados separadamente e escolhidos individualmente como geométrico ou cursivo.
2. O exemplo inicial da composição é `PAX` geométrico + `Med` cursivo, alinhados na mesma linha e na mesma base.
3. A composição usa os alfabetos PNG (Portable Network Graphics, imagem que pode guardar transparência) extraídos previamente; não redesenha nem vetoriza os contornos.
4. A altura de referência das maiúsculas geométricas é 160 pixels; opções de 120, 160 e 240 pixels ampliam ou reduzem sem distorcer.
5. A maiúscula cursiva usa 62% da altura geométrica; as minúsculas mantêm a proporção natural do alfabeto extraído.
6. A largura sempre deriva do avanço real dos glifos e dos intervalos padronizados; nunca comprimir ou esticar a palavra para forçar uma proporção fixa.
7. A referência `PAXBEAUTY` serve como conferência de proporção: aproximadamente 8,94:1 na área visível, sem impor essa razão a nomes de comprimentos diferentes.
8. O relevo tem extrusão de 5% da altura geométrica e chanfro de 1,5%; a luz e a sombra devem continuar contidas e não apagar o relevo.
9. O acabamento padrão é ouro escovado acetinado, com reflexo baixo; há também ouro escovado de reflexo moderado e ouro polido de reflexo alto.
10. A saída da composição começa com fundo transparente e permite trocar para branco ou preto.
11. O modo de uma única fonte, os acabamentos antigos e o acabamento original dos recortes continuam disponíveis.
12. Exportar sempre a composição e o acabamento atualmente mostrados; avisar quando um caractere não existir no alfabeto escolhido.
13. O gerador cria imagens para novas marcas; não substitui, altera nem publica automaticamente os logotipos oficiais existentes.

## Padrões visuais propostos
| Propriedade | Valor de referência | Aplicação |
|---|---:|---|
| Maiúscula geométrica | 160 px | Altura visível padrão; opções 120, 160 e 240 px |
| Maiúscula cursiva | 62% | Proporção em relação à maiúscula geométrica |
| Extrusão 3D | 5% | Profundidade relativa à altura geométrica |
| Chanfro | 1,5% | Filete de relevo, sem erosão do contorno |
| Espaço geométrico | 2,5% | Separação proporcional à altura geométrica |
| Espaço entre letras cursivas | -3% | Aproximação limitada para evitar cortes e buracos |
| Junção entre trechos | 6% | Aproximação visual entre o prefixo e o complemento |

Os percentuais de relevo e espaçamento são decisões iniciais reversíveis para calibrar contra a prévia real; a proporção 8,94:1 é uma medição da referência, não uma regra para comprimir outras palavras.

## Falhas previstas
1. Fundo residual ou ruído na máscara pode criar pontos soltos ao redor das letras.
2. Erosão, reamostragem ou vetor automático pode deixar contornos carcomidos.
3. Cursiva em tamanho igual à geométrica pode parecer pesada demais; cursiva pequena demais pode perder leitura.
4. Espaçamento negativo excessivo pode invadir vazados e contornos; espaçamento positivo excessivo pode quebrar as ligações cursivas.
5. Extrusão, brilho ou escovado fortes podem esconder o desenho original ou parecer metal polido em vez de acetinado.
6. Resolução e proporção independentes podem deformar o wordmark; altura deve ser o único controle de escala.
7. Resposta assíncrona de renderização pode permitir baixar uma composição anterior.
8. Um caractere não disponível no pacote pode desaparecer sem aviso.
9. A nova saída pode ser confundida com a marca oficial PAXMED; a tela e a documentação precisam deixar claro que o gerador não altera a arte oficial aprovada.

## Definição de pronto
1. A tela abre no modo de marca composta com o exemplo `PAX` + `Med`, ouro acetinado e fundo transparente.
2. O usuário consegue editar cada trecho e escolher sua fonte sem quebrar a linha de base.
3. As três opções de ouro diferem em reflexo; o padrão acetinado é claramente o menos refletivo.
4. As alturas de 120, 160 e 240 pixels preservam a proporção e os contornos dos glifos.
5. O arquivo exportado corresponde à prévia atual e tem canal alfa quando o fundo transparente está selecionado.
6. O exemplo `PAXBEAUTY` mantém a proporção natural medida de 9,47:1 para o alfabeto extraído; não comprime os glifos para forçar os 8,94:1 da imagem de referência.
7. O fluxo antigo de uma fonte e seus acabamentos continua funcionando.
8. Teste de tipos, teste funcional por navegador, captura de computador e celular e leitura dos registros do serviço não mostram falha nova.

## Limites
1. Não modificar os arquivos oficiais de marca PAXMED nem o uso deles em telas existentes.
2. Não alterar os PNG dos alfabetos extraídos durante esta implementação.
3. Não copiar as manchas das folhas de referência para o acabamento.
4. Não alterar outro gerador, tela, marca ou sistema.
5. Não sincronizar este padrão para outro repositório ou para o cofre PADUA BRAIN sem o processo autorizado.
