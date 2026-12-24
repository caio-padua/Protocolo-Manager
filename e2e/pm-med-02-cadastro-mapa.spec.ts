/** PM-MED-02: cadastro progressivo (aprender, contatos, retomada, serviços) e Mapa PAX (titular x usuário comum). Só DEV, perfis sintéticos. */
import { test, expect, type Page } from "@playwright/test";
import { execSync } from "node:child_process";
const OUT = "docs/auditoria/pm-med-02/evidencias";
const base = "/pax-member-homologacao";
async function entrar(page: Page, chave: string) { await page.goto(base); await page.getByTestId(`pm-perfil-${chave}`).click(); await expect(page.getByTestId("pm-cadastro-progressivo")).toBeVisible(); }
const tokens: { titular?: string; comum?: string } = JSON.parse(execSync("pnpm exec tsx scripts/pm-med-02-tokens-dev.ts", { cwd: "artifacts/api-server", encoding: "utf8" }).trim().split("\n").pop()!);
async function sessao(page: Page, t: string) { await page.addInitScript((tk) => { localStorage.setItem("padcom_collab_token", tk); localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 0, name: "Sessão de teste", role: "executor" })); }, t); }

for (const vp of [{ n: "desktop", w: 1280, h: 900 }, { n: "mobile", w: 390, h: 844 }]) {
  test.describe(vp.n, () => {
    test.use({ viewport: { width: vp.w, height: vp.h } });
    test.beforeAll(async ({ request }) => { await request.post("/api/pax-member/homologacao/reiniciar"); });

    test(`marina: aprender, contato editado, retomada após recarregar, serviços (${vp.n})`, async ({ page }) => {
      await entrar(page, "marina");
      await page.getByTestId("pm-aba-preferencias").click();
      await page.getByLabel("Como prefere aprender").selectOption("video");
      await page.getByRole("button", { name: "Salvar preferências" }).click();
      await expect(page.getByTestId("pm-status")).toContainText("Preferências salvas");
      await page.screenshot({ path: `${OUT}/${vp.n}-1-cadastro-preferencias.png`, fullPage: true });
      await page.getByTestId("pm-aba-contatos").click();
      await page.getByLabel("Contato", { exact: true }).fill("extra.marina@exemplo.invalid"); await page.getByRole("button", { name: "Adicionar contato" }).click();
      await expect(page.getByTestId("pm-status")).toContainText("Contato adicionado");
      await page.getByRole("button", { name: /Editar contato extra.marina/ }).click();
      await page.getByLabel("Novo valor do contato").fill("novo.marina@exemplo.invalid"); await page.getByRole("button", { name: "Salvar", exact: true }).click();
      await expect(page.getByTestId("pm-sec-contatos")).toContainText("novo.marina@exemplo.invalid");
      await page.screenshot({ path: `${OUT}/${vp.n}-2-cadastro-contatos.png`, fullPage: true });
      await page.getByTestId("pm-aba-servicos").click();
      await expect(page.getByTestId("pm-interop-bloqueio-finance")).toContainText("Bloqueado");
      await expect(page.getByTestId("pm-interop-bloqueio-invest")).toContainText("Bloqueado");
      await expect(page.getByTestId("pm-interop-finance").getByRole("button")).toHaveCount(0);
      await page.getByRole("button", { name: "Autorizar compartilhamento" }).click();
      await expect(page.getByTestId("pm-status")).toContainText("Compartilhamento autorizado");
      await page.getByRole("button", { name: "Ver o que seria entregue" }).click();
      const sim = page.getByTestId("pm-interop-simulacao"); await expect(sim).toContainText("simulado: nada foi enviado");
      await expect(sim).not.toContainText(/cpf|@|peso/i);
      await page.screenshot({ path: `${OUT}/${vp.n}-3-cadastro-servicos.png`, fullPage: true });
      // retomada: recarrega e volta
      await page.reload(); await page.getByTestId("pm-perfil-marina").click();
      await expect(page.getByTestId("pm-sec-servicos")).toBeVisible();
      await page.getByRole("button", { name: "Revogar compartilhamento" }).click();
      await expect(page.getByTestId("pm-interop-care")).toContainText("Não compartilhado");
      for (const b of await page.getByTestId("pm-cadastro-progressivo").getByRole("button").all()) { const bb = await b.boundingBox(); if (bb) expect(bb.height).toBeGreaterThanOrEqual(43); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    });

    test(`duas abas: preferências e contato não se sobrescrevem em silêncio; aba velha pede conferência (${vp.n})`, async ({ page, browser }) => {
      await entrar(page, "rafael"); await page.getByTestId("pm-aba-preferencias").click();
      const ctx2 = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, baseURL: "http://127.0.0.1" }); const aba2 = await ctx2.newPage();
      await entrar(aba2, "rafael"); await aba2.getByTestId("pm-aba-preferencias").click();
      await aba2.getByLabel("Como prefere ser chamado(a)").fill("Aba dois"); await aba2.getByRole("button", { name: "Salvar preferências" }).click();
      await expect(aba2.getByTestId("pm-status")).toContainText("Preferências salvas");
      await page.getByLabel("Como prefere ser chamado(a)").fill("Aba um velha"); await page.getByRole("button", { name: "Salvar preferências" }).click();
      await expect(page.getByTestId("pm-status")).toContainText("outra aba");
      await expect(page.getByLabel("Como prefere ser chamado(a)")).toHaveValue("Aba dois");       // recarregou o que a outra aba salvou
      await page.screenshot({ path: `${OUT}/${vp.n}-9-conflito-duas-abas.png`, fullPage: true });
      await ctx2.close();
    });

    test(`02B: prévia some ao revogar (inclusive resposta atrasada); contato longo editável no celular (${vp.n})`, async ({ page }) => {
      await entrar(page, "elisa");
      await page.getByTestId("pm-aba-servicos").click();
      await page.getByRole("button", { name: "Autorizar compartilhamento" }).click(); await expect(page.getByTestId("pm-status")).toContainText("autorizado");
      await page.getByRole("button", { name: "Ver o que seria entregue" }).click(); await expect(page.getByTestId("pm-interop-simulacao")).toBeVisible();
      await page.getByRole("button", { name: "Revogar compartilhamento" }).click(); await expect(page.getByTestId("pm-status")).toContainText("revogado");
      await expect(page.getByTestId("pm-interop-simulacao")).toHaveCount(0);
      // resposta atrasada: pedida antes de revogar, chega depois
      await page.getByRole("button", { name: "Autorizar compartilhamento" }).click(); await expect(page.getByTestId("pm-status")).toContainText("autorizado");
      await page.route("**/interop/care/simulacao", async (rt) => { await new Promise((r) => setTimeout(r, 1500)); await rt.continue(); });
      await page.getByRole("button", { name: "Ver o que seria entregue" }).click();
      await page.getByRole("button", { name: "Revogar compartilhamento" }).click(); await expect(page.getByTestId("pm-status")).toContainText("revogado");
      await page.waitForTimeout(2500); await expect(page.getByTestId("pm-interop-simulacao")).toHaveCount(0);
      await page.unroute("**/interop/care/simulacao");
      // contato longo
      await page.getByTestId("pm-aba-contatos").click();
      const longo = "nome.muito.comprido.para.testar.quebra.de.linha@dominio-de-teste-muito-longo.exemplo.invalid";
      await page.getByLabel("Contato", { exact: true }).fill(longo); await page.getByRole("button", { name: "Adicionar contato" }).click(); await expect(page.getByTestId("pm-status")).toContainText("Contato adicionado");
      await page.getByRole("button", { name: /Editar contato nome.muito/ }).click();
      const campo = page.getByLabel("Novo valor do contato"); const cb = (await campo.boundingBox())!;
      expect(cb.width).toBeGreaterThanOrEqual(Math.min(260, vp.w - 80)); expect(cb.x + cb.width).toBeLessThanOrEqual(vp.w + 1);
      for (const nome of ["Salvar", "Cancelar"]) { const bb = (await page.getByRole("button", { name: nome, exact: true }).boundingBox())!; expect(bb.x).toBeGreaterThanOrEqual(0); expect(bb.x + bb.width).toBeLessThanOrEqual(vp.w + 1); expect(bb.height).toBeGreaterThanOrEqual(43); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await page.screenshot({ path: `${OUT}/${vp.n}-10-editar-contato-longo.png`, fullPage: true });
    });

    test(`elisa e rafael abrem sem erro e com cadastro próprio (${vp.n})`, async ({ page }) => {
      await entrar(page, "elisa"); await expect(page.getByTestId("pm-status")).not.toContainText(/erro/i);
      await page.screenshot({ path: `${OUT}/${vp.n}-4-elisa-incompleta.png`, fullPage: true });
      await entrar(page, "rafael"); await page.getByTestId("pm-aba-servicos").click(); await expect(page.getByTestId("pm-interop-care")).toBeVisible();
    });

    test(`mapa: titular vê, clica e lê; menu esquerdo (${vp.n})`, async ({ page }) => {
      await sessao(page, tokens.titular!); await page.goto("/pax-organograma");
      const mapa = page.getByTestId("mapa-pax"); await expect(mapa).toBeVisible();
      await expect(page.getByTestId("mapa-versao")).toContainText("1.0.0");
      await expect(page.getByTestId("mapa-legenda")).toContainText("Planejado");
      if (vp.n === "mobile") {   // PM-MED-02A: raiz visível dentro da tela, árvore vertical, detalhe logo abaixo do item tocado
        await expect(page.getByTestId("mapa-arvore-vertical")).toBeVisible();
        const bb = (await page.getByTestId("mapa-no-padcom").boundingBox())!; expect(bb.x).toBeGreaterThanOrEqual(0); expect(bb.x + bb.width).toBeLessThanOrEqual(391); expect(bb.height).toBeGreaterThanOrEqual(43);
        await page.screenshot({ path: `${OUT}/mobile-7-mapa-topo-arvore-vertical.png` });
      }
      await page.getByTestId("mapa-no-finance").click();
      if (vp.n === "mobile") { const d = (await page.getByTestId("mapa-detalhe").boundingBox())!; expect(d.x).toBeGreaterThanOrEqual(0); expect(d.x + d.width).toBeLessThanOrEqual(391); await page.getByTestId("mapa-detalhe").scrollIntoViewIfNeeded(); await expect(page.getByTestId("mapa-detalhe")).toBeInViewport(); await page.screenshot({ path: `${OUT}/mobile-8-mapa-detalhe-finance.png` }); }
      await expect(page.getByTestId("mapa-detalhe")).toContainText("R$ 90,00 livres + R$ 10,00 guardados");
      await expect(page.getByTestId("mapa-monetizacao")).toContainText("R$ 430,00");
      await expect(page.getByTestId("mapa-proxima-prioridade")).toContainText("PAX Odonto");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await page.getByTestId("mapa-no-padcom").click(); await mapa.screenshot({ path: `${OUT}/${vp.n}-5-mapa-pax.png` });
      if (vp.n === "desktop") await expect(page.locator("nav a[href$='/pax-organograma']").first()).toContainText("Mapa PAX");
    });

    test(`mapa: usuário comum não vê item no menu e é barrado no acesso direto (${vp.n})`, async ({ page }) => {
      await sessao(page, tokens.comum!); await page.goto("/pax-organograma");
      await expect(page.getByTestId("acesso-restrito-titular")).toBeVisible(); await expect(page.getByTestId("mapa-pax")).toHaveCount(0);
      if (vp.n === "desktop") await expect(page.locator("nav a[href$='/pax-organograma']")).toHaveCount(0);
      const r = await page.request.get("/api/ceo/pax-mapa", { headers: { Authorization: `Bearer ${tokens.comum}` } }); expect(r.status()).toBe(403);
      await page.screenshot({ path: `${OUT}/${vp.n}-6-mapa-bloqueado-usuario-comum.png` });
    });
  });
}
