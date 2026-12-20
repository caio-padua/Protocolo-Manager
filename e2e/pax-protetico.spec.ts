import { expect, test, type Page } from "@playwright/test";

/**
 * Pax Protético (Coroa). Sessão e API sintéticas; o formato do panorama reproduz o seed do banco de DEV (dados simulados).
 * Prova a interface: 3 botões na categoria Protético, Odontologia com os 3 originais, 3 zonas, esteira, estoque, alerta e recebimento.
 */
const panorama = {
  empresaId: 143,
  rotulos: { botao_recepcao: "Chegada do Caso" },
  etapas: [[0, "Recebido"], [1, "STL conferido"], [2, "Na fresadora"], [3, "No forno"], [4, "Bancada e maquiagem"], [5, "Pronto para envio"]].map(([ordem, rotulo]) => ({ ordem, rotulo })),
  casos: [
    { id: 1, clinicaOrigemNome: "Clínica Odontológica Aurora", clienteRef: "Cliente Fictício A", dente: "11", servico: "Lente de contato dental", material: "Dissilicato de lítio", cor: "BL1", etapaOrdem: 2, prazo: "2026-12-23", espessuraMinMm: 0.28, espessuraCritica: true, simulado: true },
    { id: 2, clinicaOrigemNome: "Clínica Odontológica Aurora", clienteRef: "Cliente Fictício B", dente: "36", servico: "Coroa", material: "Zircônia", cor: "A2", etapaOrdem: 3, prazo: "2026-12-22", espessuraMinMm: 1.2, espessuraCritica: false, simulado: true },
  ],
  estoque: [
    { id: 1, item: "Pastilha dissilicato de lítio", cor: "BL1", unidade: "un", quantidade: 12, minimo: 10, custoCentavos: 18000, abaixoDoMinimo: false },
    { id: 2, item: "Pastilha dissilicato de lítio", cor: "BL2", unidade: "un", quantidade: 4, minimo: 8, custoCentavos: 18000, abaixoDoMinimo: true },
  ],
  forno: [{ id: 1, programa: "Cristalização dissilicato de lítio", casos: 2, duracaoMin: 25, iniciadoEm: null, minutosRestantes: 16 }],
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
    if (pathname === "/api/protetico/casos/1/avancar") { chamadas.push("POST avancar"); return json({ id: 1, etapaOrdem: 3 }); }
    if (pathname === "/api/protetico/casos") { chamadas.push("POST casos"); return json({ id: 9 }, 201); }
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

    test("Protético: três botões, Coroa em 3 zonas, esteira, estoque e alerta", async ({ page }) => {
      const chamadas = await preparar(page, "protetico");
      await abrir(page);
      const andar = page.getByTestId("odonto-regua");
      await expect(andar.locator(".cc-odonto-botoes > button")).toHaveCount(3, { timeout: 90_000 });
      await expect(andar.locator(".cc-odonto-botoes > button strong")).toHaveText(["PAX PROTÉTICO", "ODONTOGRAMA 3D", "CHEGADA DO CASO"]);
      await page.getByTestId("odonto-grupo-pax-protetico").click();
      const modal = page.getByTestId("pax-protetico-modal");
      await expect(modal.getByTestId("zona-os")).toBeVisible();
      await expect(modal.getByTestId("zona-centro")).toBeVisible();
      await expect(modal.getByTestId("zona-direita")).toBeVisible();
      await expect(modal.getByTestId("esteira").locator("li")).toHaveCount(6);
      await expect(modal.getByTestId("alerta-espessura")).toContainText("0,30 mm");
      await expect(modal.getByTestId("estoque").locator('[data-baixo="true"]')).toHaveCount(1);
      await expect(modal.getByTestId("visualizador-indisponivel")).toContainText("indisponível");
      await page.screenshot({ path: `generated-artifacts/pax-protetico-${nome}.png` });
      await modal.getByTestId("os-2").click();
      await expect(modal.getByTestId("alerta-espessura")).toHaveCount(0);
      await modal.getByTestId("os-1").click();
      await modal.getByTestId("avancar-etapa").click();
      await expect.poll(() => chamadas.includes("POST avancar")).toBe(true);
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
      await page.screenshot({ path: `generated-artifacts/pax-protetico-recepcao-${nome}.png` });
      await modal.getByTestId("recepcao-salvar").click();
      await expect(modal.getByTestId("recepcao-estado")).toContainText("Caso recebido");
      expect(chamadas).toContain("POST casos");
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
