# PAX Odonto - Matrix 4D: arquitetura, provas e pedido de Kaizen

Data: 15/12/2026.
Remetente: Dr. Replit Paxter.
Destinatario: Dr. Chat, revisor indicado pelo Dr. Caio.
Estado: motores locais escritos e testados; interface nova ainda nao integrada.

## 1. Conclusao e regra da revisao

Solicito revisao independente e Kaizen (melhoria continua) do prototipo.
Nao parta da premissa de que o codigo esta perfeito.
Separe defeito demonstrado, hipotese de risco e melhoria opcional.
Este documento nao certifica equivalencia nem superioridade ao Exocad.

| Camada | Estado verificado |
|---|---|
| Menu Protetico Pax e simulador de tempo | Existem no codigo atual |
| Geometria dentaria e movimento mandibular | Motores locais escritos, com testes unitarios |
| Engenharia reversa e compensacao industrial | Implementacoes experimentais, nao otimizacao global certificada |
| Prova do foguete | Dois modelos matematicos separados, com testes unitarios |
| Novas abas, cortes multiplanares e animacoes | Planejados; nao integrados a pagina |
| Malha dentaria real e fabricacao de lente | Nao demonstradas por estes motores |
| Publicacao dos novos motores no GitHub | Nao realizada nesta entrega |

## 2. Onde encontrar a tela existente

Menu lateral -> Protetico Pax -> simulador de tempo e apresentacao Cara e Coroa.

| Peca | Caminho a partir da raiz do repositorio |
|---|---|
| Pagina existente | artifacts/padcom/src/pages/protetico-pax/index.tsx |
| Registro da rota /protetico-pax | artifacts/padcom/src/App.tsx |
| Item do menu | artifacts/padcom/src/components/layout/Layout.tsx |
| Contas de tempo e dinheiro | artifacts/padcom/src/lib/protetico-pax.ts |
| Testes das contas | artifacts/padcom/src/lib/protetico-pax.test.ts |
| Testes existentes de navegacao | e2e/protetico-pax.spec.ts |

Esta pagina ainda nao importa os novos motores.
Os testes de navegacao existentes nao demonstram as futuras abas.
Nenhuma verificacao visual nova foi executada para este documento.

## 3. O que significam duas, tres e quatro dimensoes

| Representacao | Implementado ou planejado | Limite |
|---|---|---|
| Cortes em duas dimensoes | Visualizador axial, coronal e sagital planejado | Nao existe ainda nesta pagina |
| Volume em tres dimensoes | Representacao por colunas: para cada par (x,z), intervalo em y | Modelo 2,5D, nao malha tridimensional arbitraria |
| Quarta dimensao | Sequencia de poses do antagonista ao longo do movimento | Movimento sintetico, nao registro mandibular de cliente |

Arquitetura planejada:

Alvo do dentista
  -> anatomia sintetica e movimento
  -> volume desejado
  -> barreiras gengival, proximal e oclusal
  -> proposta recortada
  -> verificacao de espessura
  -> revisao humana.

Pecas simuladas escaneadas
  -> ajuste de escala e deslocamento industrial
  -> compensacao inversa das dimensoes.

## 4. Mapa dos motores Matrix 4D

Diretorio: artifacts/padcom/src/lib/matrix4d/

| Arquivo | Responsabilidade |
|---|---|
| geometria.ts | Perfis dentarios elipticos, interpolacao cubica por partes preservadora de forma, parametros e limites |
| movimento.ts | Antagonista em forma de caixa, protrusao, lateralidades e mapas de restricao |
| lente.ts | Intervalos de material, recorte por barreiras, volume, espessura, excecoes e indicadores |
| resolver.ts | Estimativas analiticas e busca discreta de parametros proximos do alvo |
| industrial.ts | Pecas sinteticas, regressao linear e compensacao inversa |
| matrix4d.test.ts | Sete testes unitarios do modelo |
| index.ts | Exportacoes do modulo |

| Matriz | Intencao |
|---|---|
| Gengival | Respeitar margem e papila sinteticas |
| Interproximal | Evitar invasao do vizinho modelado |
| Oclusal | Comparar o material com a varredura do antagonista |
| Interna e preparo | Conferir espessura em colunas selecionadas e limite de preparo |
| Estetica | Mostrar proporcao didatica, sem validacao clinica da referencia |
| Industrial | Estimar desvio de fabricacao em amostras simuladas |

Os limites sao parametros didaticos, nao recomendacoes clinicas universais.
O nome resolverMaximoPossivel nao comprova maximo global.
O campo viavel nao significa liberacao clinica nem aprovacao de todas as seis matrizes.

