import { expect, test, type Page } from "@playwright/test";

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

async function configurarRespostasVisuais(
  page: Page,
  opcoes: { falharPrimeiraLista?: boolean; identidadeMudaComSessao?: boolean } = {},
) {
  const chamadas = { listaClinicas: 0 };
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "visual-only-session-one");
  });
  await page.route("**/api/**", async (route) => {
    const caminho = new URL(route.request().url()).pathname;
    const autorizacao = route.request().headers().authorization ?? "";
    if (caminho.endsWith("/api/ceo/visoes/clinicas")) {
      chamadas.listaClinicas += 1;
      if (opcoes.falharPrimeiraLista && chamadas.listaClinicas === 1) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "falha sintética para teste visual" }),
        });
        return;
      }
    }
    const id = opcoes.identidadeMudaComSessao && autorizacao.endsWith("visual-only-session-two") ? 99003 : 99000;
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
                      id,
                      name: `Identidade sintética de teste visual ${id}`,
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
  return chamadas;
}

test("Visões da Plataforma mantém o alinhamento e empilha os painéis no celular", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await configurarRespostasVisuais(page);

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  const acionador = page.getByTestId("visoes-busca");
  await expect(acionador).toBeVisible({ timeout: 30000 });

  const buscaMenu = page.getByRole("combobox", { name: "Buscar no menu" });
  const geometriaBusca = await buscaMenu.evaluate((element) => {
    const caixa = element.parentElement!.getBoundingClientRect();
    return { x: caixa.x, width: caixa.width, height: caixa.height };
  });
  const geometriaAcionador = await acionador.evaluate((element) => {
    const caixa = element.parentElement!.getBoundingClientRect();
    return { x: caixa.x, width: caixa.width, height: caixa.height };
  });
  expect(geometriaAcionador).toEqual(geometriaBusca);

  await acionador.click();
  await expect(page.getByTestId("visoes-lingueta")).toBeVisible();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden();
  const vitrine = page.getByTestId("vitrine-visoes");
  await expect(vitrine).toBeVisible();
  await expect(page.getByTestId("perfil-visual-ceo")).toBeVisible();
  await expect(page.getByTestId("clinica-foco-99001")).toHaveCount(0);
  const categoriaTeclado = page.getByRole("button", { name: "Medicina (teste visual)", exact: true });
  await categoriaTeclado.focus();
  await page.keyboard.press("Enter");
  await expect(categoriaTeclado).toHaveAttribute("aria-expanded", "true");
  // A especialidade abre por baixo da categoria, deslocada para a direita (árvore como no extrator de zip).
  const especialidade = page.getByRole("button", { name: "Endocrinologia (teste visual)", exact: true });
  await expect(especialidade).toBeVisible();
  const caixaCategoria = await categoriaTeclado.boundingBox();
  const caixaEspecialidade = await especialidade.boundingBox();
  expect(caixaEspecialidade!.y).toBeGreaterThan(caixaCategoria!.y);
  await especialidade.click();
  await page.getByTestId("clinica-foco-99001").focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("clinica-foco-99001")).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: "generated-artifacts/visoes-plataforma-notebook-sintetico.png" });
  await page.getByTestId("perfil-visual-financeiro").click();
  const referenciaMantida = page.getByLabel(/Referência visual: TESTE VISUAL/);
  await expect(referenciaMantida).toBeVisible();
  await referenciaMantida.click();
  await page.getByTestId("perfil-visual-ceo").click();
  await expect(page.getByTestId("aviso-simulacao")).toHaveCount(0);

  await page.setViewportSize({ width: 402, height: 874 });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
  const acionadorCelular = page.getByTestId("visoes-busca");
  await acionadorCelular.click();
  await expect(page.getByTestId("visoes-lingueta")).toBeVisible();
  await page.getByRole("button", { name: "Medicina (teste visual)", exact: true }).click();
  await page.getByRole("button", { name: "Endocrinologia (teste visual)", exact: true }).click();
  await expect(page.getByTestId("clinica-foco-99001")).toBeVisible();
  const alvoToque = await page.getByTestId("clinica-foco-99001").boundingBox();
  expect(alvoToque?.height).toBeGreaterThanOrEqual(40);
  expect(await page.getByTestId("visoes-lingueta").evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: "generated-artifacts/visoes-plataforma-celular-sintetico.png" });
  await page.getByTestId("visoes-lingueta").evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await page.screenshot({ path: "generated-artifacts/visoes-plataforma-celular-perfis-sintetico.png" });
});

