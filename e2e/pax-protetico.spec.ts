import { expect, test, type Page } from "@playwright/test";

/**
 * PAX DentalWorks (laboratório, lado Coroa). Sessão e API sintéticas; o formato do panorama reproduz o contrato do servidor
 * (módulos liberados ou bloqueados, atalhos, espessura mínima por material). Prova a interface: botões do cartão por categoria,
 * atalhos no mesmo lugar dos botões substituídos, bloqueio por assinatura e por permissão, alerta de espessura por material.
 */
const ETAPAS = ["Recebido", "STL conferido", "Ajuste e aprovação", "Na fresadora", "No forno", "Bancada e maquiagem", "Pronto para envio"];
type Acesso = { liberado: boolean; motivo: "nao_contratado" | "sem_permissao" | null };
const LIBERADO: Acesso = { liberado: true, motivo: null };

interface Variante { acessos?: Record<string, Acesso>; atalhos?: unknown[] }

function montarPanorama(v: Variante = {}) {
  const acessos: Record<string, Acesso> = { base: LIBERADO, visualizador_3d: { liberado: false, motivo: "nao_contratado" }, maquinas: LIBERADO, estoque: LIBERADO, financeiro: LIBERADO, rede: { liberado: false, motivo: "nao_contratado" }, inteligencia: { liberado: false, motivo: "nao_contratado" }, odontograma_3d: LIBERADO, ...v.acessos };
  const semFin = !acessos.financeiro.liberado;
  const semEstoque = !acessos.estoque.liberado;
  const din = (n: number): number | null => (semFin ? null : n);
  const nomes: Record<string, [string, string]> = {
    base: ["Base do laboratório", "Ordens de serviço, clínicas e esteira."], visualizador_3d: ["Visualizador 3D", "Conferência da peça e linha de término."],
    maquinas: ["Máquinas", "Fresadora, impressora e forno."], estoque: ["Estoque e compras", "Saldo, mínimo e reposição."], financeiro: ["Financeiro", "Valores das ordens."],
    rede: ["Rede de clínicas", "Compartilhamento autorizado."], inteligencia: ["Inteligência", "Indicadores avançados."], odontograma_3d: ["Odontograma 3D", "Atlas anatômico de referência."],
  };
  return {
    empresaId: 143, empresaNome: "Instituto Anderson", hoje: "2026-12-20",
    rotulos: { botao_recepcao: "Chegada do Caso", produto_nome: "PAX DentalWorks", produto_subtitulo: "Manufatura odontológica" },
    etapas: ETAPAS.map((rotulo, ordem) => ({ ordem, rotulo })),
    casos: [
      { id: 1, clinicaOrigemNome: "Clínica Odontológica Aurora", clienteRef: "Marina A.", dente: "11", servico: "Lente de contato dental", material: "Dissilicato de lítio", cor: "BL1", etapaOrdem: 3, prazo: "2026-12-23", espessuraMinMm: 0.28, limiteEspessuraMm: 0.3, espessuraEstado: "abaixo", espessuraCritica: true, atrasado: false, comAlerta: true, valorCentavos: din(35000), simulado: true },
      { id: 2, clinicaOrigemNome: "Clínica Odontológica Aurora", clienteRef: "Rafael C.", dente: "36", servico: "Coroa", material: "Zircônia", cor: "A2", etapaOrdem: 4, prazo: "2026-12-20", espessuraMinMm: 1.2, limiteEspessuraMm: 1, espessuraEstado: "ok", espessuraCritica: false, atrasado: false, comAlerta: false, valorCentavos: din(48000), simulado: true },
      { id: 3, clinicaOrigemNome: "Clínica Sorriso Norte", clienteRef: "Helena S.", dente: "24", servico: "Ponte", material: null, cor: null, etapaOrdem: 6, prazo: "2026-12-19", espessuraMinMm: null, limiteEspessuraMm: null, espessuraEstado: "sem_medida", espessuraCritica: false, atrasado: false, comAlerta: false, valorCentavos: din(120000), simulado: true },
      { id: 4, clinicaOrigemNome: "Clínica Sorriso Norte", clienteRef: "Paulo M.", dente: "21", servico: "Faceta", material: "Porcelana feldspática", cor: "A1", etapaOrdem: 1, prazo: "2026-12-26", espessuraMinMm: 0.5, limiteEspessuraMm: null, espessuraEstado: "sem_limite", espessuraCritica: false, atrasado: false, comAlerta: false, valorCentavos: din(30000), simulado: true },
    ],
    estoque: semEstoque ? [] : [
      { id: 1, item: "Pastilha dissilicato de lítio", cor: "BL1", unidade: "un", quantidade: 12, minimo: 10, maximo: 20, custoCentavos: 18000, abaixoDoMinimo: false, sugestaoCompra: 0, custoReposicaoCentavos: 0 },
      { id: 2, item: "Pastilha dissilicato de lítio", cor: "BL2", unidade: "un", quantidade: 4, minimo: 8, maximo: 16, custoCentavos: 18000, abaixoDoMinimo: true, sugestaoCompra: 12, custoReposicaoCentavos: 216000 },
    ],
    forno: [
      { id: 1, programa: "Cristalização dissilicato de lítio", casos: 2, duracaoMin: 25, iniciadoEm: null, minutosRestantes: null },
      { id: 2, programa: "Glaze", casos: 1, duracaoMin: 30, iniciadoEm: "2026-12-20T12:00:00.000Z", minutosRestantes: 16 },
    ],
    equipamentos: [
      { id: 1, tipo: "fresadora", nome: "Fresadora 01", status: "em_producao", casoId: 1, observacao: null },
      { id: 2, tipo: "fresadora", nome: "Fresadora 02", status: "disponivel", casoId: null, observacao: null },
      { id: 3, tipo: "impressora", nome: "Impressora 3D 01", status: "manutencao", casoId: null, observacao: "Troca de plataforma" },
    ],
    modulos: Object.keys(nomes).map((chave) => ({ chave, nome: nomes[chave][0], descricao: nomes[chave][1], estado: acessos[chave].liberado ? "ativo" : "disponivel", liberado: acessos[chave].liberado, motivo: acessos[chave].motivo })),
    acessos,
    indicadores: { ordensEmProducao: 3, entregasHoje: 1, ordensComAlerta: 1, itensParaRepor: semEstoque ? null : 1, valorEmProducaoCentavos: din(113000) },
    clinicas: [
      { nome: "Clínica Sorriso Norte", ordens: 2, emProducao: 1, prontas: 1, valorCentavos: din(150000) },
      { nome: "Clínica Odontológica Aurora", ordens: 2, emProducao: 2, prontas: 0, valorCentavos: din(83000) },
    ],
    financeiro: semFin ? null : {
      valorTotalCentavos: 233000, valorEmProducaoCentavos: 113000, valorProntoParaEnviarCentavos: 120000, custoReposicaoCentavos: semEstoque ? null : 216000,
      porEtapa: ETAPAS.map((rotulo, ordem) => ({ ordem, rotulo, ordens: [1, 3, 4, 6].includes(ordem) ? 1 : 0, valorCentavos: ordem === 1 ? 30000 : ordem === 3 ? 35000 : ordem === 4 ? 48000 : ordem === 6 ? 120000 : 0 })),
    },
    espessuras: [
      { id: 1, material: "Dissilicato de lítio", indicacao: "Lente de contato dental", minimoMm: 0.3, ativo: true },
      { id: 2, material: "Zircônia", indicacao: "Coroa", minimoMm: 1, ativo: true },
    ],
    atalhos: v.atalhos ?? [
      { slot: 1, substitui: "bioimpedancia", atalho: "producao_3d", rotulo: "Produção 3D", ativo: true, secao: "caso", liberado: true, motivo: null },
      { slot: 2, substitui: "calorimetria", atalho: "fresadora", rotulo: "Fresadora", ativo: true, secao: "fresadora", liberado: acessos.maquinas.liberado, motivo: acessos.maquinas.motivo },
      { slot: 3, substitui: "antropometria", atalho: "ordens", rotulo: "Ordens de serviço", ativo: true, secao: "ordens", liberado: true, motivo: null },
      { slot: 4, substitui: "dinamometria", atalho: "forno", rotulo: "Forno", ativo: true, secao: "forno", liberado: acessos.maquinas.liberado, motivo: acessos.maquinas.motivo },
      { slot: 5, substitui: "ultrassom", atalho: "estoque", rotulo: "Estoque e compras", ativo: true, secao: "estoque", liberado: acessos.estoque.liberado, motivo: acessos.estoque.motivo },
      { slot: 6, substitui: "outras", atalho: "clinicas", rotulo: "Clínicas", ativo: true, secao: "clinicas", liberado: true, motivo: null },
      { slot: 7, substitui: "pulso_diario", atalho: "visao_geral", rotulo: "Visão geral", ativo: true, secao: "visao-geral", liberado: true, motivo: null },
    ],
  };
}

