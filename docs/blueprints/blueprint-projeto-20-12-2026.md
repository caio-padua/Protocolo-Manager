# Blueprint do projeto: o que foi feito, o que só existe no código e o que falta

Para o Dr. Caio. Data: 20/12/2026. Ramo homologacao/paxmed-modelo-2b. Última entrega da Etapa 4, Passo 1 (DentalWorks): 3dd648e4. Este documento só LÊ o projeto: nada foi alterado, publicado ou enviado ao GitHub.

**Legenda: como ler as cores e os rótulos**

| Rótulo | Significa |
|---|---|
| VISTO HOJE | Executado nesta sessão, com prova (teste ou consulta ao banco). |
| SÓ NO CÓDIGO | O arquivo existe; eu não executei o teste hoje. |
| PENDENTE | Não foi feito ainda. |
| TRAVADO POR ORDEM SUA | Existe, mas está desligado porque o senhor mandou. |
| NÃO ENCONTRADO | Procurei no projeto e não achei. |


---

## 1. Conclusão primeiro

O Passo 1 do DentalWorks (laboratório de prótese) está pronto e testado. As IAs com todos os recursos NÃO estão prontas. Dois termos do seu pedido não existem no projeto com esses nomes.

**1.1 Suas perguntas e as respostas verificadas**

| # | Pergunta | Resposta verificada | Situação |
|---|---|---|---|
| 1 | As quatro REST APIs foram feitas? (REST API = porta pela qual a tela pede ou envia dados ao servidor) | Não existe uma lista chamada "quatro REST APIs". O servidor tem 216 arquivos de rotas e pelo menos 1.593 rotas (contagem pelo texto do código). O mais parecido com "quatro" são as 4 ondas de implantação (seção 3): os arquivos de cada onda existem. Se o senhor falava de outra coisa (por exemplo, quatro integrações externas), diga qual. | SÓ NO CÓDIGO |
| 2 | Os dois ULP? | A sigla "ULP" não aparece em nenhum arquivo do projeto. Preciso verificar com o senhor o que ela quer dizer. | NÃO ENCONTRADO |
| 3 | A parte da codificação foi feita? | Sim, a do DentalWorks, Passo 1: 13 ordens, 5 clínicas parceiras fictícias, caso Anderson (4 lentes x R$ 650,00 = R$ 2.600,00). Testes de tela: 27 de 27 PASS. Testes de servidor: 45 de 45 PASS. Compilação sem erro. | VISTO HOJE |
| 4 | As IAs foram colocadas com todos os recursos, sem olhar o custo? | Não. A cascata de 3 IAs existe, mas está desligada por ordem sua (só liga depois dos testes reais da Dayana e da Carlúcia). O passo "3 IAs diferenciadas" não começou: está depois do MATRIX na fila. | PENDENTE |
| 5 | Qual é o nome da parte do protético? | PAX DentalWorks (botão "DENTALWORKS", categoria Protético). Antes se chamou PAX PROTÉTICO. O modelo comercial se chama "Cara e Coroa" (seção 6). | VISTO HOJE |


---

## 2. Mapa geral do projeto (organograma)

**2.1 Organograma do projeto: quem fica onde**

Em texto (árvore):

