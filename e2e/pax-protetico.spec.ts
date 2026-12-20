import { expect, test, type Page } from "@playwright/test";

/**
 * Pax Protético (Coroa). Sessão e API sintéticas; o formato do panorama reproduz o seed do banco de DEV (dados simulados).
 * Prova a interface: 3 botões na categoria Protético, Odontologia com os 3 originais, 3 zonas, esteira, estoque, alerta e recebimento.
 */
const ETAPAS = ["Recebido", "STL conferido", "Ajuste e aprovação", "Na fresadora", "No forno", "Bancada e maquiagem", "Pronto para envio"];
const panorama = {
  empresaId: 143, empresaNome: "Instituto Anderson", hoje: "2026-12-20",
  rotulos: { botao_recepcao: "Chegada do Caso", produto_nome: "Pax Protético", produto_subtitulo: "Manufatura odontológica" },
  etapas: ETAPAS.map((rotulo, ordem) => ({ ordem, rotulo })),
  casos: [
    { id: 1, clinicaOrigemNome: "Clínica Odontológica Aurora", clienteRef: "Cliente Fictício A", dente: "11", servico: "Lente de contato dental", material: "Dissilicato de lítio", cor: "BL1", etapaOrdem: 3, prazo: "2026-12-23", espessuraMinMm: 0.28, espessuraCritica: true, atrasado: false, comAlerta: true, valorCentavos: 35000, simulado: true },
    { id: 2, clinicaOrigemNome: "Clínica Odontológica Aurora", clienteRef: "Cliente Fictício B", dente: "36", servico: "Coroa", material: "Zircônia", cor: "A2", etapaOrdem: 4, prazo: "2026-12-20", espessuraMinMm: 1.2, espessuraCritica: false, atrasado: false, comAlerta: false, valorCentavos: 48000, simulado: true },
    { id: 3, clinicaOrigemNome: "Clínica Sorriso Norte", clienteRef: "Cliente Fictício C", dente: "24", servico: "Ponte", material: null, cor: null, etapaOrdem: 6, prazo: "2026-12-19", espessuraMinMm: null, espessuraCritica: false, atrasado: false, comAlerta: false, valorCentavos: 120000, simulado: true },
  ],
  estoque: [
    { id: 1, item: "Pastilha dissilicato de lítio", cor: "BL1", unidade: "un", quantidade: 12, minimo: 10, maximo: 20, custoCentavos: 18000, abaixoDoMinimo: false, sugestaoCompra: 0, custoReposicaoCentavos: 0 },
    { id: 2, item: "Pastilha dissilicato de lítio", cor: "BL2", unidade: "un", quantidade: 4, minimo: 8, maximo: 16, custoCentavos: 18000, abaixoDoMinimo: true, sugestaoCompra: 12, custoReposicaoCentavos: 216000 },
  ],
  forno: [
    { id: 1, programa: "Cristalização dissilicato de lítio", casos: 2, duracaoMin: 25, iniciadoEm: null, minutosRestantes: null },
    { id: 2, programa: "Glaze", casos: 1, duracaoMin: 30, iniciadoEm: "2026-12-20T12:00:00.000Z", minutosRestantes: 16 },
  ],
  equipamentos: [
    { id: 1, tipo: "fresadora", nome: "Fresadora 01", status: "em_producao", casoId: 1, observacao: "Dados de protótipo" },
    { id: 2, tipo: "fresadora", nome: "Fresadora 02", status: "disponivel", casoId: null, observacao: null },
    { id: 3, tipo: "impressora", nome: "Impressora 3D 01", status: "manutencao", casoId: null, observacao: "Troca de plataforma" },
  ],
  modulos: [
    { chave: "base", nome: "Base do laboratório", descricao: "Ordens de serviço, clínicas e esteira.", estado: "ativo" },
    { chave: "visualizador_3d", nome: "Visualizador 3D", descricao: "Conferência da peça e linha de término.", estado: "disponivel" },
  ],
  indicadores: { ordensEmProducao: 2, entregasHoje: 1, ordensComAlerta: 1, itensParaRepor: 1, valorEmProducaoCentavos: 83000 },
  clinicas: [
    { nome: "Clínica Sorriso Norte", ordens: 1, emProducao: 0, prontas: 1, valorCentavos: 120000 },
    { nome: "Clínica Odontológica Aurora", ordens: 2, emProducao: 2, prontas: 0, valorCentavos: 83000 },
  ],
  financeiro: {
    valorTotalCentavos: 203000, valorEmProducaoCentavos: 83000, valorProntoParaEnviarCentavos: 120000, custoReposicaoCentavos: 216000,
    porEtapa: ETAPAS.map((rotulo, ordem) => ({ ordem, rotulo, ordens: [3, 4, 6].includes(ordem) ? 1 : 0, valorCentavos: ordem === 3 ? 35000 : ordem === 4 ? 48000 : ordem === 6 ? 120000 : 0 })),
  },
};