const HISTORICO = [
  { id: 11, em: "2026-12-19T13:10:00.000Z", motivo: "Avanço de etapa", etapaDeId: 2, etapaParaId: 3, de: "Ajuste e aprovação", para: "Na fresadora" },
  { id: 10, em: "2026-12-18T12:00:00.000Z", motivo: "Avanço de etapa", etapaDeId: 1, etapaParaId: 2, de: "STL conferido", para: "Ajuste e aprovação" },
];

async function preparar(page: Page, categoria: string, falharPanorama = false, variante: Variante = {}) {
  const chamadas: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
  });
  const cliente = {
    id: 42, name: "Cliente Sintético", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000", status: "active", birthDate: null, address: null,
    photoUrl: null, empresaId: 143, locationId: null, clinicaOrigemEmpresaId: 143, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: categoria, nome: categoria } } });
    if (pathname === "/api/protetico/panorama") { chamadas.push(`${route.request().method()} ${pathname}`); return falharPanorama ? json({ error: "Banco fora do ar." }, 500) : json(montarPanorama(variante)); }
    if (pathname === "/api/protetico/casos/1/avancar") { chamadas.push("POST avancar"); return json({ id: 1, etapaOrdem: 4 }); }
    if (/^\/api\/protetico\/casos\/\d+\/historico$/.test(pathname)) { chamadas.push(`GET ${pathname}`); return json(HISTORICO); }
    if (/^\/api\/protetico\/atalhos\/\d$/.test(pathname)) { chamadas.push(`PUT ${pathname} ${route.request().postData()}`); return json({ ok: true }); }
    if (pathname === "/api/protetico/espessuras") { chamadas.push(`PUT espessuras ${route.request().postData()}`); return json({ ok: true }); }
    if (pathname === "/api/protetico/equipamentos/2") { chamadas.push(`PUT equipamento ${route.request().postData()}`); return json({ id: 2, status: "em_producao", casoId: 2 }); }
    if (pathname === "/api/protetico/estoque/2/entrada") { chamadas.push(`POST entrada ${route.request().postData()}`); return json({ id: 2, quantidade: 16 }); }
    if (pathname === "/api/protetico/forno/1/iniciar") { chamadas.push("POST forno"); return json({ id: 1 }); }
    if (pathname === "/api/protetico/casos") { chamadas.push(`POST casos ${route.request().postData()}`); return json({ id: 9 }, 201); }
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
  return chamadas;
}
const abrir = (page: Page) => page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
test.describe.configure({ timeout: 120_000 });

