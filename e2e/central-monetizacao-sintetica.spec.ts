/** Testes de interface com respostas sintéticas; não provam integração financeira real. */
import { test, expect, type Page } from "@playwright/test";

async function preparar(page: Page, opts: { erroMatriz?: boolean; recusaPlanos?: boolean; statusPlanos?: number; redePlanos?: boolean; owner?: boolean; simular?: boolean; paginas?: boolean } = {}) {
  await page.addInitScript(() => localStorage.setItem("padcom_collab_token", "sessao-sintetica"));
  let plano = {
    id: 10, nome: "Plano sintético", descricao: null, status: "rascunho", gratuito: false,
    precoCentavos: 3250, periodicidade: "mensal", franquiaQtd: null as number | null, franquiaUnidade: null as string | null,
    franquiaPeriodo: null as string | null, precoExcedenteCentavos: null, descontoExcedentePct: 12.55,
    beneficios: [], termoAceite: null, assinaturasPorAmbiente: [{ ambiente: "teste", status: "ativa", quantidade: 1 }],
  };
  if (opts.simular) plano = { ...plano, status: "ativo", franquiaQtd: 10, franquiaUnidade: "mensagens", franquiaPeriodo: "mensal" };
  const escritas: string[] = [];
  const consultas: string[] = [];
  const simulacoes: unknown[] = [];
  await page.route("**/api/**", async route => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();
    if (pathname === "/api/collaborator/me") return route.fulfill({ json: { professional: {
      id: 41, name: "Colaborador sintético", role: "admin", category: "admin", isPlatformOwner: opts.owner ?? true,
    } } });
    if (pathname === "/api/settings/governanca") {
      if (method === "PUT") { escritas.push(pathname); return route.fulfill({ json: { matriz: {} } }); }
      return route.fulfill({ status: opts.erroMatriz ? 503 : 200, json: opts.erroMatriz ? { error: "teste" } : { matriz: {} } });
    }
    if (pathname === "/api/paxcare/planos") {
      consultas.push(pathname);
      if (opts.redePlanos) return route.abort("failed");
      if (opts.statusPlanos) return route.fulfill({ status: opts.statusPlanos, json: { error: "negado" } });
      if (opts.recusaPlanos) return route.fulfill({ status: 403, json: { error: "negado" } });
      return route.fulfill({ json: [plano] });
    }
    if (pathname === "/api/paxcare/planos/simular" && method === "POST") {
      const dados = route.request().postDataJSON();
      simulacoes.push(dados);
      const ref = dados.precoReferenciaCentavos === null ? null : dados.precoReferenciaCentavos * 15;
      return route.fulfill({ json: { periodo: "mensal", unidade: "mensagens", quantidade: 15, referenciaCentavos: ref,
        planos: [{ id: 10, nome: plano.nome, disponivel: true, dentroFranquia: 10, unidadesExcedentes: 5, assinaturaCentavos: 0,
          excedenteCentavos: 500, totalCentavos: 500, economiaHipoteticaCentavos: ref === null ? null : ref - 500 }] } });
    }
    if (pathname === "/api/paxcare/assinaturas") {
      const u = new URL(route.request().url());
      const ambiente = u.searchParams.get("ambiente");
      const pagina = Number(u.searchParams.get("pagina"));
      return route.fulfill({ json: { ambiente, pagina, temProxima: Boolean(opts.paginas && ambiente === "teste" && pagina === 1),
        assinaturas: ambiente === "teste" ? [{ id: pagina, cliente: pagina === 1 ? "Cliente sintético" : "Segundo cliente sintético", plano_aceito: "Plano aceito sintético",
          status: "ativa", ambiente: "teste", aceite_em: "2026-12-07T12:00:00Z", cobranca_status: "pendente_integracao" }] : [] } });
    }
    if (pathname === "/api/paxcare/consumo-resumo") {
      const u = new URL(route.request().url());
      const ambiente = u.searchParams.get("ambiente");
      return route.fulfill({ json: { ambiente, pagina: Number(u.searchParams.get("pagina")), temProxima: false,
        consumo: ambiente === "teste" ? [{ plano_id: 10, plano: "Plano aceito sintético", unidade: "mensagens", periodo: "2026-11", quantidade: "1500" }] : [] } });
    }
    if (pathname === "/api/paxcare/planos/10" && method === "PATCH") {
      escritas.push(pathname);
      plano = { ...plano, ...route.request().postDataJSON() };
      return route.fulfill({ json: plano });
    }
    return route.fulfill({ status: 404, json: { error: "não usado neste teste" } });
  });
  return { escritas, consultas, simulacoes };
}

