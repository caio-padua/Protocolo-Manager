---
name: Protético Pax — Cara e Coroa
description: Tela de apresentação do PAX Odonto 4D ao protético; decisões comerciais e limites de honestidade dos números
---
Tela "Protético Pax" (menu esquerdo, rota /protetico-pax) é só simulação local: nada gravado, sem backend. Contas em lib/protetico-pax.ts (centavos e minutos inteiros).

- Modelo comercial dito pelo Dr. Caio em 15/12/2026: "Cara e Coroa". Cara = PAX Odonto do dentista (gera o STL); Coroa = PAX Odonto do protético (recebe pedidos, inclusive de outros dentistas, e exige licença Coroa). A plataforma monetiza (5% ou valor por lente: ainda NÃO decidido).
- Tempo manual informado pelo Dr. Caio: 30 a 40 min por dente no Exocad. Meta de automação 91% veio do ChatGPT: é objetivo, nunca resultado medido.
- Valores em reais (hora do protético, preço por lente) são exemplos editáveis e rotulados; receita da plataforma fica atrás do botão "Visão do dono" (oculta na apresentação ao protético).
- No protótipo Matrix, a quarta dimensão representa movimento mandibular sintético; não confundir com registro real de movimento do cliente.
- A representação por colunas é uma simplificação didática; não equivale a uma malha tridimensional arbitrária nem demonstra substituição do Exocad.
- A prova do foguete demonstra métodos numéricos em dois problemas separados: retorno livre e descida lunar; não apresentar como missão espacial integrada.

**Why:** o protético não pode ter mais trabalho do que já tem; resultados de modelos sintéticos não comprovam precisão em anatomia, fabricação ou missão espacial reais.
**How to apply:** ao evoluir a tela, manter rótulos de fonte (informado/meta/exemplo) e não afirmar que substitui o Exocad.

## Pax Protético / Coroa (20/12/2026)
Empresa categoria `protetico` ganha 2º andar com PAX PROTÉTICO + ODONTOGRAMA 3D + botão de recebimento (nome no banco, padrão "Chegada do Caso"); Odontologia não muda. Empresas fictícias: Instituto Anderson (laboratório) e Clínica Odontológica Aurora; "Instituto Pinto" já existia (cadastro de amigo real do Dr. Caio): não mexer. Dono da plataforma só LÊ outra empresa na prévia (`?empresaId=`); gravação só na própria. Pendente: visualizador STL, logo/tela do Dr. Caio, tela admin completa, cobrança.
**Why:** laboratório e clínica são empresas independentes; o laboratório só vê os próprios casos.
**How to apply:** ver `specs/pax-protetico.md`; marca textual do protético NÃO foi adicionada em marca-categoria (teste exige 11 categorias).

### Referência de tela recebida do Dr. Caio (20/12/2026)
Protótipo do ChatGPT "PAX DentalWorks" (HTML único, sem 3D real, logo = texto "PAX / DENTALWORKS / MANUFATURA ODONTOLÓGICA"). Cópia local em `attached_assets/ref-pax-dentalworks-cockpit.html` (só disco) e captura em `generated-artifacts/ref-pax-dentalworks.png`. 9 seções: Visão geral, Ordens de serviço, DentalWorks 3D, Fresadora, Forno, Estoque e compras, Clínicas, Financeiro, Módulos. Esteira de 7 etapas (a nossa tem 6). Estilo plano navy/ouro, cantos arredondados: conflita com o vocabulário 3D e com "cantos sempre quadrados".
**Why:** o Dr. Caio disse que daria logo e tela do Pax Protético; nome divergente (DentalWorks x Pax Protético) e fidelidade visual aguardam decisão dele.
**How to apply:** não replicar sem decisão sobre fidelidade visual e nome; dados do protótipo são fictícios, nunca gravar como reais.

### Etapa 2 entregue: espaço de trabalho de 9 seções (20/12/2026)
Dr. Caio respondeu "TUDO DE MELHOR E MAIS EFICIENTE" à referência: as 9 seções foram feitas no relevo 3D Paxter (navy/ouro), com dados do banco. Nome na tela = rótulo `produto_nome`: o Dr. Caio escolheu **DentalWorks** em 20/12/2026 (botão do segundo andar, marca do menu, cabeçalho e erros seguem o rótulo; nomes técnicos "protetico"/"pax-protetico" ficam). Botão de recepção: o Dr. Caio confirmou "Chegada do Caso" em 20/12/2026 (continua vindo do banco, rótulo `botao_recepcao`).
- Todo número de painel (indicadores, clínicas, financeiro, reposição) nasce em função pura no servidor; a tela só exibe. Reposição = (máximo − saldo) abaixo do mínimo; sem máximo, até o mínimo.
- "Forno" na Visão geral é derivado dos lotes, não da tabela de equipamentos. Custo por ordem, ocupação de máquina e 3D real aparecem como "não registrado/indisponível" (nunca inventados).
- Abrir "Chegada do Caso" de dentro do espaço de trabalho fecha e desmonta o espaço (volta à Visão geral ao reabrir).
- Grid de seção com tabela larga no celular precisa de `grid-cols-[minmax(0,1fr)]` e `min-w-0` no cartão, senão o conteúdo vaza para a direita.
**Why:** cartões cortados no celular só apareceram na captura de tela, não no teste de comportamento.
**How to apply:** nova seção = cartão com `min-w-0`; conferir captura 402 px antes de dar por pronta.

