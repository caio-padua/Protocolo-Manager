import { expect, test } from "@playwright/test";

// Esta prova usa identidade e clínicas sintéticas exclusivamente para conferir o desenho responsivo.
// A autorização e os dados reais são cobertos pelos testes isolados da rota; esta tela não homologa essas regras.
const clinicasVisuais = [
  {
    id: 99001,
    nome: "TESTE VISUAL — Clínica Aurora",
    status: "ATIVO",
    ativa: true,
    categorias: [
      {
        slug: "visual-medicina",
        nome: "Medicina (teste visual)",
        especialidades: [{ slug: "visual-endocrino", nome: "Endocrinologia (teste visual)" }],
      },
      {
        slug: "visual-nutricao",
        nome: "Nutrição (teste visual)",
        especialidades: [{ slug: "visual-clinica", nome: "Clínica geral (teste visual)" }],
      },
    ],
  },
  {
    id: 99002,
    nome: "TESTE VISUAL — Clínica Boreal",
    status: "SUSPENSO",
    ativa: false,
    categorias: [
      {
        slug: "visual-medicina",
        nome: "Medicina (teste visual)",
        especialidades: [],
      },
    ],
  },
];

test("Visões da Plataforma mantém o alinhamento e empilha os painéis no celular", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "visual-only-not-a-credential");
  });

  await page.route("**/api/**", async (route) => {
    const caminho = new URL(route.request().url()).pathname;
    const payload =
      caminho.endsWith("/api/anamnese-portal/fila")
        ? []
        : caminho.endsWith("/api/dashboard/upcoming-sessions") || caminho.endsWith("/api/dashboard/alerts")
          ? []
          : caminho.endsWith("/api/dashboard/summary")
            ? {
                sessionsTodayCount: 0,
                sessionsThisWeekCount: 0,
                activeProtocols: 0,
                totalClients: 0,
                revenueThisMonth: 0,
                pendingPaymentsCount: 0,
                completionRate: 0,
                missedSessionsCount: 0,
              }
            : caminho.endsWith("/api/dashboard/protocol-stats")
              ? { revenueByMonth: [] }
        : caminho.endsWith("/api/collaborator/me")
        ? {
            professional: {
              id: 99000,
              name: "Identidade sintética de teste visual",
              role: "CEO",
              category: "admin",
              isPrimaryDoctor: false,
              isPlatformOwner: true,
              cpf: null,
              photoUrl: null,
              googleLinked: false,
            },
          }
        : caminho.endsWith("/api/settings/governanca")
          ? { matriz: {} }
          : caminho.endsWith("/api/ceo/permissoes/mapa")
            ? { perfis: [] }
            : caminho.endsWith("/api/ceo/visoes/clinicas")
              ? { clinicas: clinicasVisuais }
              : {};
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  const acionador = page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ });
  await expect(acionador).toBeVisible({ timeout: 30000 });

  const buscaMenu = page.getByRole("combobox", { name: "Buscar no menu" });
  const geometriaBusca = await buscaMenu.evaluate((element) => {
    const caixa = element.parentElement!.getBoundingClientRect();
    return { x: caixa.x, width: caixa.width, height: caixa.height };
  });
  const geometriaAcionador = await acionador.evaluate((element) => {
    const caixa = element.getBoundingClientRect();
    return { x: caixa.x, width: caixa.width, height: caixa.height };
  });
  expect(geometriaAcionador).toEqual(geometriaBusca);

  await acionador.click();
  await expect(page.getByRole("heading", { name: "Visões da Plataforma" })).toBeVisible();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden();
  const secoesDesktop = await Promise.all(
    ["Categorias", "Especialidades", "Clínicas de referência", "Perfil visual"].map((nome) =>
      page.getByRole("heading", { name: nome }).evaluate((element) => {
        const caixa = element.getBoundingClientRect();
        return { x: caixa.x, y: caixa.y };
      }),
    ),
  );
  expect(secoesDesktop[0].x).toBeLessThan(secoesDesktop[1].x);
  expect(secoesDesktop[1].x).toBeLessThan(secoesDesktop[2].x);
  expect(secoesDesktop[2].x).toBeLessThan(secoesDesktop[3].x);
  expect(Math.max(...secoesDesktop.map((secao) => secao.y)) - Math.min(...secoesDesktop.map((secao) => secao.y))).toBeLessThan(4);
  const categoriaTeclado = page.getByRole("button", { name: "Medicina (teste visual)", exact: true });
  await categoriaTeclado.focus();
  await page.keyboard.press("Enter");
  await expect(categoriaTeclado).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("clinica-foco-99001").focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("clinica-foco-99001")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "generated-artifacts/visoes-plataforma-notebook-sintetico.png" });

  await page.setViewportSize({ width: 402, height: 874 });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Abrir menu" }).click();
  const acionadorCelular = page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ });
  await acionadorCelular.click();
  await expect(page.getByRole("heading", { name: "Visões da Plataforma" })).toBeVisible();
  const secoesCelular = await Promise.all(
    ["Categorias", "Especialidades", "Clínicas de referência", "Perfil visual"].map((nome) =>
      page.getByRole("heading", { name: nome }).evaluate((element) => {
        const caixa = element.getBoundingClientRect();
        return { x: caixa.x, y: caixa.y };
      }),
    ),
  );
  for (let indice = 0; indice < secoesCelular.length - 1; indice += 1) {
    expect(Math.abs(secoesCelular[indice].x - secoesCelular[indice + 1].x)).toBeLessThan(4);
    expect(secoesCelular[indice].y).toBeLessThan(secoesCelular[indice + 1].y);
  }
  const alvoToque = await page.getByTestId("clinica-foco-99001").boundingBox();
  expect(alvoToque?.height).toBeGreaterThanOrEqual(40);
  expect(await page.getByRole("dialog").evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: "generated-artifacts/visoes-plataforma-celular-sintetico.png" });
});