test("simulador declara projeção e envia somente os parâmetros escolhidos", async ({ page }) => {
  const { simulacoes, escritas } = await preparar(page, { simular: true });
  await page.goto("/paxcare-planos");
  await page.getByLabel("Unidade cadastrada").selectOption("mensagens");
  await page.getByLabel("Quantidade projetada").fill("15");
  await page.getByLabel(/Preço de referência por unidade/).fill("2,00");
  await page.getByRole("button", { name: "Calcular projeção" }).click();
  await expect(page.getByTestId("paxcare-simulacao")).toContainText("Projeção para");
  await page.getByTestId("paxcare-simulacao").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/central-simulacao-computador.png" });
  expect(simulacoes).toEqual([{ periodo: "mensal", unidade: "mensagens", quantidade: 15, precoReferenciaCentavos: 200 }]);
  expect(escritas).toEqual([]);
  await page.getByLabel("Quantidade projetada").fill("16");
  await expect(page.getByTestId("paxcare-simulacao")).toHaveCount(0);
  await page.getByLabel("Quantidade projetada").fill("15");
  await page.getByRole("button", { name: "Calcular projeção" }).click();
  await expect(page.getByTestId("paxcare-simulacao")).toBeVisible();
  await page.getByText("Nome", { exact: true }).locator("..").locator("input").fill("Nome alterado");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByTestId("paxcare-comparacao")).toContainText("Nome alterado");
  await expect(page.getByTestId("paxcare-simulacao")).toHaveCount(0);
});

test("simulador no celular mantém os resultados em área rolável", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparar(page, { simular: true });
  await page.goto("/paxcare-planos");
  await page.getByLabel("Unidade cadastrada").selectOption("mensagens");
  await page.getByLabel("Quantidade projetada").fill("15");
  await page.getByRole("button", { name: "Calcular projeção" }).click();
  await expect(page.getByTestId("paxcare-simulacao")).toBeVisible();
  await page.getByTestId("paxcare-simulacao").scrollIntoViewIfNeeded();
  await page.screenshot({ path: "/tmp/central-simulacao-celular.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("simulador recusa resposta incompleta", async ({ page }) => {
  await preparar(page, { simular: true });
  await page.route("**/api/paxcare/planos/simular", route => route.fulfill({ json: { planos: null } }));
  await page.goto("/paxcare-planos");
  await page.getByLabel("Unidade cadastrada").selectOption("mensagens");
  await page.getByLabel("Quantidade projetada").fill("15");
  await page.getByRole("button", { name: "Calcular projeção" }).click();
  await expect(page.getByRole("alert")).toContainText("projeção inválida");
  await expect(page.getByTestId("paxcare-simulacao")).toHaveCount(0);
});

test("assinaturas separam ambientes e limpam dados na troca de sessão", async ({ page }) => {
  await preparar(page, { simular: true });
  await page.goto("/paxcare-planos");
  await page.getByRole("button", { name: "Consultar assinaturas" }).click();
  await expect(page.getByTestId("paxcare-assinaturas")).toContainText("Cliente sintético");
  await expect(page.getByTestId("paxcare-assinaturas")).toContainText("Pendente de integração");
  await page.getByRole("combobox", { name: "Ambiente" }).selectOption("real");
  await expect(page.getByTestId("paxcare-assinaturas")).toContainText("Nenhuma assinatura registrada");
  await expect(page.getByText("Cliente sintético", { exact: true })).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("collab-auth-changed")));
  await expect(page.getByTestId("paxcare-assinaturas")).toHaveCount(0);
});

test("assinaturas navegam páginas sem misturar resultados", async ({ page }) => {
  await preparar(page, { simular: true, paginas: true });
  await page.goto("/paxcare-planos");
  await page.getByRole("button", { name: "Consultar assinaturas" }).click();
  await expect(page.getByTestId("paxcare-assinaturas")).toContainText("Cliente sintético");
  await page.getByRole("button", { name: "Próxima página" }).click();
  await expect(page.getByTestId("paxcare-assinaturas")).toContainText("Segundo cliente sintético");
  await page.getByRole("button", { name: "Página anterior" }).click();
  await expect(page.getByTestId("paxcare-assinaturas")).toContainText("Cliente sintético");
});

test("assinaturas recusadas não são exibidas como lista vazia", async ({ page }) => {
  await preparar(page, { simular: true });
  await page.route("**/api/paxcare/assinaturas?*", route => route.fulfill({ status: 403, json: { error: "negado" } }));
  await page.goto("/paxcare-planos");
  await page.getByRole("button", { name: "Consultar assinaturas" }).click();
  await expect(page.getByRole("alert")).toContainText("Acesso restrito ao titular");
  await expect(page.getByText(/Nenhuma assinatura registrada/)).toHaveCount(0);
});

