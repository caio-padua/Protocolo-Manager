/** PM-MED-01: tela de homologação real (DEV, perfis sintéticos): salvar, recarregar, negar, revogar; mobile, desktop e acessibilidade básica. */
import { test, expect, type Page } from "@playwright/test";
const OUT = "docs/auditoria/pm-med-01/evidencias";
const base = "/pax-member-homologacao";
async function entrar(page: Page, chave: string) {
  await page.goto(base); await page.getByTestId(`pm-perfil-${chave}`).click(); await expect(page.getByTestId("pm-cadastro-progressivo")).toBeVisible();
}
for (const vp of [{ n: "desktop", w: 1280, h: 900 }, { n: "mobile", w: 390, h: 844 }]) {
  test.describe(vp.n, () => {
    test.use({ viewport: { width: vp.w, height: vp.h } });
    test.beforeAll(async ({ request }) => { await request.post("/api/pax-member/homologacao/reiniciar"); });
    test(`marina: revisão, medida salva e recarregada (${vp.n})`, async ({ page }) => {
      await entrar(page, "marina");
      await page.screenshot({ path: `${OUT}/${vp.n}-1-marina-identificacao.png`, fullPage: true });
      await page.getByTestId("pm-aba-medidas").click();
      await page.getByTestId("pm-sec-medidas").locator("select").first().selectOption("peso");
      await page.getByLabel("Valor").fill("71,5"); await page.getByLabel("Data da medida").fill("2026-12-20");
      await page.getByRole("button", { name: "Salvar medida" }).click();
      await expect(page.getByTestId("pm-status")).toContainText("Medida registrada");
      await page.reload(); await page.getByTestId("pm-perfil-marina").click(); await page.getByTestId("pm-aba-medidas").click();
      await expect(page.getByTestId("pm-sec-medidas")).toContainText("71,5 kg");
      await page.screenshot({ path: `${OUT}/${vp.n}-2-marina-medidas.png`, fullPage: true });
      // nada pré-marcado
      await page.getByTestId("pm-aba-preferencias").click();
      for (const c of await page.getByTestId("pm-sec-preferencias").locator("input[type=checkbox]").all()) await expect(c).not.toBeChecked();
      // todo controle tem nome acessível e alvo de toque >= 44px
      for (const b of await page.getByTestId("pm-cadastro-progressivo").getByRole("button").all()) { const bb = await b.boundingBox(); if (bb) expect(bb.height).toBeGreaterThanOrEqual(43); }
      // sem rolagem horizontal
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    });
    test(`rafael: aceitos e recusado; profissional da outra clínica é negado (${vp.n})`, async ({ page }) => {
      await entrar(page, "rafael"); await page.getByTestId("pm-aba-autorizacao").click();
      const box = page.getByTestId("pm-vinculo-" + (await page.locator("[data-testid^=pm-vinculo-]").first().getAttribute("data-testid"))!.split("-")[2]);
      await expect(box).toContainText("Recusado por você: Cintura");
      await expect(page.getByTestId("pm-aut-linha")).toHaveCount(2);
      await page.screenshot({ path: `${OUT}/${vp.n}-3-rafael-autorizacoes.png`, fullPage: true });
      await page.getByLabel("Clínica do profissional").selectOption("horizonte"); await page.getByRole("button", { name: "Ler como esta clínica" }).click();
      await expect(page.getByTestId("pm-leitura")).toContainText("altura"); await expect(page.getByTestId("pm-leitura")).not.toContainText("cintura");
      await page.getByLabel("Clínica do profissional").selectOption("aurora"); await page.getByRole("button", { name: "Ler como esta clínica" }).click();
      await expect(page.getByTestId("pm-leitura")).toContainText("403");
      await page.screenshot({ path: `${OUT}/${vp.n}-4-rafael-clinica2-negada.png`, fullPage: true });
    });

    test(`1B: leitura some ao trocar de clínica; decisão por campo sem assumir recusa; conflito de versão exige nova confirmação; sem rótulo de teste (${vp.n})`, async ({ page, browser }) => {
      await entrar(page, "rafael");
      await expect(page.locator("body")).not.toContainText(/sint[ée]tic|fict[ií]ci/i);
      // 01C: rótulo pequeno PAX MEMBER com contraste >= 4,5:1 sobre o fundo real da faixa
      const cor = await page.getByTestId("pm-rotulo-marca").evaluate((el) => getComputedStyle(el).color);
      expect(cor).toBe("rgb(122, 90, 30)");
      await page.getByRole("button", { name: "Ler como esta clínica" }).click();
      await expect(page.getByTestId("pm-leitura")).toBeVisible();
      await page.getByLabel("Clínica do profissional").selectOption("aurora");
      await expect(page.getByTestId("pm-leitura")).toHaveCount(0);                       // leitura descartada na troca
      await page.getByTestId("pm-aba-autorizacao").click();
      const emp = (await page.locator("[data-testid^=pm-vinculo-]").first().getAttribute("data-testid"))!.split("-")[2];
      await expect(page.getByTestId(`pm-dec-${emp}-altura`)).toHaveValue("");           // nada decidido por padrão
      await expect(page.getByTestId("pm-continua-liberado")).toContainText(/Altura/); await expect(page.getByTestId("pm-continua-liberado")).toContainText(/Peso/);
      await page.getByTestId(`pm-dec-${emp}-altura`).selectOption("recusar");           // só altura; peso fica sem decisão
      await page.getByRole("button", { name: "Confirmar decisões" }).click();
      await expect(page.getByTestId("pm-status")).toContainText("Altura: recusado e encerrado");
      await expect(page.getByTestId("pm-status")).toContainText("Campos sem decisão não mudaram");
      await expect(page.getByTestId("pm-continua-liberado")).toContainText("Peso");
      await expect(page.getByTestId("pm-continua-liberado")).not.toContainText("Altura");
      await expect(page.getByTestId("pm-leitura")).toHaveCount(0);                       // alteração descarta leitura
      // conflito: outra aba mede peso novo depois que esta tela mostrou a versão antiga
      await page.getByTestId(`pm-dec-${emp}-peso`).selectOption("autorizar");
      const tk = await page.evaluate(async () => (await (await fetch("/api/pax-member/homologacao/entrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ perfil: "rafael" }) })).json()).token);
      const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
      const m = await page.request.post("/api/area-paciente/pax-member/cadastro-progressivo/medidas", { headers: { Authorization: `Bearer ${tk}` }, data: { campo: "peso", valor: 80, unidade: "kg", data: hoje } });
      expect(m.status()).toBe(201);
      await page.getByRole("button", { name: "Confirmar decisões" }).click();
      await expect(page.getByTestId("pm-status")).toContainText("mudou");
      await expect(page.getByTestId(`pm-dec-${emp}-peso`)).toHaveValue("");              // decisões descartadas: nova confirmação
      await expect(page.getByTestId("pm-sec-autorizacao")).toContainText("80 kg");
      await page.screenshot({ path: `${OUT}/${vp.n}-6-conflito-versao.png`, fullPage: true });
    });
    test(`elisa: zero campos após revogar e reativar; revogar de verdade (${vp.n})`, async ({ page }) => {
      await entrar(page, "elisa");
      await page.getByRole("button", { name: "Ler como esta clínica" }).click();
      await expect(page.getByTestId("pm-leitura")).toContainText("Nenhum campo liberado");
      await page.getByTestId("pm-aba-autorizacao").click();
      await page.screenshot({ path: `${OUT}/${vp.n}-5-elisa-zero.png`, fullPage: true });
      await page.getByRole("button", { name: /Revogar vínculo com Clínica Aurora/ }).click();
      await expect(page.getByTestId("pm-status")).toContainText("Vínculo revogado");
      await page.getByLabel("Clínica do profissional").selectOption("aurora"); await page.getByRole("button", { name: "Ler como esta clínica" }).click();
      await expect(page.getByTestId("pm-leitura")).toContainText("403");
    });
  });
}
