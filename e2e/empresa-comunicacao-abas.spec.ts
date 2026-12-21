import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Cadastro da empresa: percorre TODAS as abas da empresa 5 (servidor e banco de DESENVOLVIMENTO, sessão real do operador)
 * e falha se alguma aba disparar erro de tela, erro de console ou resposta 5xx. Depois confere a aba "Comunicação".
 *   PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/empresa-comunicacao-abas.spec.ts
 */
const SAIDA = "generated-artifacts/empresa-comunicacao";
mkdirSync(SAIDA, { recursive: true });
const API = "http://localhost:8080/api";

async function sessao(): Promise<{ token: string; prof: unknown }> {
  const r = await fetch(`${API}/collaborator/login`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier: process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN, password: process.env.PAXTER_OPERATOR_PASSWORD }),
  });
  if (r.status !== 200) throw new Error(`Login operacional recusado (HTTP ${r.status}).`);
  const j = (await r.json()) as { token: string; professional?: unknown };
  return { token: j.token, prof: j.professional ?? { id: 0, name: "operador", role: "admin" } };
}

const esconderAviso = (page: Page) => page.addInitScript(() => {
  const por = () => { const st = document.createElement("style"); st.textContent = "#replit-dev-banner{display:none!important}"; (document.head ?? document.documentElement).appendChild(st); };
  if (document.head) por(); else document.addEventListener("DOMContentLoaded", por);
});

for (const [rotulo, width] of [["computador", 1365], ["celular", 390]] as const) {
  test(`todas as abas da empresa abrem sem erro, e a Comunicação mostra os cinco canais (${rotulo})`, async ({ page }) => {
    test.setTimeout(180_000);
    const s = await sessao();
    await page.setViewportSize({ width, height: 1000 });
    await esconderAviso(page);
    await page.addInitScript(([t, p]) => {
      localStorage.setItem("padcom_collab_token", t as string);
      localStorage.setItem("padcom_collab_prof", JSON.stringify(p));
      localStorage.setItem("paxter.theme", "light");
    }, [s.token, s.prof] as const);
    // A lista de empresas dispara centenas de chamadas (uma por linha); bloqueio só as das OUTRAS empresas. A empresa 5 usa o servidor de verdade.
    if (!process.env.SEM_BLOQUEIO) await page.route(/\/api\/(ceo\/empresas\/(?!5\/)\d+\/responsaveis|paxmed-2b\/empresas-simbolos\/(?!5$)\d+)/, (r) => r.fulfill({ json: {} }));

    const erros: string[] = [];
    page.on("pageerror", (e) => erros.push(`pageerror: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error" && !/Clerk|favicon|Failed to load resource/i.test(m.text())) erros.push(`console: ${m.text().slice(0, 200)}`); });
    page.on("response", (r) => { if (r.status() >= 500 || r.status() === 429 || r.status() === 401 || r.status() === 403) erros.push(`HTTP ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });

    await page.goto("/cadastros/empresas");
    await page.getByRole("button", { name: /Editar empresa Instituto Pádua/ }).first().click();
    const dialog = page.getByRole("dialog", { name: /Editar empresa/i });
    const trilho = dialog.getByRole("tablist").first();
    await expect(trilho).toBeVisible();
    const abas = (await trilho.getByRole("tab").allInnerTexts()).map((t) => t.trim().toLowerCase().replace(/^./, (c) => c.toUpperCase()));
    expect(abas).toContain("Comunicação");

    const porAba: Record<string, string[]> = {};
    for (const nome of abas) {
      const antes = erros.length; console.log("ABRINDO:", nome);
      const aba = trilho.getByRole("tab", { name: new RegExp(`^${nome}$`, "i") });
      await aba.scrollIntoViewIfNeeded();
      await aba.click({ timeout: 8000 });
      await expect(aba).toHaveAttribute("aria-selected", "true");
      await page.waitForTimeout(900);
      porAba[nome] = erros.slice(antes);
    }
    console.log("ABAS:", JSON.stringify(Object.fromEntries(Object.entries(porAba).map(([k, v]) => [k, v.length === 0 ? "OK" : v]))));

    await trilho.getByRole("tab", { name: /^Comunicação$/i }).click();
    const aba = dialog.getByTestId("comunicacao-aba");
    await expect(aba).toBeVisible();
    for (const c of ["whatsapp_meta", "whatsapp_api", "telegram", "instagram", "telefone_voz"]) await expect(aba.getByTestId(`canal-${c}`)).toBeVisible();
    await expect(aba.getByTestId("canal-whatsapp_api-identificador")).toHaveValue("+55 (11) 97715-4000");
    await dialog.screenshot({ path: `${SAIDA}/comunicacao-${rotulo}.png` });
    await aba.scrollIntoViewIfNeeded();
    expect(erros, erros.join("\n")).toEqual([]);
  });
}