```text
Projeto PaxMed / Padcon Conect (pasta única, "monorepo"): um repositório com vários programas
├── artifacts/padcom: As TELAS (front-end): cockpit do cliente, painéis, Odonto, DentalWorks
│   ├── cockpit-cliente/odonto/protetico [VISTO HOJE]: Tela do PAX DentalWorks (9 seções)
│   ├── cockpit-cliente/odonto/matrix [SÓ NO CÓDIGO]: MATRIX: reconstruir arcada
│   └── cockpit-cliente/odonto/fotos [SÓ NO CÓDIGO]: Fotos clínicas odontológicas
├── artifacts/api-server: O SERVIDOR (back-end): 216 arquivos de rotas, 571 arquivos de apoio
│   ├── middleware/ [SÓ NO CÓDIGO]: Segurança: basicAuth, securityConfig, moduleGuard
│   ├── routes/protetico.ts (10 rotas) [VISTO HOJE]: DentalWorks
│   ├── routes/odonto.ts (18) e odonto4d.ts (22) [SÓ NO CÓDIGO]: PAX Odonto e Odonto 4D
│   └── lib/ai-central.ts e cascata [TRAVADO POR ORDEM SUA]: Guarda das IAs e cascata de atendimento
├── artifacts/api-worker [SÓ NO CÓDIGO]: Tarefas agendadas (lembretes, Drive, Telegram, Asaas, cadência)
├── artifacts/parxis-site [SÓ NO CÓDIGO]: Site institucional PARXIS
├── artifacts/vitrine-demo [SÓ NO CÓDIGO]: Vitrine pública de demonstração
├── artifacts/mockup-sandbox [SÓ NO CÓDIGO]: Prévia de componentes (canvas)
├── lib/ [SÓ NO CÓDIGO]: Peças compartilhadas: banco (db), contratos da API (api-spec, api-zod), integrações de IA
└── Fora do código [SÓ NO CÓDIGO]: Banco PostgreSQL; Cloudflare AI Gateway; provedores de IA; Asaas; ZapSign; Twilio; WhatsApp (Evolution); Telegram; Google Drive, Agenda e Gmail; Slack
```

Em Mermaid:

```mermaid
flowchart TD
  N1["Projeto PaxMed / Padcon Conect (pasta única, 'monorepo')<br/>um repositório com vários programas"]
  N2["artifacts/padcom<br/>As TELAS (front-end): cockpit do cliente, painéis, Odonto, DentalWorks"]
  N1 --> N2
  N3["cockpit-cliente/odonto/protetico<br/>Tela do PAX DentalWorks (9 seções)"]
  N2 --> N3
  N4["cockpit-cliente/odonto/matrix<br/>MATRIX: reconstruir arcada"]
  N2 --> N4
  N5["cockpit-cliente/odonto/fotos<br/>Fotos clínicas odontológicas"]
  N2 --> N5
  N6["artifacts/api-server<br/>O SERVIDOR (back-end): 216 arquivos de rotas, 571 arquivos de apoio"]
  N1 --> N6
  N7["middleware/<br/>Segurança: basicAuth, securityConfig, moduleGuard"]
  N6 --> N7
  N8["routes/protetico.ts (10 rotas)<br/>DentalWorks"]
  N6 --> N8
  N9["routes/odonto.ts (18) e odonto4d.ts (22)<br/>PAX Odonto e Odonto 4D"]
  N6 --> N9
  N10["lib/ai-central.ts e cascata<br/>Guarda das IAs e cascata de atendimento"]
  N6 --> N10
  N11["artifacts/api-worker<br/>Tarefas agendadas (lembretes, Drive, Telegram, Asaas, cadência)"]
  N1 --> N11
  N12["artifacts/parxis-site<br/>Site institucional PARXIS"]
  N1 --> N12
  N13["artifacts/vitrine-demo<br/>Vitrine pública de demonstração"]
  N1 --> N13
  N14["artifacts/mockup-sandbox<br/>Prévia de componentes (canvas)"]
  N1 --> N14
  N15["lib/<br/>Peças compartilhadas: banco (db), contratos da API (api-spec, api-zod), integrações de IA"]
  N1 --> N15
  N16["Fora do código<br/>Banco PostgreSQL; Cloudflare AI Gateway; provedores de IA; Asaas; ZapSign; Twilio; WhatsApp (Evolution); Telegram; Google Drive, Agenda e Gmail; Slack"]
  N1 --> N16
```


---

## 3. As quatro ondas de implantação (o mais parecido com "quatro")

**3.1 Fluxo das ondas (cada uma depende da anterior)**

Em texto (organograma de fluxo, de cima para baixo):

```text
  1. Onda 1: Segurança  [SÓ NO CÓDIGO]
      Senha do servidor, CORS (quem pode chamar), limite de pedidos
      |
      v
  2. Onda 2: Infraestrutura  [SÓ NO CÓDIGO]
      Armazenamento e Google por configuração; tarefas agendadas no api-worker
      |
      v
  3. Onda 3: Medição  [SÓ NO CÓDIGO]
      Registro de consumo e tela Prova de Valor
      |
      v
  4. Onda 4: Licenciamento  [SÓ NO CÓDIGO]
      Menu e rotas só dos módulos ativos da empresa
```