async function preparar(page: Page, categoria: string, falharPanorama = false) {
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
    if (pathname === "/api/protetico/panorama") { chamadas.push(`${route.request().method()} ${pathname}`); return falharPanorama ? json({ error: "Banco fora do ar." }, 500) : json(panorama); }
    if (pathname === "/api/protetico/casos/1/avancar") { chamadas.push("POST avancar"); return json({ id: 1, etapaOrdem: 4 }); }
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

for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test.describe(`Pax Protético no ${nome}`, () => {
    test.use({ viewport });

    test("Protético: três botões e espaço de trabalho com 9 seções", async ({ page }) => {
      const chamadas = await preparar(page, "protetico");
      await abrir(page);
      const andar = page.getByTestId("odonto-regua");
      await expect(andar.locator(".cc-odonto-botoes > button")).toHaveCount(3, { timeout: 90_000 });
      await expect(andar.locator(".cc-odonto-botoes > button strong")).toHaveText(["PAX PROTÉTICO", "ODONTOGRAMA 3D", "CHEGADA DO CASO"]);
      await page.getByTestId("odonto-grupo-pax-protetico").click();
      const modal = page.getByTestId("pax-protetico-modal");
      await expect(modal.getByTestId("marca-produto")).toHaveText("Pax Protético");
      for (const id of ["visao-geral", "ordens", "caso", "fresadora", "forno", "estoque", "clinicas", "financeiro", "modulos"]) await expect(modal.getByTestId(`menu-${id}`)).toBeVisible();
      // Visão geral: números do servidor, esteira de 7 etapas, alerta de estoque
      const kpis = modal.getByTestId("kpis");
      await expect(kpis).toContainText("Ordens em produção");
      await expect(kpis).toContainText("830,00");
      await expect(modal.getByTestId("esteira-resumo").locator("li")).toHaveCount(7);
      await expect(modal.getByTestId("ordens-destaque")).toContainText("OS 0001");
      await expect(modal.getByTestId("estoque-resumo")).toContainText("abaixo do mínimo");
      await page.screenshot({ path: `generated-artifacts/pax-protetico-visao-${nome}.png` });
      // Ordens: filtro por etapa
      await modal.getByTestId("menu-ordens").click();
      await expect(modal.getByTestId("tabela-ordens").locator("tbody tr")).toHaveCount(3);
      await modal.getByTestId("filtro-etapa-4").click();
      await expect(modal.getByTestId("tabela-ordens").locator("tbody tr")).toHaveCount(1);
      await page.screenshot({ path: `generated-artifacts/pax-protetico-ordens-${nome}.png` });
      // Caso e 3D: alerta de espessura, visualizador declarado indisponível, avançar etapa
      await modal.getByTestId("menu-caso").click();
      await modal.getByTestId("seletor-caso").selectOption("1");
      await expect(modal.getByTestId("alerta-espessura")).toContainText("0,30 mm");
      await expect(modal.getByTestId("visualizador-indisponivel")).toContainText("indisponível");
      await expect(modal.getByTestId("esteira").locator("li")).toHaveCount(7);
      await page.screenshot({ path: `generated-artifacts/pax-protetico-caso-${nome}.png` });
      await modal.getByTestId("seletor-caso").selectOption("2");
      await expect(modal.getByTestId("alerta-espessura")).toHaveCount(0);
      await modal.getByTestId("seletor-caso").selectOption("1");
      await modal.getByTestId("avancar-etapa").click();
      await expect.poll(() => chamadas.includes("POST avancar")).toBe(true);
      // Fresadora: pôr caso na máquina livre
      await modal.getByTestId("menu-fresadora").click();
      await expect(modal.getByTestId("maquina-1")).toHaveAttribute("data-status", "em_producao");
      await modal.getByTestId("caso-maquina-2").selectOption("2");
      await modal.getByTestId("produzir-2").click();
      await expect.poll(() => chamadas.some((c) => c.startsWith("PUT equipamento") && c.includes('"em_producao"') && c.includes('"casoId":2'))).toBe(true);
      await page.screenshot({ path: `generated-artifacts/pax-protetico-fresadora-${nome}.png` });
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
      await page.screenshot({ path: `generated-artifacts/pax-protetico-estoque-${nome}.png` });
      // Clínicas, Financeiro e Módulos
      await modal.getByTestId("menu-clinicas").click();
      await expect(modal.getByTestId("cartao-clinica")).toHaveCount(2);
      await modal.getByTestId("menu-financeiro").click();
      await expect(modal.getByTestId("secao-financeiro")).toContainText("2.030,00");
      await expect(modal.getByTestId("financeiro-etapas").locator("li")).toHaveCount(7);
      await page.screenshot({ path: `generated-artifacts/pax-protetico-financeiro-${nome}.png` });
      await modal.getByTestId("menu-modulos").click();
      await expect(modal.getByTestId("modulo-visualizador_3d")).toHaveAttribute("data-estado", "disponivel");
      await expect(modal.getByTestId("modulo-base")).toHaveAttribute("data-estado", "ativo");
      await page.keyboard.press("Escape");
      // o odontograma continua ao lado
      await page.getByTestId("odonto-grupo-odontograma").click();
      await expect(page.getByTestId("odonto-modal")).toBeVisible();
    });

    test("Protético: botão de recebimento registra caso e exige campos", async ({ page }) => {
      const chamadas = await preparar(page, "protetico");
      await abrir(page);
      await page.getByTestId("odonto-grupo-recepcao").click({ timeout: 90_000 });
      const modal = page.getByTestId("recepcao-modal");
      await expect(modal).toBeVisible();
      await expect(modal.getByTestId("recepcao-salvar")).toBeDisabled();
      await modal.getByTestId("campo-clienteRef").fill("Cliente Fictício Z");
      await modal.getByTestId("campo-dente").fill("13");
      await modal.getByTestId("campo-servico").fill("Coroa");
      await modal.getByTestId("campo-valor").fill("1.480,50");
      await page.screenshot({ path: `generated-artifacts/pax-protetico-recepcao-${nome}.png` });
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

    test("Odontologia: continua com os 3 botões originais e sem Pax Protético", async ({ page }) => {
      await preparar(page, "odontologia");
      await abrir(page);
      const andar = page.getByTestId("odonto-regua");
      await expect(andar.locator(".cc-odonto-botoes > button strong")).toHaveText(["AVALIAÇÃO ODONTOLÓGICA", "ODONTOGRAMA 3D", "PLANO DE TRATAMENTO"], { timeout: 90_000 });
      await expect(page.getByTestId("odonto-grupo-pax-protetico")).toHaveCount(0);
    });

    test("Medicina: sem segundo andar", async ({ page }) => {
      await preparar(page, "medicina");
      await abrir(page);
      await expect(page.locator(".cc-rail-list .cc-rail-item")).toHaveCount(13, { timeout: 90_000 });
      await expect(page.getByTestId("odonto-regua")).toHaveCount(0);
    });
  });
}
