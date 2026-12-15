/**
 * Protético Pax (apresentação do PAX Odonto 4D): item no menu lateral, simulador de tempo, cara e coroa e visão do dono.
 * Tela só de simulação: nenhuma chamada de escrita à API. Sessão simulada com dados sintéticos.
 */
import { test, expect, type Page } from "@playwright/test";

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const PROF = { id: 1, name: "Gestora Sintética", role: "admin" };

async function sessao(page: Page) {
  await page.addInitScript((p) => {
    localStorage.setItem("padcom_collab_token", "e2e-fake-token");
    localStorage.setItem("padcom_collab_prof", JSON.stringify(p));
  }, PROF);
  await page.route("**/api/collaborator/me", (r) => r.fulfill(json({ professional: PROF })));
}

for (const vp of [{ nome: "celular", width: 390, height: 844 }, { nome: "desktop", width: 1280, height: 900 }]) {
  test.describe(`Protético Pax — ${vp.nome}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("menu abre a tela; a conta do exemplo fecha em 6 h 40 min para 36 min", async ({ page }) => {
      await sessao(page);
      const escritas: string[] = [];
      page.on("request", (r) => { if (r.url().includes("/api/") && r.method() !== "GET") escritas.push(`${r.method()} ${r.url()}`); });
      await page.goto("/protetico-pax");
      await expect(page.getByTestId("protetico-pax")).toBeVisible({ timeout: 20000 });
      if (vp.width < 768) await page.locator("div.md\\:hidden button").first().click();
      await expect(page.locator('a[href$="/protetico-pax"]')).toHaveCount(1);
      await expect(page.locator('a[href$="/protetico-pax"]').first()).toContainText("Protético Pax");
      if (vp.width < 768) await page.keyboard.press("Escape");

      // Exemplo: 10 lentes x 40 min com meta de 91% (a faixa de minutos começa em 35; ajustamos para 40).
      const minutos = page.locator("#pp-minutos-faixa");
      await minutos.focus();
      for (let i = 0; i < 5; i += 1) await page.keyboard.press("ArrowRight");
      await expect(page.getByLabel("6 horas e 40 minutos").first()).toBeVisible();
      await expect(page.getByLabel("0 horas e 36 minutos").first()).toBeVisible();
      await expect(page.getByTestId("pp-economia-caso")).toContainText("6");
      await expect(page.getByTestId("pp-economia-caso")).toContainText("04");

      // Zerar a automação: nada é devolvido.
      const auto = page.locator("#pp-automacao-faixa");
      await auto.focus();
      await page.keyboard.press("Home");
      await expect(page.getByTestId("pp-economia-caso")).toContainText("0");
      await expect(page.getByLabel("6 horas e 40 minutos")).toHaveCount(2);

      expect(escritas).toEqual([]);
    });

    test("cara e coroa visíveis; visão do dono começa oculta e calcula a taxa", async ({ page }) => {
      await sessao(page);
      await page.goto("/protetico-pax");
      await expect(page.getByTestId("pp-cara")).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId("pp-coroa")).toBeVisible();
      await expect(page.getByText("precisa ter a licença Coroa")).toBeVisible();
      await expect(page.getByTestId("pp-interna-conteudo")).toHaveCount(0);

      const botao = page.getByTestId("pp-interna");
      const antes = await botao.boundingBox();
      await botao.click();
      const depois = await botao.boundingBox();
      expect(depois?.x).toBe(antes?.x); // botão não muda de lugar (Lei do lugar fixo)
      await expect(botao).toContainText("Visão do dono");
      await expect(page.getByTestId("pp-interna-conteudo")).toBeVisible();
      // 8 casos x 10 lentes x R$ 1.200,00 x 5% = R$ 4.800
      await expect(page.getByTestId("pp-taxa-mes")).toContainText("4.800");
    });
  });
}