Em Mermaid (cole no Mermaid Live ou em um chat que renderize):

```mermaid
flowchart LR
  F0["1. Onda 1: Segurança<br/>Senha do servidor, CORS (quem pode chamar), limite de pedidos"]
  F1["2. Onda 2: Infraestrutura<br/>Armazenamento e Google por configuração; tarefas agendadas no api-worker"]
  F2["3. Onda 3: Medição<br/>Registro de consumo e tela Prova de Valor"]
  F3["4. Onda 4: Licenciamento<br/>Menu e rotas só dos módulos ativos da empresa"]
  F0 --> F1
  F1 --> F2
  F2 --> F3
```

**3.2 Conferência de cada onda no código (existência do arquivo)**

| Onda | Arquivo conferido | Situação do arquivo | Estado registrado na memória (30/07/2026) |
|---|---|---|---|
| 1 Segurança | middleware/basicAuth.ts | existe | Completa |
| 1 Segurança | middleware/securityConfig.ts | existe | Completa |
| 2 Infraestrutura | lib/objectStorageS3.ts e lib/googleAuth.ts | existe / existe | Completa |
| 2 Infraestrutura | artifacts/api-worker/src/worker.ts | existe | Completa (hoje o arquivo tem pelo menos 5 tarefas agendadas, mais que as 4 da memória) |
| 3 Medição | lib/consumo.ts e routes/prova-de-valor.ts | existe / existe | Completa |
| 4 Licenciamento | middleware/moduleGuard.ts e routes/menu.ts | existe / existe | Completa |

Limite: existência de arquivo não prova que a onda funciona hoje. Eu não rodei os testes dessas ondas nesta sessão. Se o senhor quiser prova, faço a conferência onda por onda, uma de cada vez.


---

## 4. Codificação recente (15 a 20/12/2026)

**4.1 Linha do tempo pelo histórico do Git**

| Data | Bloco | O que entrou | Situação |
|---|---|---|---|
| 15 a 17/12 | Protético Pax (apresentação) e CORS | Tela de simulação "Protético Pax" (nada gravado) e liberação de origem para a prévia do PAXCARE no Lovable | SÓ NO CÓDIGO |
| 18/12 | Odonto 4D e Atlas | Motor Odonto 4D (serviço e 22 rotas), atlas de dentes, geometria, página STL 4 | SÓ NO CÓDIGO |
| 19/12 | MATRIX: reconstruir arcada | Botão "Reconstruir minha arcada", componentes e testes. Dois testes vermelhos de propósito: o motor devolve 14 de 16 peças (faltam 18, 28, 38 e 48) | SÓ NO CÓDIGO |
| 20/12 | Fotos clínicas odontológicas | Módulo de fotos (rotas, tela, 172 linhas de teste, teste de tela) | SÓ NO CÓDIGO |
| 20/12 | DentalWorks, Etapas 1 a 3 | Empresas fictícias, API por empresa, 9 seções, licença por módulo no servidor, atalhos no cockpit, espessura mínima, histórico do caso | VISTO HOJE |
| 20/12 | DentalWorks, Etapa 4, Passo 1 | Laboratório populado, caso Anderson, quantidade por ordem, cartões no celular. Aguardando seu aceite | VISTO HOJE |


---

## 5. Inteligência artificial: o que existe e o que falta

Resposta direta: as peças de IA existem espalhadas, mas "todas com todos os recursos" ainda não existe. A cascata de 3 IAs está desligada por uma ordem sua, e o passo das 3 IAs diferenciadas não começou.

**5.1 Organograma das IAs no servidor**

Em texto (árvore):

