import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * Marca do canto superior esquerdo por categoria: Protético = arte oficial PAX DentalWorks; Odontologia segue PAX Odonto.
 * Mesmo método dos testes do DentalWorks: servidor e banco de DESENVOLVIMENTO reais; sessão = token do dono criado só para o teste
 * (assinado localmente, validade de 1 hora); empresa escolhida pelo seletor "Visões da Plataforma". Toda gravação feita pela tela é abortada e contada.
 *   PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/dentalworks-marca-canto.spec.ts
 */
const SAIDA = "generated-artifacts/regressao-dentalworks/marca-canto";
const psql = (consulta: string) => execFileSync("psql", [process.env.DATABASE_URL!, "-At", "-c", consulta], { encoding: "utf8" }).trim();
const DONO_ID = Number(psql("SELECT id FROM professionals WHERE is_platform_owner AND active ORDER BY id LIMIT 1"));
const CREDENCIAL = Number(psql(`SELECT coalesce(credential_version,0) FROM professionals WHERE id=${DONO_ID}`));
const CLIENTE_ID = 42;
const LAB = 143, AURORA = 144;
const token = () => {
  const exp = Date.now() + 3600_000, payload = `collab:${DONO_ID}:executor:${CREDENCIAL}:${exp}`;
  return Buffer.from(`${payload}:${createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex")}`).toString("base64url");
};
const REAIS = [/^\/api\/protetico\//, /^\/api\/collaborator\/me$/, /^\/api\/ceo\/visoes\/clinicas$/, /^\/api\/odonto\/atlas\//];
const CLIENTE_SINTETICO = {
  id: CLIENTE_ID, name: "Cliente Sintético Homologação", cpf: null, email: null, phone: null, status: "active", birthDate: null, address: null, photoUrl: null,
  empresaId: LAB, locationId: null, clinicaOrigemEmpresaId: LAB, preferredAgendaResourceIds: [], visitPreferencesRevision: 1, classificacao: "D", plano: "ouro",
  createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
};

async function entrar(page: Page, gravacoes: string[]) {
  const t = token();
  await page.addInitScript(([tk, id]) => {
    localStorage.setItem("padcom_collab_token", tk as string);
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id, name: "Sessão de teste do dono", role: "executor" }));
    localStorage.setItem("paxter.cockpit.theme", "light");
  }, [t, DONO_ID] as const);
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() !== "GET") { gravacoes.push(`${req.method()} ${pathname}`); return route.abort("blockedbyclient"); }
    if (REAIS.some((r) => r.test(pathname))) return route.fallback();
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (pathname === `/api/clients/${CLIENTE_ID}`) return json(CLIENTE_SINTETICO);
    if (pathname === "/api/clients") return json([CLIENTE_SINTETICO]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}

async function escolherClinica(page: Page, busca: string, id: number) {
  const campo = page.getByTestId("visoes-busca");
  await campo.click({ timeout: 90_000 });
  await campo.fill(busca);
  await page.getByTestId(`clinica-foco-${id}`).click({ timeout: 30_000 });
}

/** A marca fica na faixa superior esquerda: confere que a arte existe, está visível, carregou e está no canto (nunca no meio nem embaixo). */
async function conferirMarcaNoCanto(page: Page, nome: RegExp, arquivo: string) {
  const marca = page.getByAltText(nome).and(page.locator(":visible")).first();
  await expect(marca).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => marca.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { timeout: 30_000 }).toBe(true);
  const caixa = (await marca.boundingBox())!;
  const janela = page.viewportSize()!;
  expect(caixa.x + caixa.width / 2).toBeLessThan(janela.width / 2);
  expect(caixa.y).toBeLessThan(230);
  await page.screenshot({ path: `${SAIDA}/${arquivo}`, clip: { x: 0, y: 0, width: Math.min(janela.width, 520), height: 260 } });
}

mkdirSync(SAIDA, { recursive: true });
test.describe.configure({ timeout: 240_000, mode: "serial" });

test("computador: Protético mostra a arte PAX DentalWorks no canto superior esquerdo e Odontologia continua PAX Odonto", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const gravacoes: string[] = [];
  await entrar(page, gravacoes);
  await page.goto(`/cockpit/${CLIENTE_ID}/cadastro`, { waitUntil: "domcontentloaded" });
  await escolherClinica(page, "Anderson", LAB);
  await conferirMarcaNoCanto(page, /PAX DentalWorks/, "computador-protetico.png");
  await expect(page.getByAltText(/PAX ?Odonto/i)).toHaveCount(0);
  await escolherClinica(page, "Aurora", AURORA);
  await conferirMarcaNoCanto(page, /PAX ?Odonto/i, "computador-odontologia.png");
  await expect(page.getByAltText(/PAX DentalWorks/)).toHaveCount(0);
  expect(gravacoes).toEqual([]);
});

test("celular: a barra superior mostra a arte PAX DentalWorks no canto esquerdo", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const gravacoes: string[] = [];
  await entrar(page, gravacoes);
  await page.goto(`/cockpit/${CLIENTE_ID}/cadastro`, { waitUntil: "domcontentloaded" });
  await escolherClinica(page, "Anderson", LAB);
  await page.setViewportSize({ width: 402, height: 874 });
  await conferirMarcaNoCanto(page, /PAX DentalWorks/, "celular-protetico.png");
  expect(gravacoes).toEqual([]);
});