### Etapa 3: licença, atalhos e espessura por material (20/12/2026)
Orientação complementar do Dr. Caio: PAX Odonto da clínica (lado Cara) fica EXATAMENTE como está; o laboratório usa o mesmo cockpit com o produto **PAX DentalWorks** (rótulo no banco, até 40 caracteres, refina a escolha "DentalWorks" da etapa 2). Botões clínicos sem uso no laboratório cedem o lugar, na mesma posição da grade, a atalhos configuráveis. Primeiro eram 2 (Bioimpedância e Calorimetria); em 20/12/2026 o Dr. Caio mandou substituir "esses e outros que um protético nunca usaria": agora 7 posições (seis avaliações + Pulso Diário, que leva junto o botão Diretriz). Resumo, Mensagens e Imagens nunca são substituídos. Os substitutos são PROPOSTA: a escolha final de cada posição é do Dr. Caio.
- Licença no SERVIDOR: assinatura por módulo (`protetico_modulos`) E perfil permitido; motivos `nao_contratado`/`sem_permissao`; panorama redigido (dinheiro `null`, listas vazias), nunca zero. Dono passa o perfil, não a assinatura. Guarda odonto só falha aberta para tabela inexistente (produção não tem `protetico_*`).
- Espessura mínima é por (material, indicação), nunca um número universal; sem linha = sem alerta; o valor do caso é espessura INFORMADA, não medida.
- Interface sem rótulos de simulação; a natureza sintética fica na coluna `simulado` e em `docs/odonto/dentalworks-limitacoes.md`. Antes/depois dos botões em `docs/odonto/dentalworks-botoes-antes-depois.md`.
- Odontograma 3D no caso = botão que abre o motor existente (atlas de referência); NÃO carrega STL, margem, CAM nem máquina.
**Why:** o Dr. Caio exige que a clínica não mude, que módulo pago bloqueie de verdade (também no servidor) e que nada seja afirmado além do que existe.
**How to apply:** nova área do laboratório = declarar o módulo exigido em `MODULO_DA_SECAO` (front) e na guarda da rota (servidor); novo botão no cartão do cliente só entra pelo contexto de atalhos, nunca por condicional solta em `ClientIdentity`.

### Regressão e isolamento (20/12/2026)
- Dono da plataforma que escolhe a clínica (`x-empresa-id`) já chega com a empresa TROCADA na sessão; comparar "empresa pedida" com a da sessão não prova gravação na própria empresa. O contexto expõe `empresaSelecionadaPeloDono` e a guarda de gravação do laboratório o usa. Teste com o `tenantContext` REAL (`protetico-composicao-real.test.ts`), porque a simulação do contexto escondeu a brecha.
- Servidor recusa (403) Origin `localhost` por design; teste de navegador que chama API real entra pelo domínio público (`PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN`) ou apresenta a origem da prévia via `route.fetch`. Nunca afrouxar CORS para teste passar.
- Falhas "antigas" só se declaram anteriores depois de rodar o MESMO teste na versão anterior (`git archive` do commit pré-mudança + Vite em outra porta). Tela do Estúdio de Lentes mudou em 18/12/2026 (atlas); teste esperava "indisponível".
- Validação autenticada: sessão = token de teste do dono (prévia do CEO, somente leitura), NÃO login de usuário do laboratório; cliente do cartão sintético (id 42) respondido pelo teste, só `/api/protetico`, `/api/collaborator/me`, `/api/ceo/visoes/clinicas` e atlas vão ao servidor; escrita é abortada pelo teste. Nunca ler paciente real da empresa 5.
- Clínica odontológica com a especialidade HOF mostra "HOF — ANTES E DEPOIS" no 3º botão (regra anterior); sem HOF, "PLANO DE TRATAMENTO".
- `matrix.test.ts` tem 2 testes VERMELHOS DE PROPÓSITO (arcada sintética 16 dentes, motor devolve 14, faltam 18/28/38/48): bloqueio documentado, motor DRESTEVES intocável; não ajustar o esperado.
**Why:** o Dr. Caio exigiu prova contra a versão anterior, segurança intacta e distinção entre prévia do CEO e login normal.
**How to apply:** ver `docs/odonto/dentalworks-regressao-20-12-2026.md` antes de mexer em guardas de gravação ou testes de navegador do laboratório.

### Jornada do laboratório populado (20/12/2026)
- `valor_centavos` é SEMPRE o total da ordem; `quantidade` (1 a 99) é aditiva e o unitário só aparece quando a divisão é exata. Indicadores, clínicas e financeiro somam o total; nunca multiplicar de novo.
- Avisos de simulação/limitação NÃO entram na interface do laboratório (ordem do Dr. Caio); ficam em relatório separado em `docs/odonto/`. Alertas de segurança (somente leitura, módulo bloqueado, espessura) continuam na tela.
- Valor montado com vários `<span>` em contêiner flex perde os espaços ao copiar/buscar ("4×R$ 650,00cada"); usar espaços reais no texto (Armadilha 4 da Lei do Numeral).
- Tabela de ordens vira cartões abaixo de 768 px só com classes `max-md:` no mesmo HTML (constantes `TABELA_ORDENS` etc. em `proteticoUi.tsx`): preserva os identificadores de teste. `select` com texto longo estoura a largura do celular sem `max-w-full`.
- O seletor "Visões da Plataforma" não cabe na janela de 402 px: teste de celular troca para 1366 px só para escolher a empresa e volta.
- `textContent` cola `dt`/`dd`; `innerText` aplica caixa alta do CSS. Comparar texto de tela com `innerText` em minúsculas.
**Why:** o Dr. Caio quer produto com aparência final, sem avisos na tela, com valores que fecham e retorno garantido (marca Git + dump + script down, não executar sem ordem).
**How to apply:** ver `docs/odonto/dentalworks-jornada-passo1-20-12-2026.md` e a seção ETAPA 4 de `specs/pax-protetico.md`. Passo 2 pendente: preço editável + sessão de usuário do laboratório.
