// Gera o blueprint do projeto (PDF + Markdown) a partir de UMA fonte só, para os dois arquivos não divergirem.
// Só LÊ o repositório e o banco de desenvolvimento. Não altera nada do produto.
//   CHROMIUM_PATH=<caminho do chromium> node scripts/blueprint/gerar-blueprint-20261220.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const RAIZ = process.cwd();
const SAIDA = "docs/blueprints";
const NOME = "blueprint-projeto-20-12-2026";
const SRV = "artifacts/api-server/src";

// ---------- fatos lidos ao vivo ----------
const psql = (q) => execFileSync("psql", [process.env.DATABASE_URL, "-At", "-F", "|", "-c", q], { encoding: "utf8" }).trim();
const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
const arquivos = (dir, ext = ".ts") => {
  const fora = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) fora.push(...arquivos(p, ext));
    else if (nome.endsWith(ext) && !/\.test\.tsx?$/.test(nome)) fora.push(p);
  }
  return fora;
};
const contar = (arq, re) => (readFileSync(arq, "utf8").match(re) ?? []).length;
const REGEX_ROTA = /router\.(get|post|put|patch|delete)\(/g;

const rotasArq = arquivos(`${SRV}/routes`);
const libArq = arquivos(`${SRV}/lib`);
const rotasDe = (f) => contar(`${SRV}/routes/${f}`, REGEX_ROTA);
const totalRotas = rotasArq.reduce((a, f) => a + contar(f, REGEX_ROTA), 0);
const todos = arquivos(SRV);
const comGuard = todos.filter((f) => /requireAiTenant\(/.test(readFileSync(f, "utf8")) && !f.endsWith("lib/ai-central.ts"));
const comLedger = new Set(todos.filter((f) => /logAiUsage\(/.test(readFileSync(f, "utf8"))));
const guardSemLedger = comGuard.filter((f) => !comLedger.has(f)).map((f) => f.replace(`${SRV}/`, ""));
const existe = (p) => (existsSync(p) ? "existe" : "NÃO ENCONTRADO");

const etapas = psql("SELECT e.ordem, e.rotulo, count(c.id) FROM protetico_etapas e LEFT JOIN protetico_casos c ON c.empresa_id=e.empresa_id AND c.etapa_ordem=e.ordem WHERE e.empresa_id=143 AND e.ativa GROUP BY e.ordem, e.rotulo ORDER BY e.ordem")
  .split("\n").map((l) => l.split("|"));
const nCasos = Number(psql("SELECT count(*) FROM protetico_casos WHERE empresa_id=143"));
const nClinicas = Number(psql("SELECT count(DISTINCT clinica_origem_nome) FROM protetico_casos WHERE empresa_id=143"));
const totalCentavos = Number(psql("SELECT coalesce(sum(valor_centavos),0) FROM protetico_casos WHERE empresa_id=143"));
const nTabelas = Number(psql("SELECT count(*) FROM information_schema.tables WHERE table_name LIKE 'protetico\\_%'"));
const modulos = psql("SELECT chave, estado FROM protetico_modulos WHERE empresa_id=143 ORDER BY ordem").split("\n").map((l) => l.split("|"));
const nControle = Number(psql("SELECT count(*) FROM atendimento_controle"));
const reais = (c) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100).replace(/\u00A0/g, " ");
const HEAD = git("rev-parse", "--short", "HEAD");
const RAMO = git("rev-parse", "--abbrev-ref", "HEAD");

// ---------- modelo do documento ----------
const ESTADOS = {
  ok: ["VISTO HOJE", "Executado nesta sessão, com prova (teste ou consulta ao banco)."],
  cod: ["SÓ NO CÓDIGO", "O arquivo existe; eu não executei o teste hoje."],
  pend: ["PENDENTE", "Não foi feito ainda."],
  ord: ["TRAVADO POR ORDEM SUA", "Existe, mas está desligado porque o senhor mandou."],
  nao: ["NÃO ENCONTRADO", "Procurei no projeto e não achei."],
};
const S = (k) => ({ estado: k });
const rotuloCel = (c) => (c && typeof c === "object" ? (c.estado === "neu" ? "" : ESTADOS[c.estado][0]) : String(c));
const B = [];
const h1 = (texto) => B.push({ t: "h1", texto });
const h2 = (texto) => B.push({ t: "h2", texto });
const p = (texto) => B.push({ t: "p", texto });
const tabela = (titulo, cab, linhas, larg) => B.push({ t: "tabela", titulo, cab, linhas, larg });
const fluxo = (titulo, itens, porLinha = 5) => B.push({ t: "fluxo", titulo, itens, porLinha });
const arvore = (titulo, raiz) => B.push({ t: "arvore", titulo, raiz });

// ---------- CONTEÚDO ----------
h1("Blueprint do projeto: o que foi feito, o que só existe no código e o que falta");
p(`Para o Dr. Caio. Data: 20/12/2026. Ramo ${RAMO}. Última entrega da Etapa 4, Passo 1 (DentalWorks): 3dd648e4. Este documento só LÊ o projeto: nada foi alterado, publicado ou enviado ao GitHub.`);
tabela("Legenda: como ler as cores e os rótulos", ["Rótulo", "Significa"], Object.keys(ESTADOS).map((k) => [S(k), ESTADOS[k][1]]), [30, 70]);

h2("1. Conclusão primeiro");
p("O Passo 1 do DentalWorks (laboratório de prótese) está pronto e testado. As IAs com todos os recursos NÃO estão prontas. Dois termos do seu pedido não existem no projeto com esses nomes.");
tabela("1.1 Suas perguntas e as respostas verificadas", ["#", "Pergunta", "Resposta verificada", "Situação"], [
  ["1", "As quatro REST APIs foram feitas? (REST API = porta pela qual a tela pede ou envia dados ao servidor)",
    `Não existe uma lista chamada "quatro REST APIs". O servidor tem ${rotasArq.length} arquivos de rotas e pelo menos ${totalRotas.toLocaleString("pt-BR")} rotas (contagem pelo texto do código). O mais parecido com "quatro" são as 4 ondas de implantação (seção 3): os arquivos de cada onda existem. Se o senhor falava de outra coisa (por exemplo, quatro integrações externas), diga qual.`, S("cod")],
  ["2", "Os dois ULP?", 'A sigla "ULP" não aparece em nenhum arquivo do projeto. Preciso verificar com o senhor o que ela quer dizer.', S("nao")],
  ["3", "A parte da codificação foi feita?", "Sim, a do DentalWorks, Passo 1: 13 ordens, 5 clínicas parceiras fictícias, caso Anderson (4 lentes x R$ 650,00 = R$ 2.600,00). Testes de tela: 27 de 27 PASS. Testes de servidor: 45 de 45 PASS. Compilação sem erro.", S("ok")],
  ["4", "As IAs foram colocadas com todos os recursos, sem olhar o custo?", "Não. A cascata de 3 IAs existe, mas está desligada por ordem sua (só liga depois dos testes reais da Dayana e da Carlúcia). O passo \"3 IAs diferenciadas\" não começou: está depois do MATRIX na fila.", S("pend")],
  ["5", "Qual é o nome da parte do protético?", 'PAX DentalWorks (botão "DENTALWORKS", categoria Protético). Antes se chamou PAX PROTÉTICO. O modelo comercial se chama "Cara e Coroa" (seção 6).', S("ok")],
], [4, 22, 56, 18]);

h2("2. Mapa geral do projeto (organograma)");
arvore("2.1 Organograma do projeto: quem fica onde", {
  nome: "Projeto PaxMed / Padcon Conect (pasta única, \"monorepo\")", nota: "um repositório com vários programas", filhos: [
    { nome: "artifacts/padcom", nota: "As TELAS (front-end): cockpit do cliente, painéis, Odonto, DentalWorks", estado: "neu", filhos: [
      { nome: "cockpit-cliente/odonto/protetico", nota: "Tela do PAX DentalWorks (9 seções)", estado: "ok" },
      { nome: "cockpit-cliente/odonto/matrix", nota: "MATRIX: reconstruir arcada", estado: "cod" },
      { nome: "cockpit-cliente/odonto/fotos", nota: "Fotos clínicas odontológicas", estado: "cod" },
    ] },
    { nome: "artifacts/api-server", nota: `O SERVIDOR (back-end): ${rotasArq.length} arquivos de rotas, ${libArq.length} arquivos de apoio`, estado: "neu", filhos: [
      { nome: "middleware/", nota: "Segurança: basicAuth, securityConfig, moduleGuard", estado: "cod" },
      { nome: `routes/protetico.ts (${rotasDe("protetico.ts")} rotas)`, nota: "DentalWorks", estado: "ok" },
      { nome: `routes/odonto.ts (${rotasDe("odonto.ts")}) e odonto4d.ts (${rotasDe("odonto4d.ts")})`, nota: "PAX Odonto e Odonto 4D", estado: "cod" },
      { nome: "lib/ai-central.ts e cascata", nota: "Guarda das IAs e cascata de atendimento", estado: "ord" },
    ] },
    { nome: "artifacts/api-worker", nota: "Tarefas agendadas (lembretes, Drive, Telegram, Asaas, cadência)", estado: "cod" },
    { nome: "artifacts/parxis-site", nota: "Site institucional PARXIS", estado: "cod" },
    { nome: "artifacts/vitrine-demo", nota: "Vitrine pública de demonstração", estado: "cod" },
    { nome: "artifacts/mockup-sandbox", nota: "Prévia de componentes (canvas)", estado: "cod" },
    { nome: "lib/", nota: "Peças compartilhadas: banco (db), contratos da API (api-spec, api-zod), integrações de IA", estado: "cod" },
    { nome: "Fora do código", nota: "Banco PostgreSQL; Cloudflare AI Gateway; provedores de IA; Asaas; ZapSign; Twilio; WhatsApp (Evolution); Telegram; Google Drive, Agenda e Gmail; Slack", estado: "cod" },
  ],
});

h2("3. As quatro ondas de implantação (o mais parecido com \"quatro\")");
fluxo("3.1 Fluxo das ondas (cada uma depende da anterior)", [
  { nome: "Onda 1: Segurança", nota: "Senha do servidor, CORS (quem pode chamar), limite de pedidos", estado: "cod" },
  { nome: "Onda 2: Infraestrutura", nota: "Armazenamento e Google por configuração; tarefas agendadas no api-worker", estado: "cod" },
  { nome: "Onda 3: Medição", nota: "Registro de consumo e tela Prova de Valor", estado: "cod" },
  { nome: "Onda 4: Licenciamento", nota: "Menu e rotas só dos módulos ativos da empresa", estado: "cod" },
], 4);
tabela("3.2 Conferência de cada onda no código (existência do arquivo)", ["Onda", "Arquivo conferido", "Situação do arquivo", "Estado registrado na memória (30/07/2026)"], [
  ["1 Segurança", "middleware/basicAuth.ts", existe(`${SRV}/middleware/basicAuth.ts`), "Completa"],
  ["1 Segurança", "middleware/securityConfig.ts", existe(`${SRV}/middleware/securityConfig.ts`), "Completa"],
  ["2 Infraestrutura", "lib/objectStorageS3.ts e lib/googleAuth.ts", `${existe(`${SRV}/lib/objectStorageS3.ts`)} / ${existe(`${SRV}/lib/googleAuth.ts`)}`, "Completa"],
  ["2 Infraestrutura", "artifacts/api-worker/src/worker.ts", existe("artifacts/api-worker/src/worker.ts"), "Completa (hoje o arquivo tem pelo menos 5 tarefas agendadas, mais que as 4 da memória)"],
  ["3 Medição", "lib/consumo.ts e routes/prova-de-valor.ts", `${existe(`${SRV}/lib/consumo.ts`)} / ${existe(`${SRV}/routes/prova-de-valor.ts`)}`, "Completa"],
  ["4 Licenciamento", "middleware/moduleGuard.ts e routes/menu.ts", `${existe(`${SRV}/middleware/moduleGuard.ts`)} / ${existe(`${SRV}/routes/menu.ts`)}`, "Completa"],
], [14, 32, 24, 30]);
p("Limite: existência de arquivo não prova que a onda funciona hoje. Eu não rodei os testes dessas ondas nesta sessão. Se o senhor quiser prova, faço a conferência onda por onda, uma de cada vez.");

h2("4. Codificação recente (15 a 20/12/2026)");
tabela("4.1 Linha do tempo pelo histórico do Git", ["Data", "Bloco", "O que entrou", "Situação"], [
  ["15 a 17/12", "Protético Pax (apresentação) e CORS", "Tela de simulação \"Protético Pax\" (nada gravado) e liberação de origem para a prévia do PAXCARE no Lovable", S("cod")],
  ["18/12", "Odonto 4D e Atlas", "Motor Odonto 4D (serviço e 22 rotas), atlas de dentes, geometria, página STL 4", S("cod")],
  ["19/12", "MATRIX: reconstruir arcada", "Botão \"Reconstruir minha arcada\", componentes e testes. Dois testes vermelhos de propósito: o motor devolve 14 de 16 peças (faltam 18, 28, 38 e 48)", S("cod")],
  ["20/12", "Fotos clínicas odontológicas", "Módulo de fotos (rotas, tela, 172 linhas de teste, teste de tela)", S("cod")],
  ["20/12", "DentalWorks, Etapas 1 a 3", "Empresas fictícias, API por empresa, 9 seções, licença por módulo no servidor, atalhos no cockpit, espessura mínima, histórico do caso", S("ok")],
  ["20/12", "DentalWorks, Etapa 4, Passo 1", "Laboratório populado, caso Anderson, quantidade por ordem, cartões no celular. Aguardando seu aceite", S("ok")],
], [10, 22, 53, 15]);

h2("5. Inteligência artificial: o que existe e o que falta");
p("Resposta direta: as peças de IA existem espalhadas, mas \"todas com todos os recursos\" ainda não existe. A cascata de 3 IAs está desligada por uma ordem sua, e o passo das 3 IAs diferenciadas não começou.");
arvore("5.1 Organograma das IAs no servidor", {
  nome: "Toda chamada de IA", nota: "passa por requireAiTenant (guarda central, arquivo ai-central.ts)", estado: "cod", filhos: [
    { nome: "Guarda e custo (AI Central)", nota: `${comGuard.length} arquivos passam pela guarda; destes, ${comGuard.length - guardSemLedger.length} gravam o custo no registro ai_usage_log`, estado: "cod", filhos: [
      { nome: "Cloudflare AI Gateway padaxor-central", nota: "Criado em 30/07/2026. Na instância do CEO o tráfego não passa fisicamente por ele (limite documentado)", estado: "cod" },
    ] },
    { nome: "Provedores", nota: "Anthropic (Claude), Gemini, OpenAI", estado: "cod" },
    { nome: "Pipeline multi-IA de exames", nota: "Gemini, depois Claude, depois OpenAI; une os resultados por nome. Padrão: só Gemini ligado", estado: "cod" },
    { nome: "Cascata de atendimento (3 IAs)", nota: `sinapse exata, IA 1, IA 2, IA 3, fila de revisão humana. Modos: desligado ou sombra. Linhas de controle em DEV: ${nControle} (nada ligado). Nenhum webhook a chama`, estado: "ord" },
    { nome: "Odonto 4D: revisão por IA real", nota: "Só números fictícios de lente; nunca diagnóstico; mede modelo, tokens e tempo", estado: "cod" },
    { nome: "3 IAs diferenciadas (DentalWorks e MATRIX)", nota: "Pedido seu. NÃO começou", estado: "pend" },
  ],
});
tabela("5.2 Conferência dos recursos de IA", ["Recurso", "Existe?", "Observação verificada", "Situação"], [
  ["Guarda central contra uso sem licença", "Sim", `${comGuard.length} arquivos de código chamam a guarda`, S("cod")],
  ["Registro de custo por empresa", "Parcial", `Arquivos que passam pela guarda mas NÃO gravam custo (pelo texto do código; preciso verificar cada um): ${guardSemLedger.join(", ") || "nenhum"}`, S("cod")],
  ["Cascata das 3 IAs", "Sim, isolada", "Só aceita os modos desligado e sombra; \"ligado\" é tratado como desligado de propósito", S("ord")],
  ["Ligar a cascata ao WhatsApp e Telegram", "Não", "Sua ordem: só depois dos testes reais da Dayana e da Carlúcia", S("ord")],
  ["IAs diferenciadas por função (DentalWorks e MATRIX)", "Não", "Item 4 da fila (seção 7)", S("pend")],
  ["Chave do OpenRouter", "Chave existe no cofre", "Uso no código: preciso verificar", S("nao")],
], [24, 12, 42, 22]);
p("Sobre \"não me importo com o valor\": isso muda uma decisão sua anterior (cascata desligada até os testes reais). Eu não mudo decisão sua sem aviso. Por isso a pergunta no fim deste documento.");

h2("6. A parte do protético");
tabela("6.1 Os nomes (cada um é uma coisa diferente)", ["Nome", "O que é", "Onde aparece"], [
  ["Cara e Coroa", "Modelo comercial dito pelo senhor em 15/12/2026. Cara = PAX Odonto do dentista (gera o arquivo STL). Coroa = PAX Odonto do protético (recebe os pedidos)", "Conversa e especificação"],
  ["Protético Pax", "Tela de apresentação ao protético, só simulação local, nada gravado", "Menu esquerdo, rota /protetico-pax"],
  ["PAX PROTÉTICO", "Primeiro nome do botão do segundo andar (20/12/2026)", "Histórico; hoje é só nome técnico"],
  ["PAX DentalWorks", "NOME ATUAL do produto do laboratório. Vem do banco (rótulo produto_nome), editável por empresa", "Botão \"DENTALWORKS\", menu lateral, cabeçalho"],
  ["Categoria Protético", "Tipo de empresa que ganha o segundo andar com 3 botões", "Cadastro da empresa"],
  ["Instituto Anderson (id 143)", "Empresa laboratório FICTÍCIA de homologação", "Área de trabalho do DentalWorks"],
  ["Clínica Odontológica Aurora (id 144)", "Clínica FICTÍCIA; não vê nada do laboratório (403)", "Cadastro de empresas"],
  ["Anderson M.", "PACIENTE fictício (não é o Instituto Anderson)", "Ordem OS 0008"],
  ["Chegada do Caso", "Botão que registra um trabalho recebido da clínica", "Segundo andar do cockpit"],
], [24, 52, 24]);
fluxo(`6.2 Fluxo da jornada de uma ordem (quantas ordens há hoje em cada etapa, laboratório 143, total ${nCasos})`, [
  { nome: "Clínica (Cara)", nota: "Gera o STL no PAX Odonto", estado: "cod" },
  { nome: "Chegada do Caso", nota: "Botão de recepção; grava na etapa Recebido", estado: "ok" },
  ...etapas.map(([ordem, rotulo, qtd]) => ({ nome: rotulo, nota: `${qtd} ordem(ns) hoje`, estado: "ok" })),
  { nome: "Volta à clínica", nota: "Envio da peça pronta", estado: "cod" },
], 5);
arvore("6.3 Organograma da tela PAX DentalWorks (menu lateral e módulo exigido por cada seção)", {
  nome: "PAX DentalWorks (produto)", nota: "Área de trabalho = empresa (Instituto Anderson). Em cada ordem: clínica de origem e paciente (referência autorizada)", estado: "ok", filhos: [
    { nome: "Visão geral", nota: "módulo base: indicadores, esteira, ordens em destaque, equipamentos, estoque", estado: "ok" },
    { nome: "Ordens de serviço", nota: "módulo base: lista com busca por paciente, clínica ou número", estado: "ok" },
    { nome: "Caso e 3D", nota: "módulo base: ficha, esteira, histórico; abre o atlas de referência", estado: "ok" },
    { nome: "Fresadora e Forno", nota: "módulo maquinas: status e ciclo registrados à mão", estado: "ok" },
    { nome: "Estoque e compras", nota: "módulo estoque: mínimo, máximo, sugestão de reposição", estado: "ok" },
    { nome: "Clínicas", nota: "módulo base: somas por clínica de origem", estado: "ok" },
    { nome: "Financeiro", nota: "módulo financeiro: sem acesso, o servidor nem envia o valor (cadeado)", estado: "ok" },
    { nome: "Módulos", nota: "módulo base: catálogo, atalhos do cockpit, espessura mínima", estado: "ok" },
  ],
});
tabela(`6.4 Módulos do laboratório 143 hoje (${modulos.length} no catálogo)`, ["Módulo", "Estado na assinatura"], modulos.map(([c, e]) => [c, e === "ativo" ? "ativo" : "disponível (não contratado)"]), [40, 60]);
tabela("6.5 Quem vê o quê (acesso)", ["Quem", "O que acontece", "Prova"], [
  ["CEO em prévia (escolhe o Instituto Anderson)", "Lê tudo; não grava (403)", "Teste de servidor real: 2 gravações diretas recusadas e banco intacto"],
  ["Clínica Aurora (144)", "Sem DentalWorks e sem dado do laboratório (403)", "Teste de tela e de servidor"],
  ["Perfil sem módulo Financeiro", "Valores vêm nulos; a tela mostra cadeado", "Teste de composição real"],
  ["Outro laboratório", "Não enxerga o Anderson", "Teste de composição real"],
  ["Usuário do laboratório (login normal)", "Ainda NÃO existe em DEV: ações reais e preço editável dependem disso (Passo 2)", "Pendente"],
], [30, 40, 30]);
tabela("6.6 Pronto e pendente no protético", ["Item", "Situação"], [
  ["Tela populada, caso Anderson, somas que fecham, busca, celular em cartões", S("ok")],
  [`Total das ordens do laboratório: ${reais(totalCentavos)} em ${nClinicas} clínicas de origem`, S("ok")],
  ["Preço editável e ações reais (avançar etapa, receber caso) com usuário do laboratório", S("pend")],
  ["Visualizador STL, linha de término, medição de espessura, CAM, comunicação com máquina", S("pend")],
  ["Baixa automática de estoque, custo por ordem, cobrança e nota fiscal", S("pend")],
  ["Varredura completa de acessibilidade (axe): pacote não instalado", S("pend")],
], [80, 20]);

h2("7. A fila daqui para frente (uma coisa por vez)");
fluxo("7.1 Ordem combinada", [
  { nome: "Passo 1: laboratório populado", nota: "Pronto. Aguarda seu aceite", estado: "ok" },
  { nome: "Passo 2: preço editável e usuário do laboratório", nota: "Não começou", estado: "pend" },
  { nome: "MATRIX da arcada", nota: "Provar recuperação da linha gengival; 14 de 16 peças hoje", estado: "pend" },
  { nome: "3 IAs diferenciadas", nota: "Não começou", estado: "pend" },
  { nome: "Separar impedimentos", nota: "Não começou", estado: "pend" },
  { nome: "Nenhuma liberação clínica", nota: "Regra fixa até validação humana", estado: "ord" },
], 3);

h2("8. O que NÃO foi provado");
tabela("8.1 Limites desta leitura", ["#", "Limite"], [
  ["8.1", "Odonto 4D, Atlas, fotos clínicas e as 4 ondas: confirmei que os arquivos existem e li o histórico do Git; não reexecutei os testes deles hoje."],
  ["8.2", "Os testes do DentalWorks usam um token do dono criado só para o teste, não um login normal de usuário do laboratório."],
  ["8.3", "\"Quatro REST APIs\" e \"dois ULP\": não consegui ligar esses nomes a nada no projeto."],
  ["8.4", "Nenhum dado real foi usado; nada foi publicado; nenhum push ao GitHub."],
], [8, 92]);

h2("9. Glossário rápido");
tabela("9.1 Siglas e palavras usadas neste documento", ["Termo", "Significa em palavras simples"], [
  ["REST API", "Porta pela qual a tela pede ou envia dados ao servidor, por endereços como /api/protetico/panorama"],
  ["PDF e MD", "PDF = arquivo para ler e baixar. MD (Markdown) = texto simples que dá para colar em qualquer chat"],
  ["STL", "Arquivo de malha 3D usado para fabricar peças (aqui, o escaneamento da boca)"],
  ["FDI", "Numeração internacional dos dentes (11, 21, 36...)"],
  ["CAM", "Programa que gera o caminho que a máquina fresadora percorre"],
  ["IA e LLM", "Inteligência artificial; LLM = modelo de linguagem (Claude, Gemini, OpenAI)"],
  ["Guarda (guard)", "Trava que impede uma chamada de IA sem licença"],
  ["Cascata e sinapse", "Cascata = sequência de respostas (regra exata, depois IA 1, 2 e 3). Sinapse = pergunta e resposta aprovadas"],
  ["Teste de tela (e2e)", "Robô que abre a tela de verdade e confere o que aparece"],
  ["PASS e FAIL", "Passou e falhou"],
  ["Tenant", "Empresa ou clínica isolada das outras (separação por empresa_id)"],
], [22, 78]);

h2("10. Decisão pendente (uma por vez)");
p("Faltam o seu aceite do Passo 1 e a posição das IAs na fila. A pergunta está na mensagem de entrega.");
p("RESUMO EM 1 LINHA: o DentalWorks (Passo 1) está pronto e testado, as IAs com todos os recursos ainda não foram feitas, e \"quatro REST APIs\" e \"dois ULP\" não existem no projeto com esses nomes.");

// ---------- renderização: Markdown ----------
const mdCel = (c) => rotuloCel(c).replace(/\|/g, "\\|").replace(/\n/g, " ");
const idMer = (() => { let n = 0; return () => `N${++n}`; })();
const asc = {
  tabela: (b) => `**${b.titulo}**\n\n| ${b.cab.join(" | ")} |\n|${b.cab.map(() => "---").join("|")}|\n${b.linhas.map((l) => `| ${l.map(mdCel).join(" | ")} |`).join("\n")}\n`,
  fluxo: (b) => {
    const linhas = b.itens.map((it, i) => ` ${String(i + 1).padStart(2, " ")}. ${it.nome}  [${rotuloCel(S(it.estado))}]\n      ${it.nota}`);
    const art = linhas.join("\n      |\n      v\n");
    const mer = ["flowchart LR", ...b.itens.map((it, i) => { const id = `F${i}`; return `  ${id}["${(i + 1)}. ${it.nome.replace(/"/g, "'")}<br/>${it.nota.replace(/"/g, "'")}"]`; }),
      ...b.itens.slice(1).map((_, i) => `  F${i} --> F${i + 1}`)].join("\n");
    return `**${b.titulo}**\n\nEm texto (organograma de fluxo, de cima para baixo):\n\n\`\`\`text\n${art}\n\`\`\`\n\nEm Mermaid (cole no Mermaid Live ou em um chat que renderize):\n\n\`\`\`mermaid\n${mer}\n\`\`\`\n`;
  },
  arvore: (b) => {
    const linhas = [];
    const desce = (n, prefixo, ultimo, raiz) => {
      const marca = raiz ? "" : ultimo ? "└── " : "├── ";
      linhas.push(`${prefixo}${marca}${n.nome}${n.estado && n.estado !== "neu" ? ` [${rotuloCel(S(n.estado))}]` : ""}${n.nota ? `: ${n.nota}` : ""}`);
      const novo = raiz ? "" : prefixo + (ultimo ? "    " : "│   ");
      (n.filhos ?? []).forEach((f, i, a) => desce(f, novo, i === a.length - 1, false));
    };
    desce(b.raiz, "", true, true);
    const mer = ["flowchart TD"]; const ids = new Map();
    const reg = (n, pai) => { const id = idMer(); ids.set(n, id); mer.push(`  ${id}["${n.nome.replace(/"/g, "'")}${n.nota ? `<br/>${n.nota.replace(/"/g, "'")}` : ""}"]`); if (pai) mer.push(`  ${pai} --> ${id}`); (n.filhos ?? []).forEach((f) => reg(f, id)); };
    reg(b.raiz, null);
    return `**${b.titulo}**\n\nEm texto (árvore):\n\n\`\`\`text\n${linhas.join("\n")}\n\`\`\`\n\nEm Mermaid:\n\n\`\`\`mermaid\n${mer.join("\n")}\n\`\`\`\n`;
  },
};
const md = B.map((b) => (b.t === "h1" ? `# ${b.texto}\n` : b.t === "h2" ? `\n---\n\n## ${b.texto}\n` : b.t === "p" ? `${b.texto}\n` : asc[b.t](b))).join("\n");

// ---------- renderização: HTML (PDF) ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const selo = (k) => (k === "neu" ? "" : `<span class="selo s-${k}">${esc(ESTADOS[k][0])}</span>`);
const htmlCel = (c) => (c && typeof c === "object" ? selo(c.estado) : esc(c));
const noHtml = (n) => `<span class="n ${n.estado ? `e-${n.estado}` : "e-raiz"}"><b>${esc(n.nome)}</b>${n.nota ? `<small>${esc(n.nota)}</small>` : ""}${n.estado ? selo(n.estado) : ""}</span>`;
const liHtml = (n) => `<li>${noHtml(n)}${(n.filhos ?? []).length ? `<ul>${n.filhos.map(liHtml).join("")}</ul>` : ""}</li>`;
const arvoreHtml = (n) => `<div class="tree"><div class="rt">${noHtml(n)}</div>${(n.filhos ?? []).length ? `<ul>${n.filhos.map(liHtml).join("")}</ul>` : ""}</div>`;
const fluxoHtml = (b) => {
  const linhas = [];
  for (let i = 0; i < b.itens.length; i += b.porLinha) linhas.push(b.itens.slice(i, i + b.porLinha));
  return linhas.map((l, li) => `<div class="fl">${l.map((it, i) => `${i ? '<span class="seta">&#10132;</span>' : ""}<div class="cx e-${it.estado}"><b>${li * b.porLinha + i + 1}. ${esc(it.nome)}</b><small>${esc(it.nota)}</small>${selo(it.estado)}</div>`).join("")}</div>${li < linhas.length - 1 ? '<div class="cont">&#9660; continua na linha de baixo</div>' : ""}`).join("");
};
const tabelaHtml = (b) => `<div class="blk"><div class="tt">${esc(b.titulo)}</div><table>${b.larg ? `<colgroup>${b.larg.map((w) => `<col style="width:${w}%">`).join("")}</colgroup>` : ""}<thead><tr>${b.cab.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${b.linhas.map((l) => `<tr>${l.map((c) => `<td>${htmlCel(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const corpo = B.map((b) => {
  if (b.t === "h1") return `<h1>${esc(b.texto)}</h1>`;
  if (b.t === "h2") return `<h2>${esc(b.texto)}</h2>`;
  if (b.t === "p") return `<p class="${b.texto.startsWith("RESUMO") ? "resumo" : ""}">${esc(b.texto)}</p>`;
  if (b.t === "tabela") return tabelaHtml(b);
  if (b.t === "fluxo") return `<div class="blk"><div class="tt">${esc(b.titulo)}</div>${fluxoHtml(b)}</div>`;
  return `<div class="blk"><div class="tt">${esc(b.titulo)}</div>${arvoreHtml(b.raiz)}</div>`;
}).join("\n");

const css = `
*{box-sizing:border-box}body{font-family:"DejaVu Sans",Arial,sans-serif;color:#13213b;font-size:10.4pt;line-height:1.4;margin:0}
h1{font-size:19pt;margin:0 0 4px;color:#13213b;border-bottom:3px solid #b08a3e;padding-bottom:6px}
h2{font-size:14pt;margin:18px 0 8px;padding:6px 10px;background:#13213b;color:#f1e7cf;break-after:avoid}
h2+p{break-after:avoid}
p{margin:5px 0 8px}.resumo{font-weight:700;border-left:4px solid #b08a3e;padding:6px 10px;background:#faf6ea}
.blk{margin:8px 0 12px;break-inside:avoid}.tt{font-weight:700;font-size:10.6pt;break-after:avoid;margin:0 0 4px;color:#13213b}
table{border-collapse:collapse;width:100%;table-layout:fixed}
th,td{border:1px solid #13213b;padding:5px 8px;font-size:9.8pt;text-align:left;vertical-align:top;overflow-wrap:anywhere}
th{background:#f1e7cf;font-weight:700}tbody tr:nth-child(even) td{background:#fbf9f2}
.selo{display:inline-block;border-radius:3px;padding:1px 6px;font-size:7.9pt;font-weight:700;letter-spacing:.03em;border:1px solid;white-space:nowrap}
.s-ok{background:#e3f2e1;color:#1f6b2a;border-color:#7fb685}.s-cod{background:#fff1cf;color:#7a5a00;border-color:#d9b24a}
.s-pend{background:#f8e0dd;color:#9a2b1f;border-color:#d98f86}.s-ord{background:#e6e9f2;color:#2c3e75;border-color:#8c9acb}
.s-nao{background:#eee;color:#444;border-color:#999}
.fl{display:flex;align-items:stretch;gap:0;margin:2px 0}
.cx{flex:1 1 0;min-width:0;border:2px solid #13213b;border-radius:6px;padding:6px 7px;background:#fff;display:flex;flex-direction:column;gap:4px}
.cx small{color:#3d475c;font-size:8.8pt;line-height:1.3}.cx b{font-size:10pt}.cx .selo{align-self:flex-start;margin-top:auto}
.seta{flex:0 0 22px;display:flex;align-items:center;justify-content:center;font-size:15pt;color:#b08a3e}
.cont{text-align:right;font-size:7.6pt;color:#7a5a00;margin:1px 4px}
.e-ok{background:#f3faf2;border-color:#4f9a5a}.e-cod{background:#fffaf0;border-color:#c9a13a}.e-pend{background:#fdf3f1;border-color:#c9645a}.e-ord{background:#f1f3fa;border-color:#6b7dc0}.e-nao{background:#f4f4f4}.e-neu{background:#fff;border-color:#13213b}
.tree{padding:2px 0}.tree ul{list-style:none;margin:0;padding-left:26px;position:relative}.tree li>ul{padding-left:16px}
.tree li{position:relative;padding:3px 0 3px 22px}
.tree li::before{content:"";position:absolute;left:0;top:0;bottom:0;border-left:2px solid #13213b}
.tree li::after{content:"";position:absolute;left:0;top:17px;width:20px;border-top:2px solid #13213b}
.tree ul>li:last-child::before{bottom:auto;height:17px}
.tree .rt{margin-bottom:2px}
.n{display:inline-flex;align-items:center;gap:7px;flex-wrap:wrap;border:1.6px solid #13213b;border-radius:5px;padding:3px 8px;background:#fff;max-width:calc(100% - 6px)}
.n b{font-size:10pt}.n small{color:#3d475c;font-size:8.8pt}.e-raiz{background:#13213b;color:#f1e7cf}.e-raiz b{color:#f1e7cf}.e-raiz small{color:#d9cfae}
`;
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Blueprint do projeto 20/12/2026</title><style>${css}</style><body>${corpo}</body></html>`;

mkdirSync(SAIDA, { recursive: true });
writeFileSync(`${SAIDA}/${NOME}.md`, md);
writeFileSync(`${SAIDA}/${NOME}.html`, html);
const caminhoChromium = process.env.CHROMIUM_PATH;
const navegador = await chromium.launch({ executablePath: caminhoChromium, args: ["--no-sandbox"] });
const pagina = await navegador.newPage();
await pagina.setContent(html, { waitUntil: "load" });
await pagina.pdf({
  path: `${SAIDA}/${NOME}.pdf`, format: "A4", landscape: true, printBackground: true, displayHeaderFooter: true,
  headerTemplate: "<span></span>",
  footerTemplate: '<div style="font-size:7px;width:100%;text-align:center;color:#555;font-family:Arial">Blueprint do projeto, 20/12/2026 · página <span class="pageNumber"></span> de <span class="totalPages"></span></div>',
  margin: { top: "11mm", bottom: "13mm", left: "11mm", right: "11mm" },
});
await navegador.close();
console.log(JSON.stringify({ md: `${SAIDA}/${NOME}.md`, pdf: `${SAIDA}/${NOME}.pdf`, rotas: rotasArq.length, totalRotas, guard: comGuard.length, ledger: comLedger.size, semLedger: guardSemLedger, etapas: etapas.length, nCasos, nClinicas, totalCentavos, nTabelas, head: HEAD }));