```text
Toda chamada de IA [SÓ NO CÓDIGO]: passa por requireAiTenant (guarda central, arquivo ai-central.ts)
├── Guarda e custo (AI Central) [SÓ NO CÓDIGO]: 18 arquivos passam pela guarda; destes, 11 gravam o custo no registro ai_usage_log
│   └── Cloudflare AI Gateway padaxor-central [SÓ NO CÓDIGO]: Criado em 30/07/2026. Na instância do CEO o tráfego não passa fisicamente por ele (limite documentado)
├── Provedores [SÓ NO CÓDIGO]: Anthropic (Claude), Gemini, OpenAI
├── Pipeline multi-IA de exames [SÓ NO CÓDIGO]: Gemini, depois Claude, depois OpenAI; une os resultados por nome. Padrão: só Gemini ligado
├── Cascata de atendimento (3 IAs) [TRAVADO POR ORDEM SUA]: sinapse exata, IA 1, IA 2, IA 3, fila de revisão humana. Modos: desligado ou sombra. Linhas de controle em DEV: 0 (nada ligado). Nenhum webhook a chama
├── Odonto 4D: revisão por IA real [SÓ NO CÓDIGO]: Só números fictícios de lente; nunca diagnóstico; mede modelo, tokens e tempo
└── 3 IAs diferenciadas (DentalWorks e MATRIX) [PENDENTE]: Pedido seu. NÃO começou
```

Em Mermaid:

```mermaid
flowchart TD
  N17["Toda chamada de IA<br/>passa por requireAiTenant (guarda central, arquivo ai-central.ts)"]
  N18["Guarda e custo (AI Central)<br/>18 arquivos passam pela guarda; destes, 11 gravam o custo no registro ai_usage_log"]
  N17 --> N18
  N19["Cloudflare AI Gateway padaxor-central<br/>Criado em 30/07/2026. Na instância do CEO o tráfego não passa fisicamente por ele (limite documentado)"]
  N18 --> N19
  N20["Provedores<br/>Anthropic (Claude), Gemini, OpenAI"]
  N17 --> N20
  N21["Pipeline multi-IA de exames<br/>Gemini, depois Claude, depois OpenAI; une os resultados por nome. Padrão: só Gemini ligado"]
  N17 --> N21
  N22["Cascata de atendimento (3 IAs)<br/>sinapse exata, IA 1, IA 2, IA 3, fila de revisão humana. Modos: desligado ou sombra. Linhas de controle em DEV: 0 (nada ligado). Nenhum webhook a chama"]
  N17 --> N22
  N23["Odonto 4D: revisão por IA real<br/>Só números fictícios de lente; nunca diagnóstico; mede modelo, tokens e tempo"]
  N17 --> N23
  N24["3 IAs diferenciadas (DentalWorks e MATRIX)<br/>Pedido seu. NÃO começou"]
  N17 --> N24
```

**5.2 Conferência dos recursos de IA**

| Recurso | Existe? | Observação verificada | Situação |
|---|---|---|---|
| Guarda central contra uso sem licença | Sim | 18 arquivos de código chamam a guarda | SÓ NO CÓDIGO |
| Registro de custo por empresa | Parcial | Arquivos que passam pela guarda mas NÃO gravam custo (pelo texto do código; preciso verificar cada um): lib/anamnese-tts.ts, lib/atendimento-aprendizado-whatsapp.ts, lib/atendimento-telegram-store.ts, lib/liberacao-automatica.ts, lib/telegram-aprendiz.ts, lib/telegram-interprete.ts, routes/whatsapp-inbound.ts | SÓ NO CÓDIGO |
| Cascata das 3 IAs | Sim, isolada | Só aceita os modos desligado e sombra; "ligado" é tratado como desligado de propósito | TRAVADO POR ORDEM SUA |
| Ligar a cascata ao WhatsApp e Telegram | Não | Sua ordem: só depois dos testes reais da Dayana e da Carlúcia | TRAVADO POR ORDEM SUA |
| IAs diferenciadas por função (DentalWorks e MATRIX) | Não | Item 4 da fila (seção 7) | PENDENTE |
| Chave do OpenRouter | Chave existe no cofre | Uso no código: preciso verificar | NÃO ENCONTRADO |