/** Botões do cartão do cliente (grade de ferramentas) e da régua odontológica, na ordem em que aparecem. */
async function coletarBotoes(page: Page, esperaMinima: number) {
  const grade = page.locator(".cc-context-grid > button strong");
  await expect.poll(() => grade.count(), { timeout: 90_000 }).toBeGreaterThanOrEqual(esperaMinima);
  const textos = async (l: ReturnType<Page["locator"]>) => (await l.allTextContents()).map((t) => t.trim());
  return { grade: await textos(grade), pulso: await textos(page.locator(".cc-context-grid > .cc-pulso-wrap > button strong")), regua: await textos(page.locator(".cc-odonto-botoes > button strong")) };
}

for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test.describe(`PAX DentalWorks no ${nome}`, () => {
    test.use({ viewport });

    test("Protético: três botões e espaço de trabalho com 9 seções", async ({ page }) => {
      const chamadas = await preparar(page, "protetico");
      await abrir(page);
      const andar = page.getByTestId("odonto-regua");
      await expect(andar.locator(".cc-odonto-botoes > button")).toHaveCount(3, { timeout: 90_000 });
      await expect(andar.locator(".cc-odonto-botoes > button strong")).toHaveText(["PAX DENTALWORKS", "ODONTOGRAMA 3D", "CHEGADA DO CASO"]);
      await page.getByTestId("odonto-grupo-pax-protetico").click();
      const modal = page.getByTestId("pax-protetico-modal");
      await expect(modal.getByTestId("marca-produto")).toHaveText("PAX DentalWorks");
      await expect(modal).not.toContainText(/protótipo|simulad/i);
      for (const id of ["visao-geral", "ordens", "caso", "fresadora", "forno", "estoque", "clinicas", "financeiro", "modulos"]) await expect(modal.getByTestId(`menu-${id}`)).toBeVisible();
      // Visão geral: números do servidor, esteira de 7 etapas, alerta de estoque
      const kpis = modal.getByTestId("kpis");
      await expect(kpis).toContainText("Ordens em produção");
      await expect(kpis).toContainText("1.130,00");
      await expect(kpis).toContainText("abaixo do mínimo do material");
      await expect(modal.getByTestId("esteira-resumo").locator("li")).toHaveCount(7);
      await expect(modal.getByTestId("ordens-destaque")).toContainText("OS 0001");
      await expect(modal.getByTestId("estoque-resumo")).toContainText("abaixo do mínimo");
      await page.screenshot({ path: `generated-artifacts/dentalworks-visao-${nome}.png` });
      // Ordens: filtro por etapa
      await modal.getByTestId("menu-ordens").click();
      await expect(modal.getByTestId("tabela-ordens").locator("tbody tr")).toHaveCount(4);
      await modal.getByTestId("filtro-etapa-4").click();
      await expect(modal.getByTestId("tabela-ordens").locator("tbody tr")).toHaveCount(1);
      await page.screenshot({ path: `generated-artifacts/dentalworks-ordens-${nome}.png` });
      // Caso e 3D: alerta com o mínimo DO MATERIAL (não um número fixo), caso sem limite, histórico, avançar etapa
      await modal.getByTestId("menu-caso").click();
      await modal.getByTestId("seletor-caso").selectOption("1");
      const alerta = modal.getByTestId("alerta-espessura");
      await expect(alerta).toContainText("0,28 mm");
      await expect(alerta).toContainText("mínimo de 0,30 mm para Dissilicato de lítio em Lente de contato dental");
      await expect(modal.getByTestId("visualizador-indisponivel")).toContainText("indisponível");
      await expect(modal.getByTestId("esteira").locator("li")).toHaveCount(7);
      await expect(modal.getByTestId("historico-linha")).toHaveCount(2);
      await expect(modal.getByTestId("historico-linha").first()).toContainText("Ajuste e aprovação → Na fresadora");
      await page.screenshot({ path: `generated-artifacts/dentalworks-caso-${nome}.png` });
      await modal.getByTestId("seletor-caso").selectOption("2");
      await expect(modal.getByTestId("alerta-espessura")).toHaveCount(0);
      await modal.getByTestId("seletor-caso").selectOption("4");
      await expect(modal.getByTestId("alerta-espessura")).toHaveCount(0);
      await expect(modal.getByTestId("aviso-sem-limite")).toContainText("Sem mínimo cadastrado");
      // Parâmetro de espessura por material e indicação: grava o que foi digitado
      await modal.getByTestId("espessura-valor-1").fill("0,35");
      await modal.getByTestId("espessura-salvar-1").click();
      await expect.poll(() => chamadas.some((c) => c.startsWith("PUT espessuras") && c.includes('"material":"Dissilicato de lítio"') && c.includes('"indicacao":"Lente de contato dental"') && c.includes('"minimoMm":0.35'))).toBe(true);
      await modal.getByTestId("seletor-caso").selectOption("1");
      await modal.getByTestId("avancar-etapa").click();
      await expect.poll(() => chamadas.includes("POST avancar")).toBe(true);
      // Fresadora: pôr caso na máquina livre
      await modal.getByTestId("menu-fresadora").click();
      await expect(modal.getByTestId("maquina-1")).toHaveAttribute("data-status", "em_producao");
      await modal.getByTestId("caso-maquina-2").selectOption("2");
      await modal.getByTestId("produzir-2").click();
      await expect.poll(() => chamadas.some((c) => c.startsWith("PUT equipamento") && c.includes('"em_producao"') && c.includes('"casoId":2'))).toBe(true);
      await page.screenshot({ path: `generated-artifacts/dentalworks-fresadora-${nome}.png` });
      // Forno: iniciar parado; em andamento bloqueado
      await modal.getByTestId("menu-forno").click();
      await expect(modal.getByTestId("iniciar-2")).toBeDisabled();
      await modal.getByTestId("iniciar-1").click();
      await expect.poll(() => chamadas.includes("POST forno")).toBe(true);
      // Estoque: reposição sugerida e entrada
      await modal.getByTestId("menu-estoque").click();
      await expect(modal.getByTestId("item-2")).toHaveAttribute("data-baixo", "true");
      await expect(modal.getByTestId("total-compras")).toContainText("2.160,00");
      await expect(modal.getByTestId("registrar-entrada-2")).toBeDisabled();
      await modal.getByTestId("entrada-2").fill("12");
      await modal.getByTestId("registrar-entrada-2").click();
      await expect.poll(() => chamadas.some((c) => c.startsWith("POST entrada") && c.includes('"quantidade":12'))).toBe(true);
      await page.screenshot({ path: `generated-artifacts/dentalworks-estoque-${nome}.png` });
      // Clínicas, Financeiro e Módulos
      await modal.getByTestId("menu-clinicas").click();
      await expect(modal.getByTestId("cartao-clinica")).toHaveCount(2);
      await modal.getByTestId("menu-financeiro").click();
      await expect(modal.getByTestId("secao-financeiro")).toContainText("2.330,00");
      await expect(modal.getByTestId("financeiro-etapas").locator("li")).toHaveCount(7);
      await page.screenshot({ path: `generated-artifacts/dentalworks-financeiro-${nome}.png` });
      await modal.getByTestId("menu-modulos").click();
      await expect(modal.getByTestId("modulo-visualizador_3d")).toHaveAttribute("data-estado", "disponivel");
      await expect(modal.getByTestId("modulo-visualizador_3d")).toContainText("Não contratado");
      await expect(modal.getByTestId("modulo-base")).toHaveAttribute("data-estado", "ativo");
      await expect(modal.getByTestId("modulo-base")).toContainText("Liberado");
      // Atalhos configuráveis: troca o nome do segundo e grava
      const editor = modal.getByTestId("editor-atalhos");
      await expect(editor.locator('[data-testid^="atalho-slot-"]')).toHaveCount(7);
      await expect(editor.getByTestId("atalho-substitui-7")).toHaveValue("pulso_diario");
      await expect(editor.getByTestId("atalho-destino-7")).toHaveValue("visao_geral");
      await expect(editor.getByTestId("atalho-substitui-1")).toHaveValue("bioimpedancia");
      await expect(editor.getByTestId("atalho-destino-2")).toHaveValue("fresadora");
      await editor.getByTestId("atalho-rotulo-2").fill("Fresadora CNC");
      await editor.getByTestId("atalho-salvar-2").click();
      await expect.poll(() => chamadas.some((c) => c.startsWith("PUT /api/protetico/atalhos/2") && c.includes('"rotulo":"Fresadora CNC"') && c.includes('"atalho":"fresadora"') && c.includes('"substitui":"calorimetria"'))).toBe(true);
      await page.screenshot({ path: `generated-artifacts/dentalworks-modulos-${nome}.png` });
      await page.keyboard.press("Escape");
      // o odontograma continua ao lado
      await page.getByTestId("odonto-grupo-odontograma").click();
      await expect(page.getByTestId("odonto-modal")).toBeVisible();
    });

    test("Protético: os botões clínicos que o protético não usa viram atalhos, no mesmo lugar, e abrem a área certa", async ({ page }) => {
      await preparar(page, "protetico");
      await abrir(page);
      const caixa = await page.getByTestId("atalho-dentalworks-producao_3d").boundingBox({ timeout: 90_000 });
      expect(caixa).not.toBeNull();
      const { grade, pulso } = await coletarBotoes(page, 6);
      for (const novo of ["PRODUÇÃO 3D", "ORDENS DE SERVIÇO", "FORNO", "FRESADORA", "ESTOQUE E COMPRAS", "CLÍNICAS"]) expect(grade).toContain(novo);
      for (const original of ["BIOIMPEDÂNCIA", "ANTROPOMETRIA", "DINAMOMETRIA", "CALORIMETRIA", "ULTRASSOM", "OUTRAS AVALIAÇÕES"]) expect(grade).not.toContain(original);
      for (const mantido of ["RESUMO", "MENSAGENS", "IMAGENS"]) expect(grade).toContain(mantido);
      // Pulso Diário e Diretriz saem juntos; um único botão largo ocupa o lugar do par
      expect(pulso).toEqual(["VISÃO GERAL"]);
      const substituicoes: Record<string, string> = { producao_3d: "bioimpedancia", ordens: "antropometria", forno: "dinamometria", fresadora: "calorimetria", estoque: "ultrassom", clinicas: "outras", visao_geral: "pulso_diario" };
      for (const [atalho, original] of Object.entries(substituicoes)) await expect(page.getByTestId(`atalho-dentalworks-${atalho}`)).toHaveAttribute("data-substitui", original);
      await page.getByTestId("atalho-dentalworks-fresadora").screenshot({ path: `generated-artifacts/dentalworks-atalho-${nome}.png` });
      await page.locator(".cc-context-grid").screenshot({ path: `generated-artifacts/dentalworks-botoes-cartao-${nome}.png` });
      const modal = page.getByTestId("pax-protetico-modal");
      const destinos: Array<[string, string]> = [["fresadora", "menu-fresadora"], ["producao_3d", "menu-caso"], ["ordens", "menu-ordens"], ["forno", "menu-forno"], ["estoque", "menu-estoque"], ["clinicas", "menu-clinicas"], ["visao_geral", "menu-visao-geral"]];
      for (const [atalho, menu] of destinos) {
        await page.getByTestId(`atalho-dentalworks-${atalho}`).click();
        await expect(modal.getByTestId(menu)).toHaveAttribute("aria-current", "page");
        if (atalho === "fresadora") await expect(modal.getByTestId("maquina-1")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(modal).toHaveCount(0);
      }
    });

    test("Protético: módulo não contratado e módulo sem permissão bloqueiam, cada um com seu motivo", async ({ page }) => {
      await preparar(page, "protetico", false, { acessos: { financeiro: { liberado: false, motivo: "nao_contratado" }, estoque: { liberado: false, motivo: "sem_permissao" }, maquinas: { liberado: false, motivo: "sem_permissao" } } });
      await abrir(page);
      const atalho = page.getByTestId("atalho-dentalworks-fresadora");
      await expect(atalho).toHaveAttribute("data-bloqueado", "true", { timeout: 90_000 });
      await expect(atalho).toContainText("Sem permissão");
      await page.getByTestId("atalho-dentalworks-producao_3d").click();
      const modal = page.getByTestId("pax-protetico-modal");
      await expect(modal.getByTestId("menu-financeiro")).toHaveAttribute("data-bloqueada", "true");
      await expect(modal.getByTestId("menu-estoque")).toHaveAttribute("data-bloqueada", "true");
      await expect(modal.getByTestId("menu-caso")).toHaveAttribute("data-bloqueada", "false");
      await modal.getByTestId("menu-visao-geral").click();
      await expect(modal.getByTestId("kpis").getByTestId("valor-restrito")).toHaveCount(2); // itens para repor + valor em produção
      await expect(modal.getByTestId("ordens-destaque").getByTestId("valor-restrito").first()).toBeVisible();
      await modal.getByTestId("menu-financeiro").click();
      await expect(modal.getByTestId("secao-bloqueada")).toHaveAttribute("data-motivo", "nao_contratado");
      await expect(modal.getByTestId("secao-bloqueada")).toContainText("não contratado");
      await page.screenshot({ path: `generated-artifacts/dentalworks-bloqueado-contratacao-${nome}.png` });
      await modal.getByTestId("menu-estoque").click();
      await expect(modal.getByTestId("secao-bloqueada")).toHaveAttribute("data-motivo", "sem_permissao");
      await expect(modal.getByTestId("secao-bloqueada")).toContainText("sem permissão");
      await page.screenshot({ path: `generated-artifacts/dentalworks-bloqueado-permissao-${nome}.png` });
      await modal.getByTestId("menu-fresadora").click();
      await expect(modal.getByTestId("secao-bloqueada")).toHaveAttribute("data-motivo", "sem_permissao");
      await modal.getByTestId("menu-modulos").click();
      await expect(modal.getByTestId("modulo-financeiro")).toContainText("Não contratado");
      await expect(modal.getByTestId("modulo-estoque")).toContainText("Sem permissão");
    });

    test("Protético: Odontograma 3D bloqueado mostra cadeado e não abre; liberado abre a partir do caso", async ({ page }) => {
      await preparar(page, "protetico", false, { acessos: { odontograma_3d: { liberado: false, motivo: "nao_contratado" } } });
      await abrir(page);
      const botao = page.getByTestId("odonto-grupo-odontograma");
      await expect(botao).toHaveAttribute("data-bloqueado", "true", { timeout: 90_000 });
      await expect(botao).toContainText("Não contratado");
      await botao.click({ force: true }); // aria-disabled: o clique forçado prova que nada abre
      await expect(page.getByTestId("odonto-modal")).toHaveCount(0);
      await page.getByTestId("odonto-grupo-pax-protetico").click();
      await page.getByTestId("pax-protetico-modal").getByTestId("menu-caso").click();
      await expect(page.getByTestId("abrir-odontograma")).toBeDisabled();
    });

    test("Protético: com o módulo liberado, o caso abre o Odontograma 3D (atlas de referência)", async ({ page }) => {
      await preparar(page, "protetico");
      await abrir(page);
      await page.getByTestId("odonto-grupo-pax-protetico").click({ timeout: 90_000 });
      await page.getByTestId("pax-protetico-modal").getByTestId("menu-caso").click();
      const abrirOdonto = page.getByTestId("abrir-odontograma");
      await expect(abrirOdonto).toBeEnabled();
      await expect(abrirOdonto).toContainText("atlas de referência");
      await abrirOdonto.click();
      await expect(page.getByTestId("odonto-modal")).toBeVisible();
      await expect(page.getByTestId("pax-protetico-modal")).toHaveCount(0);
    });

    test("Protético: botão de recebimento registra caso e exige campos", async ({ page }) => {
      const chamadas = await preparar(page, "protetico");
      await abrir(page);
      await page.getByTestId("odonto-grupo-recepcao").click({ timeout: 90_000 });
      const modal = page.getByTestId("recepcao-modal");
      await expect(modal).toBeVisible();
      await expect(modal).not.toContainText(/protótipo|simulad/i);
      await expect(modal.getByTestId("recepcao-salvar")).toBeDisabled();
      await modal.getByTestId("campo-clienteRef").fill("Cliente Fictício Z");
      await modal.getByTestId("campo-dente").fill("13");
      await modal.getByTestId("campo-servico").fill("Coroa");
      await modal.getByTestId("campo-valor").fill("1.480,50");
      await page.screenshot({ path: `generated-artifacts/dentalworks-recepcao-${nome}.png` });
      await modal.getByTestId("recepcao-salvar").click();
      await expect(modal.getByTestId("recepcao-estado")).toContainText("Caso recebido");
      expect(chamadas.some((c) => c.startsWith("POST casos") && c.includes('"valorCentavos":148050'))).toBe(true);
    });

    test("Protético: erro de rede mostra mensagem e Tentar novamente", async ({ page }) => {
      await preparar(page, "protetico", true);
      await abrir(page);
      await page.getByTestId("odonto-grupo-pax-protetico").click({ timeout: 90_000 });
      await expect(page.getByTestId("pax-protetico-erro")).toContainText("Banco fora do ar.");
      await expect(page.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
    });

    test("Odontologia: continua com os 3 botões originais, todos os botões clínicos e o Pulso Diário, sem DentalWorks", async ({ page }) => {
      await preparar(page, "odontologia");
      await abrir(page);
      const andar = page.getByTestId("odonto-regua");
      await expect(andar.locator(".cc-odonto-botoes > button strong")).toHaveText(["AVALIAÇÃO ODONTOLÓGICA", "ODONTOGRAMA 3D", "PLANO DE TRATAMENTO"], { timeout: 90_000 });
      await expect(page.getByTestId("odonto-grupo-pax-protetico")).toHaveCount(0);
      const { grade } = await coletarBotoes(page, 6);
      for (const original of ["BIOIMPEDÂNCIA", "ANTROPOMETRIA", "DINAMOMETRIA", "CALORIMETRIA", "ULTRASSOM", "OUTRAS AVALIAÇÕES"]) expect(grade).toContain(original);
      expect((await coletarBotoes(page, 6)).pulso).toEqual(["PULSO DIÁRIO", "DIRETRIZ"]);
      await expect(page.locator('[data-testid^="atalho-dentalworks-"]')).toHaveCount(0);
    });

    test("Medicina: sem segundo andar, com todos os botões clínicos originais", async ({ page }) => {
      await preparar(page, "medicina");
      await abrir(page);
      await expect(page.locator(".cc-rail-list .cc-rail-item")).toHaveCount(13, { timeout: 90_000 });
      await expect(page.getByTestId("odonto-regua")).toHaveCount(0);
      const { grade } = await coletarBotoes(page, 6);
      for (const original of ["BIOIMPEDÂNCIA", "ANTROPOMETRIA", "DINAMOMETRIA", "CALORIMETRIA", "ULTRASSOM", "OUTRAS AVALIAÇÕES"]) expect(grade).toContain(original);
      expect((await coletarBotoes(page, 6)).pulso).toEqual(["PULSO DIÁRIO", "DIRETRIZ"]);
      await expect(page.locator('[data-testid^="atalho-dentalworks-"]')).toHaveCount(0);
    });

    test("Antes e depois dos botões por categoria (registro em arquivo)", async ({ page, context }) => {
      const resultado: Record<string, { cartao: string[]; pulso: string[]; regua: string[] }> = {};
      for (const categoria of ["medicina", "odontologia", "protetico"]) {
        const aba = await context.newPage();
        await preparar(aba, categoria);
        await abrir(aba);
        if (categoria === "protetico") await expect(aba.getByTestId("atalho-dentalworks-producao_3d")).toBeVisible({ timeout: 90_000 });
        const { grade, pulso, regua } = await coletarBotoes(aba, 6);
        resultado[categoria] = { cartao: grade, pulso, regua };
        await aba.close();
      }
      // Mesma quantidade de botões e mesmas posições, exceto as seis posições trocadas no laboratório.
      expect(resultado.protetico.cartao).toHaveLength(resultado.odontologia.cartao.length);
      const trocas = resultado.odontologia.cartao.map((t, i) => (t === resultado.protetico.cartao[i] ? null : [t, resultado.protetico.cartao[i]])).filter((x): x is string[] => x !== null);
      expect(trocas).toEqual([
        ["BIOIMPEDÂNCIA", "PRODUÇÃO 3D"], ["ANTROPOMETRIA", "ORDENS DE SERVIÇO"], ["DINAMOMETRIA", "FORNO"],
        ["CALORIMETRIA", "FRESADORA"], ["ULTRASSOM", "ESTOQUE E COMPRAS"], ["OUTRAS AVALIAÇÕES", "CLÍNICAS"],
      ]);
      expect(resultado.protetico.cartao.slice(0, 3)).toEqual(["RESUMO", "MENSAGENS", "IMAGENS"]);
      expect(resultado.odontologia.pulso).toEqual(["PULSO DIÁRIO", "DIRETRIZ"]);
      expect(resultado.protetico.pulso).toEqual(["VISÃO GERAL"]);
      expect(resultado.medicina.cartao).toEqual(resultado.odontologia.cartao);
      expect(resultado.medicina.pulso).toEqual(resultado.odontologia.pulso);
      expect(resultado.medicina.regua).toEqual([]);
      expect(resultado.odontologia.regua).toEqual(["AVALIAÇÃO ODONTOLÓGICA", "ODONTOGRAMA 3D", "PLANO DE TRATAMENTO"]);
      expect(resultado.protetico.regua).toEqual(["PAX DENTALWORKS", "ODONTOGRAMA 3D", "CHEGADA DO CASO"]);
      const { writeFileSync } = await import("node:fs");
      writeFileSync(`generated-artifacts/botoes-por-categoria-${nome}.json`, JSON.stringify(resultado, null, 2));
    });
  });
}