test("Visões da Plataforma marca clínica inativa como consulta e não persiste a escolha", async ({ page }) => {
  await configurarRespostasVisuais(page);
  const cabecalhos: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/")) cabecalhos.push(JSON.stringify(req.headers()) + req.url());
  });
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.getByTestId("visoes-busca").click();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden();
  await page.getByRole("button", { name: "Medicina (teste visual)", exact: true }).click();
  await page.getByRole("button", { name: "Endocrinologia (teste visual)", exact: true }).click();
  await page.getByTestId("clinica-foco-99002").click();
  await expect(page.getByTestId("aviso-referencia-clinica")).toContainText("Clínica inativa");
  await page.getByTestId("clinica-foco-99002").click();
  await expect(page.getByTestId("aviso-referencia-clinica")).toHaveCount(0);
  await page.getByTestId("clinica-foco-99001").click();
  const armazenado = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(armazenado).not.toContain("99001");
  expect(cabecalhos.filter((c) => /x-empresa-id|empresaId=99001/i.test(c))).toHaveLength(0);
});

test("Visões da Plataforma permite nova tentativa após falha temporária", async ({ page }) => {
  const chamadas = await configurarRespostasVisuais(page, { falharPrimeiraLista: true });
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.getByTestId("visoes-busca").click();
  await expect(page.getByRole("alert")).toContainText("503");
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden();
  await page.getByRole("button", { name: "Medicina (teste visual)", exact: true }).click();
  await page.getByRole("button", { name: "Endocrinologia (teste visual)", exact: true }).click();
  await expect(page.getByTestId("clinica-foco-99001")).toBeVisible();
  expect(chamadas.listaClinicas).toBe(2);
});

test("Visões da Plataforma limpa a referência quando muda a sessão do CEO", async ({ page }) => {
  await configurarRespostasVisuais(page, { identidadeMudaComSessao: true });
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  const acionador = page.getByTestId("visoes-busca");
  await acionador.click();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden();
  await page.getByRole("button", { name: "Medicina (teste visual)", exact: true }).click();
  await page.getByRole("button", { name: "Endocrinologia (teste visual)", exact: true }).click();
  await page.getByTestId("clinica-foco-99001").click();
  await expect(page.getByTestId("clinica-foco-99001")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    localStorage.setItem("padcom_collab_token", "visual-only-session-two");
    window.dispatchEvent(new Event("collab-auth-changed"));
  });
  await expect(
    page.getByLabel("Visões da Plataforma", { exact: true }),
  ).toBeVisible();
});

test("Visões da Plataforma abre os ramos ao digitar e Enter escolhe a clínica", async ({ page }) => {
  await configurarRespostasVisuais(page);
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  const campo = page.getByTestId("visoes-busca");
  await campo.click();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden();
  await expect(page.getByTestId("clinica-foco-99001")).toHaveCount(0);
  await campo.fill("aurora");
  await expect(page.getByTestId("clinica-foco-99001").first()).toBeVisible();
  // A árvore continua completa: a outra clínica segue acessível pela rolagem.
  await expect(page.getByTestId("clinica-foco-99002")).toBeVisible();
  await page.getByTestId("clinica-foco-99002").dblclick();
  await expect(page.getByTestId("visoes-lingueta")).toBeHidden();
  await expect(page.getByLabel(/Referência visual: TESTE VISUAL — Clínica Boreal/)).toBeVisible();
  await campo.click();
  await campo.fill("aurora");
  await campo.press("Enter");
  await expect(page.getByTestId("visoes-lingueta")).toBeHidden();
  await expect(page.getByLabel(/Referência visual: TESTE VISUAL — Clínica Aurora/)).toBeVisible();
  await expect(page.getByTestId("aviso-simulacao")).toHaveCount(0);
});