Sobre "não me importo com o valor": isso muda uma decisão sua anterior (cascata desligada até os testes reais). Eu não mudo decisão sua sem aviso. Por isso a pergunta no fim deste documento.


---

## 6. A parte do protético

**6.1 Os nomes (cada um é uma coisa diferente)**

| Nome | O que é | Onde aparece |
|---|---|---|
| Cara e Coroa | Modelo comercial dito pelo senhor em 15/12/2026. Cara = PAX Odonto do dentista (gera o arquivo STL). Coroa = PAX Odonto do protético (recebe os pedidos) | Conversa e especificação |
| Protético Pax | Tela de apresentação ao protético, só simulação local, nada gravado | Menu esquerdo, rota /protetico-pax |
| PAX PROTÉTICO | Primeiro nome do botão do segundo andar (20/12/2026) | Histórico; hoje é só nome técnico |
| PAX DentalWorks | NOME ATUAL do produto do laboratório. Vem do banco (rótulo produto_nome), editável por empresa | Botão "DENTALWORKS", menu lateral, cabeçalho |
| Categoria Protético | Tipo de empresa que ganha o segundo andar com 3 botões | Cadastro da empresa |
| Instituto Anderson (id 143) | Empresa laboratório FICTÍCIA de homologação | Área de trabalho do DentalWorks |
| Clínica Odontológica Aurora (id 144) | Clínica FICTÍCIA; não vê nada do laboratório (403) | Cadastro de empresas |
| Anderson M. | PACIENTE fictício (não é o Instituto Anderson) | Ordem OS 0008 |
| Chegada do Caso | Botão que registra um trabalho recebido da clínica | Segundo andar do cockpit |

**6.2 Fluxo da jornada de uma ordem (quantas ordens há hoje em cada etapa, laboratório 143, total 13)**

Em texto (organograma de fluxo, de cima para baixo):

```text
  1. Clínica (Cara)  [SÓ NO CÓDIGO]
      Gera o STL no PAX Odonto
      |
      v
  2. Chegada do Caso  [VISTO HOJE]
      Botão de recepção; grava na etapa Recebido
      |
      v
  3. Recebido  [VISTO HOJE]
      2 ordem(ns) hoje
      |
      v
  4. STL conferido  [VISTO HOJE]
      2 ordem(ns) hoje
      |
      v
  5. Ajuste e aprovação  [VISTO HOJE]
      1 ordem(ns) hoje
      |
      v
  6. Na fresadora  [VISTO HOJE]
      3 ordem(ns) hoje
      |
      v
  7. No forno  [VISTO HOJE]
      1 ordem(ns) hoje
      |
      v
  8. Bancada e maquiagem  [VISTO HOJE]
      2 ordem(ns) hoje
      |
      v
  9. Pronto para envio  [VISTO HOJE]
      2 ordem(ns) hoje
      |
      v
 10. Volta à clínica  [SÓ NO CÓDIGO]
      Envio da peça pronta
```

Em Mermaid (cole no Mermaid Live ou em um chat que renderize):

```mermaid
flowchart LR
  F0["1. Clínica (Cara)<br/>Gera o STL no PAX Odonto"]
  F1["2. Chegada do Caso<br/>Botão de recepção; grava na etapa Recebido"]
  F2["3. Recebido<br/>2 ordem(ns) hoje"]
  F3["4. STL conferido<br/>2 ordem(ns) hoje"]
  F4["5. Ajuste e aprovação<br/>1 ordem(ns) hoje"]
  F5["6. Na fresadora<br/>3 ordem(ns) hoje"]
  F6["7. No forno<br/>1 ordem(ns) hoje"]
  F7["8. Bancada e maquiagem<br/>2 ordem(ns) hoje"]
  F8["9. Pronto para envio<br/>2 ordem(ns) hoje"]
  F9["10. Volta à clínica<br/>Envio da peça pronta"]
  F0 --> F1
  F1 --> F2
  F2 --> F3
  F3 --> F4
  F4 --> F5
  F5 --> F6
  F6 --> F7
  F7 --> F8
  F8 --> F9
```