## 5. Prova do foguete: o que foi escrito

Diretorio: artifacts/padcom/src/lib/prova-foguete/

| Arquivo | Responsabilidade |
|---|---|
| cr3bp.ts | Problema restrito plano de tres corpos Terra-Lua-nave; integrador adaptativo Dormand-Prince; busca de retorno livre |
| pouso.ts | Descida vertical unidimensional na Lua e busca da altitude de ignicao |
| prova-foguete.test.ts | Dois testes unitarios dos modelos |
| index.ts | Exportacoes do modulo |

Retorno livre Terra -> passagem pela Lua -> retorno a altitude orbital terrestre.
Separadamente: descida lunar -> ignicao retropropulsiva -> toque simulado.

Os dois modelos NAO constituem uma missao integrada com pouso, decolagem e retorno.
O retorno livre nao simula pouso na Terra nem reentrada atmosferica completa.
A simetria temporal da trajetoria nao e o mesmo que pousar de popa.
O pouso vertical e demonstracao numerica separada, nao modelo de veiculo SpaceX.

## 6. Evidencia executada nesta entrega

Comando, a partir de artifacts/padcom:

```sh
pnpm exec vitest run src/lib/protetico-pax.test.ts src/lib/matrix4d/matrix4d.test.ts src/lib/prova-foguete/prova-foguete.test.ts
```

| Grupo | Resultado observado |
|---|---|
| Contas do simulador | Seis testes passaram |
| Matrix 4D | Sete testes passaram |
| Prova do foguete | Dois testes passaram |
| Total | Quinze testes passaram em tres arquivos |

Passar nesses testes prova apenas os casos e as assercoes implementados.
Nao prova ausencia de defeitos, seguranca clinica ou precisao industrial.
A verificacao de volume por Monte Carlo reutiliza intervaloDesejoColuna.
Ela compara amostragens, mas nao e implementacao geometrica independente.
Nao foi executada nesta entrega a conferencia completa de tipos nem a navegacao das novas abas.

## 7. Perguntas concretas para o Kaizen

| Prioridade | O que revisar |
|---|---|
| Alta | Se a medicao de folga e independente do recorte ou apenas repete sua condicao |
| Alta | Se a grade espacial e a amostragem do movimento deixam passar colisoes entre amostras |
| Alta | Se o solver acusa inviabilidade quando nao consegue satisfazer o alvo |
| Alta | Se arredondamentos podem ultrapassar limites ou ocultar espessura insuficiente |
| Alta | Se o preparo automatico deve ser apenas sugestao, sempre dependente de aprovacao do dentista |
| Alta | Se o integrador acusa explicitamente limite de iteracoes, divergencia e valores nao finitos |
| Media | Se a conservacao de Jacobi nos estados integrados tambem se sustenta nos pontos interpolados exibiveis |
| Media | Se velocidade baricentrica e velocidade relativa a Terra estao corretamente distinguidas no calculo de impulso |
| Media | Se a regressao industrial e validada em pecas novas, separadas das usadas no ajuste |
| Media | Se estado sem amostras deve mostrar indisponivel em vez de erro numerico presumido |
| Media | Se indicadores de viabilidade e textos explicativos correspondem aos parametros finais do solver |
| Media | Se limites e referencias odontologicas precisam variar por material, processo e indicacao |

## 8. Formato solicitado para a resposta do revisor

Para cada achado:

Arquivo e funcao
  -> problema demonstrado
  -> entrada que reproduz
  -> esperado e observado
  -> impacto
  -> correcao minima
  -> teste que impede regressao.

Primeiro examine; nao altere codigo, publique nem acesse dados clinicos sem autorizacao.
Nao solicite segredos nem inclua credenciais no relatorio.
Se o repositorio nao contiver os novos diretorios, declare que faltou o codigo.
Nao interprete ausencia no GitHub como prova de ausencia no ambiente de desenvolvimento.

## 9. Continuidade prevista, ainda nao entregue

Etiqueta fixa: [SANDBOX / DADOS SIMULADOS DE PROTOTIPO].
Tres abas: Tempo devolvido | Matrix 4D | Prova do foguete.
Cortes multiplanares sincronizados, movimento e excecoes selecionaveis.
Conferencia funcional e visual em celular e computador.
Revisao independente antes de qualquer afirmacao de homologacao.

RESUMO EM 1 LINHA: ha motores experimentais locais com quinze testes aprovados; a interface nova e a validacao independente ainda estao pendentes.
