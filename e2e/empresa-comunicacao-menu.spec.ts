import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Menu lateral em 4 gavetas + tela "Canais da clínica" com número EDITÁVEL (servidor e banco de DESENVOLVIMENTO, sessão real, sem mocks).
 *   PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/empresa-comunicacao-menu.spec.ts
 * O número original do WhatsApp por API da empresa 5 é gravado antes e SEMPRE restaurado no fim.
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
const H = (t: string) => ({ "content-type": "application/json", authorization: `Bearer ${t}` });
type Canal = { canal: string; identificador: string; ativo: boolean; nomeExibicao: string; nomeAutomatico: boolean; observacao: string };
async function canais(t: string, emp: number): Promise<Canal[]> {
  const r = await fetch(`${API}/empresas/${emp}/comunicacao`, { headers: H(t) });
  return ((await r.json()) as { canais: Canal[] }).canais;
}
const esconderAviso = (page: Page) => page.addInitScript(() => {
  const por = () => { const st = document.createElement("style"); st.textContent = "#replit-dev-banner{display:none!important}"; (document.head ?? document.documentElement).appendChild(st); };
  if (document.head) por(); else document.addEventListener("DOMContentLoaded", por);
});

test("menu em 4 gavetas e número editável pela tela Canais da clínica", async ({ page }) => {
  test.setTimeout(120_000);
  const s = await sessao();
  const antes = (await canais(s.token, 5)).find((c) => c.canal === "whatsapp_api")!;
  const original = antes.identificador; // ex.: 5511977154000
  expect(original, "o número oficial deve existir antes do teste").toMatch(/^55\d{10,11}$/);
  const NOVO = "(11) 97715-4001", NOVO_BONITO = "+55 (11) 97715-4001";
  const erros: string[] = [];
  try {
    await page.setViewportSize({ width: 1365, height: 1000 });
    await esconderAviso(page);
    await page.addInitScript(([t, p]) => {
      localStorage.setItem("padcom_collab_token", t as string);
      localStorage.setItem("padcom_collab_prof", JSON.stringify(p));
      localStorage.setItem("paxter.theme", "light");
    }, [s.token, s.prof] as const);
    page.on("pageerror", (e) => erros.push(`pageerror: ${e.message}`));
    page.on("response", (r) => { if (r.status() >= 500 || r.status() === 429) erros.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });

    await page.goto("/dashboard");
    const nav = page.locator("nav").first();
    for (const g of ["Canais da clínica", "Atendimento", "Automações", "Governança"]) {
      await expect(nav.getByText(new RegExp(`Comunicação: ${g}`, "i")).first(), `gaveta ${g}`).toBeVisible();
    }
    // todos os 14 itens antigos continuam no menu, cada um com o mesmo endereço
    const antigos = ["gateways", "mensageria", "central-atendimento", "carta-encantamento", "central-lembretes", "digital", "emails", "plataformas", "whatsapp-status", "whatsapp-qr", "central-auditoria", "guia-paciente", "dominios", "avatares"];
    for (const a of antigos) await expect(nav.locator(`a[href$="/comunicacao/${a}"]`).first(), `item ${a}`).toBeAttached();
    await nav.locator('a[href$="/comunicacao/canais"]').first().click();
    await expect(page).toHaveURL(/\/comunicacao\/canais$/);

    const aba = page.getByTestId("comunicacao-aba");
    await expect(aba).toBeVisible();
    const campo = aba.getByTestId("canal-whatsapp_api-identificador");
    await expect(campo).toHaveValue("+55 (11) 97715-4000"); // número que já estava no canal

    // 1) edita e salva
    await campo.fill(NOVO);
    await aba.getByTestId("canal-whatsapp_api-salvar").click();
    await expect(aba.getByTestId("canal-whatsapp_api-mensagem")).toHaveText("Canal salvo.");
    await expect(campo).toHaveValue(NOVO_BONITO);
    // 2) o servidor guardou
    expect((await canais(s.token, 5)).find((c) => c.canal === "whatsapp_api")!.identificador).toBe("5511977154001");
    // 3) recarregar a página mantém
    await page.reload();
    await expect(page.getByTestId("comunicacao-aba").getByTestId("canal-whatsapp_api-identificador")).toHaveValue(NOVO_BONITO);
    await page.screenshot({ path: `${SAIDA}/canais-menu-editado.png` });

    // 4) entrada inválida: mensagem em português e nada gravado
    const c2 = page.getByTestId("comunicacao-aba").getByTestId("canal-whatsapp_api-identificador");
    await c2.fill("abc");
    await page.getByTestId("canal-whatsapp_api-salvar").click();
    await expect(page.getByTestId("canal-whatsapp_api-mensagem")).not.toHaveText("Canal salvo.");
    await expect(page.getByTestId("canal-whatsapp_api-mensagem")).not.toBeEmpty();
    expect((await canais(s.token, 5)).find((c) => c.canal === "whatsapp_api")!.identificador).toBe("5511977154001");
  } finally {
    // restaura o número original pela rota oficial (mesma que a tela usa)
    const orig = (await canais(s.token, 5)).find((c) => c.canal === "whatsapp_api")!;
    const r = await fetch(`${API}/empresas/5/comunicacao/whatsapp_api`, {
      method: "PUT", headers: H(s.token),
      body: JSON.stringify({ nomeExibicao: orig.nomeAutomatico ? "" : orig.nomeExibicao, identificador: original, ativo: antes.ativo, observacao: antes.observacao }),
    });
    expect(r.status, "restauração do número original").toBe(200);
  }
  expect((await canais(s.token, 5)).find((c) => c.canal === "whatsapp_api")!.identificador).toBe(original);
  expect(erros, erros.join("\n")).toEqual([]);
});

test("o mesmo número não serve duas empresas (409) e nada é gravado na segunda", async () => {
  const s = await sessao();
  const lista = (await (await fetch(`${API}/empresa-comunicacao/minhas-empresas`, { headers: H(s.token) })).json()) as { empresas: { id: number; nome: string }[] };
  expect(lista.empresas[0]?.id).toBe(5);
  const outra = lista.empresas.find((e) => e.id !== 5);
  expect(outra, "precisa existir outra empresa clínica ativa").toBeTruthy();
  const antes = (await canais(s.token, outra!.id)).find((c) => c.canal === "whatsapp_api")!;
  const r = await fetch(`${API}/empresas/${outra!.id}/comunicacao/whatsapp_api`, { method: "PUT", headers: H(s.token), body: JSON.stringify({ identificador: "5511977154000", ativo: true, nomeExibicao: "", observacao: "" }) });
  expect(r.status).toBe(409);
  expect(((await r.json()) as { codigo: string }).codigo).toBe("numero_em_uso");
  const depois = (await canais(s.token, outra!.id)).find((c) => c.canal === "whatsapp_api")!;
  expect(depois.identificador).toBe(antes.identificador);
  // entrada inválida e canal inválido
  const ruim = await fetch(`${API}/empresas/5/comunicacao/whatsapp_api`, { method: "PUT", headers: H(s.token), body: JSON.stringify({ identificador: "12ab", ativo: true }) });
  expect(ruim.status).toBe(400);
  const sem = await fetch(`${API}/empresas/5/comunicacao/whatsapp_api`, { method: "PUT", headers: H(s.token), body: JSON.stringify({ identificador: "11977154000" }) });
  expect(sem.status).toBe(400);
  expect((await fetch(`${API}/empresas/999999/comunicacao`, { headers: H(s.token) })).status).toBe(404);
});