**6.3 Organograma da tela PAX DentalWorks (menu lateral e módulo exigido por cada seção)**

Em texto (árvore):

```text
PAX DentalWorks (produto) [VISTO HOJE]: Área de trabalho = empresa (Instituto Anderson). Em cada ordem: clínica de origem e paciente (referência autorizada)
├── Visão geral [VISTO HOJE]: módulo base: indicadores, esteira, ordens em destaque, equipamentos, estoque
├── Ordens de serviço [VISTO HOJE]: módulo base: lista com busca por paciente, clínica ou número
├── Caso e 3D [VISTO HOJE]: módulo base: ficha, esteira, histórico; abre o atlas de referência
├── Fresadora e Forno [VISTO HOJE]: módulo maquinas: status e ciclo registrados à mão
├── Estoque e compras [VISTO HOJE]: módulo estoque: mínimo, máximo, sugestão de reposição
├── Clínicas [VISTO HOJE]: módulo base: somas por clínica de origem
├── Financeiro [VISTO HOJE]: módulo financeiro: sem acesso, o servidor nem envia o valor (cadeado)
└── Módulos [VISTO HOJE]: módulo base: catálogo, atalhos do cockpit, espessura mínima
```

Em Mermaid:

```mermaid
flowchart TD
  N25["PAX DentalWorks (produto)<br/>Área de trabalho = empresa (Instituto Anderson). Em cada ordem: clínica de origem e paciente (referência autorizada)"]
  N26["Visão geral<br/>módulo base: indicadores, esteira, ordens em destaque, equipamentos, estoque"]
  N25 --> N26
  N27["Ordens de serviço<br/>módulo base: lista com busca por paciente, clínica ou número"]
  N25 --> N27
  N28["Caso e 3D<br/>módulo base: ficha, esteira, histórico; abre o atlas de referência"]
  N25 --> N28
  N29["Fresadora e Forno<br/>módulo maquinas: status e ciclo registrados à mão"]
  N25 --> N29
  N30["Estoque e compras<br/>módulo estoque: mínimo, máximo, sugestão de reposição"]
  N25 --> N30
  N31["Clínicas<br/>módulo base: somas por clínica de origem"]
  N25 --> N31
  N32["Financeiro<br/>módulo financeiro: sem acesso, o servidor nem envia o valor (cadeado)"]
  N25 --> N32
  N33["Módulos<br/>módulo base: catálogo, atalhos do cockpit, espessura mínima"]
  N25 --> N33
```

**6.4 Módulos do laboratório 143 hoje (8 no catálogo)**

| Módulo | Estado na assinatura |
|---|---|
| base | ativo |
| visualizador_3d | disponível (não contratado) |
| maquinas | ativo |
| estoque | ativo |
| financeiro | ativo |
| rede | disponível (não contratado) |
| inteligencia | disponível (não contratado) |
| odontograma_3d | ativo |

**6.5 Quem vê o quê (acesso)**

| Quem | O que acontece | Prova |
|---|---|---|
| CEO em prévia (escolhe o Instituto Anderson) | Lê tudo; não grava (403) | Teste de servidor real: 2 gravações diretas recusadas e banco intacto |
| Clínica Aurora (144) | Sem DentalWorks e sem dado do laboratório (403) | Teste de tela e de servidor |
| Perfil sem módulo Financeiro | Valores vêm nulos; a tela mostra cadeado | Teste de composição real |
| Outro laboratório | Não enxerga o Anderson | Teste de composição real |
| Usuário do laboratório (login normal) | Ainda NÃO existe em DEV: ações reais e preço editável dependem disso (Passo 2) | Pendente |

**6.6 Pronto e pendente no protético**

| Item | Situação |
|---|---|
| Tela populada, caso Anderson, somas que fecham, busca, celular em cartões | VISTO HOJE |
| Total das ordens do laboratório: R$ 12.430,00 em 5 clínicas de origem | VISTO HOJE |
| Preço editável e ações reais (avançar etapa, receber caso) com usuário do laboratório | PENDENTE |
| Visualizador STL, linha de término, medição de espessura, CAM, comunicação com máquina | PENDENTE |
| Baixa automática de estoque, custo por ordem, cobrança e nota fiscal | PENDENTE |
| Varredura completa de acessibilidade (axe): pacote não instalado | PENDENTE |


