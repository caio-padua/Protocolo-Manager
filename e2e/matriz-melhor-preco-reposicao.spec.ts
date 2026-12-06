import { test, expect } from "@playwright/test";

// Painel "Melhor Preço e Reposição" na Matriz. Lê dados reais do ambiente de desenvolvimento.
// Única gravação: troca o mínimo de uma substância e devolve o valor original no fim.
for (const [nome, viewport] of [["desktop", { width: 1440, height: 900 }], ["celular", { width: 390, height: 844 }]] as const) {
  test(`matriz - painel Melhor Preco e Reposicao (${nome})`, async ({ page, request }) => {
    test.setTimeout(150_000);
    const identifier = process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN;
    const password = process.env.PAXTER_OPERATOR_PASSWORD;
    if (!identifier || !password) throw new Error("Credenciais operacionais não configuradas.");
    const login = await request.post("/api/collaborator/login", { data: { identifier, password } });
    expect(login.status()).toBe(200);
    const session = await login.json();
    await page.setViewportSize(viewport);
    await page.addInitScript(({ token, professional }) => {
      localStorage.setItem("padcom_collab_token", token);
      localStorage.setItem("padcom_collab_prof", JSON.stringify(professional));
    }, session);
    await page.goto("/matriz-fornecedores");
    const painel = page.getByTestId("painel-melhor-preco-reposicao");
    await painel.scrollIntoViewIfNeeded({ timeout: 60_000 });
    await expect(painel).toBeVisible();
    await expect(painel.getByRole("table", { name: "Estoque e limites por substância" })).toBeVisible({ timeout: 30_000 });
    const linhas = painel.getByRole("table", { name: "Estoque e limites por substância" }).getByRole("row");
    expect(await linhas.count()).toBeGreaterThan(200); // 246 substâncias + cabeçalho

    // Alinhamento: cada coluna do cabeçalho começa no mesmo x da célula da primeira linha.
    if (nome === "desktop") {
      const xs = async (row: number) => linhas.nth(row).locator(":scope > *").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
      const cab = await xs(0), l1 = await xs(1), l2 = await xs(2);
      expect(l1).toEqual(cab); expect(l2).toEqual(cab);
      const sobra = await painel.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(sobra).toBeLessThanOrEqual(1);
    }
    await expect(painel.getByRole("columnheader", { name: /Estoque Comprometido/ }).first()).toBeVisible();
    await expect(painel.getByRole("columnheader", { name: /Estoque Real/ }).first()).toBeVisible();
    await expect(painel.getByRole("columnheader", { name: /Estoque Vendável/ }).first()).toBeVisible();

    // Mínimo e máximo editáveis (valor devolvido ao final).
    const min = painel.getByLabel(/^Estoque mínimo de /).first();
    const antes = await min.inputValue();
    const novo = String(Number(antes) + 1);
    const resp = page.waitForResponse((r) => r.url().includes("/api/compras/limites/") && r.request().method() === "PUT");
    await min.fill(novo); await min.blur();
    expect((await resp).status()).toBe(200);
    await expect(min).toHaveValue(novo);
    const volta = page.waitForResponse((r) => r.url().includes("/api/compras/limites/") && r.request().method() === "PUT");
    await min.fill(antes); await min.blur();
    expect((await volta).status()).toBe(200);

    // Mínimo maior que o máximo é recusado sem gravar.
    const max = painel.getByLabel(/^Estoque máximo de /).first();
    const vMax = await max.inputValue();
    await min.fill(String(Number(vMax) + 5)); await min.blur();
    await expect(min).toHaveValue(antes, { timeout: 15_000 });

    // Maximizar e reduzir a faixa 1.
    const botaoMax = painel.getByRole("button", { name: /Maximizar a faixa Estoque e limites/ });
    await botaoMax.click();
    await expect(painel.locator('[data-faixa="a"]')).toHaveAttribute("data-max", "1");
    await page.screenshot({ path: `/tmp/reposicao-${nome}-maximizada.png` });
    await painel.getByRole("button", { name: /Reduzir a faixa Estoque e limites/ }).click();
    await expect(painel.locator('[data-faixa="a"]')).toHaveAttribute("data-max", "0");

    await expect(painel.getByRole("table", { name: "Cotações dos itens a repor" })).toBeVisible();
    await painel.locator('[data-faixa="b"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/reposicao-${nome}-cotacoes.png` });
    await expect(painel.getByRole("button", { name: "Gerar todos os pedidos" })).toBeVisible();
    await painel.locator('[data-faixa="c"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/reposicao-${nome}-pedidos.png` });
  });
}