test("consumo separa ambiente, período e unidade sem chamar quantidade de receita", async ({ page }) => {
  await preparar(page, { simular: true });
  await page.goto("/paxcare-planos");
  await page.getByRole("button", { name: "Consultar consumo" }).click();
  await expect(page.getByTestId("paxcare-consumo")).toContainText("1.500");
  await expect(page.getByTestId("paxcare-consumo")).toContainText("11/2026");
  await expect(page.getByTestId("paxcare-consumo")).toContainText("mensagens");
  await page.getByRole("combobox", { name: "Ambiente do consumo" }).selectOption("real");
  await expect(page.getByTestId("paxcare-consumo")).toContainText("Nenhum consumo registrado");
  await expect(page.getByText("1.500", { exact: true })).toHaveCount(0);
});

test("consumo preserva quantidade grande e não transforma erro em lista vazia", async ({ page }) => {
  await preparar(page, { simular: true });
  await page.route("**/api/paxcare/consumo-resumo?*", route => route.fulfill({ json: {
    ambiente: "teste", pagina: 1, temProxima: false,
    consumo: [{ plano_id: 10, plano: "Sintético", unidade: "mensagens", periodo: "2026-11", quantidade: "9007199254740993" }],
  } }));
  await page.goto("/paxcare-planos");
  await page.getByRole("button", { name: "Consultar consumo" }).click();
  await expect(page.getByTestId("paxcare-consumo")).toContainText("9.007.199.254.740.993");
  await page.unroute("**/api/paxcare/consumo-resumo?*");
  await page.route("**/api/paxcare/consumo-resumo?*", route => route.fulfill({ status: 403, json: { error: "negado" } }));
  await page.getByRole("button", { name: "Fechar consumo" }).click();
  await page.getByRole("button", { name: "Consultar consumo" }).click();
  await expect(page.getByRole("alert")).toContainText("Acesso restrito ao titular");
  await expect(page.getByText(/Nenhum consumo registrado/)).toHaveCount(0);
});

for (const [dispositivo, viewport] of [
  ["computador", { width: 1365, height: 900 }],
  ["celular", { width: 390, height: 844 }],
] as const) {
  test(`${dispositivo}: alterna sem perder edição da matriz e salva plano pelo serviço`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const { escritas, consultas } = await preparar(page);
    await page.goto("/cadastros/governanca");
    const chave = page.locator('button[aria-label^="Permissão "]').first();
    await expect(chave).toBeEnabled({ timeout: 20000 });
    await chave.click();
    await expect(chave).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("tab-paxcare").click();
    await expect(page.getByTestId("paxcare-comparacao")).toContainText("Plano sintético");
    await expect(page.getByTestId("paxcare-comparacao")).toContainText("não informado");
    await expect(page.getByTestId("paxcare-comparacao")).toContainText("12,55%");
    await expect(page.getByTestId("paxcare-comparacao")).toContainText("teste · ativa");
    await page.screenshot({ path: `/tmp/central-monetizacao-${dispositivo}.png` });
    const descricao = page.getByText("Descrição", { exact: true }).locator("..").locator("textarea");
    await descricao.fill("Descrição sintética alterada");
    await page.getByTestId("tab-paxmed").click();
    await page.getByTestId("tab-paxcare").click();
    await expect(descricao).toHaveValue("Descrição sintética alterada");
    const nome = page.getByText("Nome", { exact: true }).locator("..").locator("input");
    await nome.fill("Plano alterado");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Plano salvo.", { exact: true })).toBeVisible();
    await expect(page.getByTestId("paxcare-comparacao")).toContainText("Plano alterado");
    expect(consultas.length).toBeGreaterThanOrEqual(2);
    expect(escritas).toEqual(["/api/paxcare/planos/10"]);
    await page.getByTestId("tab-paxmed").click();
    await expect(chave).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("link-catalogo-paxmed")).toHaveAttribute("href", "/licenciado");
  });
}

test("falhas de permissão não viram matriz salva ou catálogo vazio", async ({ page }) => {
  const { escritas } = await preparar(page, { erroMatriz: true, recusaPlanos: true, owner: false });
  await page.goto("/cadastros/governanca");
  await expect(page.getByText(/não entregou as liberações/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /salvar liberações/i })).toBeDisabled();
  await page.getByTestId("tab-paxcare").click();
  await expect(page.getByTestId("paxcare-erro")).toContainText("Acesso recusado");
  await expect(page.getByText(/Nenhum plano cadastrado/)).toHaveCount(0);
  expect(escritas).toEqual([]);
});

for (const [descricao, opcoes, mensagem] of [
  ["sessão expirada", { statusPlanos: 401 }, /sessão de colaborador ausente/i],
  ["rede indisponível", { redePlanos: true }, /sem conexão com o servidor/i],
] as const) {
  test(`${descricao} não é apresentada como catálogo vazio`, async ({ page }) => {
    const { escritas } = await preparar(page, opcoes);
    await page.goto("/paxcare-planos");
    await expect(page.getByTestId("paxcare-erro")).toContainText(mensagem);
    await expect(page.getByText(/Nenhum plano cadastrado/)).toHaveCount(0);
    expect(escritas).toEqual([]);
  });
}