---

## 7. A fila daqui para frente (uma coisa por vez)

**7.1 Ordem combinada**

Em texto (organograma de fluxo, de cima para baixo):

```text
  1. Passo 1: laboratório populado  [VISTO HOJE]
      Pronto. Aguarda seu aceite
      |
      v
  2. Passo 2: preço editável e usuário do laboratório  [PENDENTE]
      Não começou
      |
      v
  3. MATRIX da arcada  [PENDENTE]
      Provar recuperação da linha gengival; 14 de 16 peças hoje
      |
      v
  4. 3 IAs diferenciadas  [PENDENTE]
      Não começou
      |
      v
  5. Separar impedimentos  [PENDENTE]
      Não começou
      |
      v
  6. Nenhuma liberação clínica  [TRAVADO POR ORDEM SUA]
      Regra fixa até validação humana
```

Em Mermaid (cole no Mermaid Live ou em um chat que renderize):

```mermaid
flowchart LR
  F0["1. Passo 1: laboratório populado<br/>Pronto. Aguarda seu aceite"]
  F1["2. Passo 2: preço editável e usuário do laboratório<br/>Não começou"]
  F2["3. MATRIX da arcada<br/>Provar recuperação da linha gengival; 14 de 16 peças hoje"]
  F3["4. 3 IAs diferenciadas<br/>Não começou"]
  F4["5. Separar impedimentos<br/>Não começou"]
  F5["6. Nenhuma liberação clínica<br/>Regra fixa até validação humana"]
  F0 --> F1
  F1 --> F2
  F2 --> F3
  F3 --> F4
  F4 --> F5
```


---

## 8. O que NÃO foi provado

**8.1 Limites desta leitura**

| # | Limite |
|---|---|
| 8.1 | Odonto 4D, Atlas, fotos clínicas e as 4 ondas: confirmei que os arquivos existem e li o histórico do Git; não reexecutei os testes deles hoje. |
| 8.2 | Os testes do DentalWorks usam um token do dono criado só para o teste, não um login normal de usuário do laboratório. |
| 8.3 | "Quatro REST APIs" e "dois ULP": não consegui ligar esses nomes a nada no projeto. |
| 8.4 | Nenhum dado real foi usado; nada foi publicado; nenhum push ao GitHub. |


---

## 9. Glossário rápido

**9.1 Siglas e palavras usadas neste documento**

| Termo | Significa em palavras simples |
|---|---|
| REST API | Porta pela qual a tela pede ou envia dados ao servidor, por endereços como /api/protetico/panorama |
| PDF e MD | PDF = arquivo para ler e baixar. MD (Markdown) = texto simples que dá para colar em qualquer chat |
| STL | Arquivo de malha 3D usado para fabricar peças (aqui, o escaneamento da boca) |
| FDI | Numeração internacional dos dentes (11, 21, 36...) |
| CAM | Programa que gera o caminho que a máquina fresadora percorre |
| IA e LLM | Inteligência artificial; LLM = modelo de linguagem (Claude, Gemini, OpenAI) |
| Guarda (guard) | Trava que impede uma chamada de IA sem licença |
| Cascata e sinapse | Cascata = sequência de respostas (regra exata, depois IA 1, 2 e 3). Sinapse = pergunta e resposta aprovadas |
| Teste de tela (e2e) | Robô que abre a tela de verdade e confere o que aparece |
| PASS e FAIL | Passou e falhou |
| Tenant | Empresa ou clínica isolada das outras (separação por empresa_id) |


---

## 10. Decisão pendente (uma por vez)

Faltam o seu aceite do Passo 1 e a posição das IAs na fila. A pergunta está na mensagem de entrega.

RESUMO EM 1 LINHA: o DentalWorks (Passo 1) está pronto e testado, as IAs com todos os recursos ainda não foram feitas, e "quatro REST APIs" e "dois ULP" não existem no projeto com esses nomes.
