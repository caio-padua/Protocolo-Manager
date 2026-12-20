import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * PAX DentalWorks e PAX Odonto com SESSÃO REAL DE TESTE e CLIENTE SINTÉTICO.
 *
 * O que é real: o servidor e o banco de DESENVOLVIMENTO, a verificação do token, o contexto da clínica e as rotas /api/protetico.
 * O que NÃO é um login normal: a sessão é um token criado só para este teste, do dono da plataforma (assinado localmente com o
 * SESSION_SECRET, validade de 1 hora), e a clínica é escolhida pelo seletor "Visões da Plataforma" (prévia do CEO, somente leitura).
 * Não é o login de um usuário do próprio laboratório nem da própria clínica odontológica.
 * O que é sintético: o cliente do cartão (id 42, "Cliente Sintético") e todas as chamadas ligadas a cliente são respondidas pelo
 * teste, então nenhum paciente real da empresa 5 é lido nem aparece. Os casos do laboratório são os de homologação (simulado = true).
 * Só leitura: qualquer chamada que não seja GET é abortada pelo teste e o teste confere que nenhuma saiu.
 * O navegador precisa chegar pelo endereço público do ambiente (a origem localhost é recusada pelo servidor de propósito):
 *   PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/dentalworks-sessao-autenticada.spec.ts
 */
const SAIDA = "generated-artifacts/regressao-dentalworks/sessao-real";
const psql = (consulta: string) => execFileSync("psql", [process.env.DATABASE_URL!, "-At", "-c", consulta], { encoding: "utf8" }).trim();
const DONO_ID = Number(psql("SELECT id FROM professionals WHERE is_platform_owner AND active ORDER BY id LIMIT 1"));
const CREDENCIAL = Number(psql(`SELECT coalesce(credential_version,0) FROM professionals WHERE id=${DONO_ID}`));
const CLIENTE_ID = 42; // sintético: a resposta do cartão vem deste teste, nunca do banco
const token = () => {
  const exp = Date.now() + 3600_000, payload = `collab:${DONO_ID}:executor:${CREDENCIAL}:${exp}`;
  return Buffer.from(`${payload}:${createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex")}`).toString("base64url");
};

/** Rotas que vão ao servidor real. Todo o resto (cliente, fotos, exames, mensagens...) é respondido com dado sintético. */
const REAIS = [/^\/api\/protetico\//, /^\/api\/collaborator\/me$/, /^\/api\/ceo\/visoes\/clinicas$/, /^\/api\/odonto\/atlas\//];
const CLIENTE_SINTETICO = {
  id: CLIENTE_ID, name: "Cliente Sintético Homologação", cpf: null, email: null, phone: null, status: "active", birthDate: null, address: null, photoUrl: null,
  empresaId: 143, locationId: null, clinicaOrigemEmpresaId: 143, preferredAgendaResourceIds: [], visitPreferencesRevision: 1, classificacao: "D", plano: "ouro",
  createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
};

async function entrar(page: Page, bloqueadas: string[]) {
  const t = token();
  await page.addInitScript(([tk, id]) => {
    localStorage.setItem("padcom_collab_token", tk as string);
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id, name: "Sessão de teste do dono", role: "executor" }));
    localStorage.setItem("paxter.cockpit.theme", "light");
  }, [t, DONO_ID] as const);
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() !== "GET") { bloqueadas.push(`${req.method()} ${pathname}`); return route.abort("blockedbyclient"); }
    if (REAIS.some((r) => r.test(pathname))) return route.fallback();
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (pathname === `/api/clients/${CLIENTE_ID}`) return json(CLIENTE_SINTETICO);
    if (pathname === "/api/clients") return json([CLIENTE_SINTETICO]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}

/** Escolhe a clínica de referência pelo seletor do menu lateral (mesmo caminho do CEO). */
async function escolherClinica(page: Page, busca: string, id: number) {
  const campo = page.getByTestId("visoes-busca");
  await campo.click({ timeout: 90_000 });
  await campo.fill(busca);
  await page.getByTestId(`clinica-foco-${id}`).click({ timeout: 30_000 });
}

async function botoes(page: Page) {
  const grade = page.locator(".cc-context-grid > button strong");
  await expect.poll(() => grade.count(), { timeout: 90_000 }).toBeGreaterThanOrEqual(6);
  const lista = async (l: ReturnType<Page["locator"]>) => (await l.allTextContents()).map((t) => t.trim());
  return { grade: await lista(grade), pulso: await lista(page.locator(".cc-context-grid > .cc-pulso-wrap > button strong")), regua: await lista(page.locator(".cc-odonto-botoes > button strong")) };
}

const ORIGINAIS = ["BIOIMPEDÂNCIA", "ANTROPOMETRIA", "DINAMOMETRIA", "CALORIMETRIA", "ULTRASSOM", "OUTRAS AVALIAÇÕES"];
const resultado: Record<string, unknown> = {};
mkdirSync(SAIDA, { recursive: true });
test.describe.configure({ timeout: 240_000, mode: "serial" });
test.afterAll(() => { writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify(resultado, null, 1)); });

for (const [nome, largura, altura] of [["computador", 1366, 900], ["celular", 402, 874]] as const) {
  test(`sessão real: clínica odontológica (PAX Odonto) no ${nome}`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    const bloqueadas: string[] = [];
    await entrar(page, bloqueadas);
    const chamadasProtetico: string[] = [];
    page.on("request", (r) => { if (new URL(r.url()).pathname.startsWith("/api/protetico")) chamadasProtetico.push(`${r.method()} ${new URL(r.url()).pathname}`); });
    await page.goto(`/cockpit/${CLIENTE_ID}/cadastro`, { waitUntil: "domcontentloaded" });
    await escolherClinica(page, "Aurora", 144);
    await expect(page.getByTestId("aviso-referencia-clinica")).toHaveCount(0);
    await page.setViewportSize({ width: largura, height: altura });
    const andar = page.getByTestId("odonto-regua");
    await expect(andar.locator(".cc-odonto-botoes > button")).toHaveCount(3, { timeout: 90_000 });
    // A Clínica Odontológica Aurora tem a especialidade "Harmonização Orofacial (HOF)" no banco de desenvolvimento; nesse contexto o
    // terceiro botão é, por regra anterior ao DentalWorks, "HOF — ANTES E DEPOIS". Sem HOF seria "PLANO DE TRATAMENTO" (coberto em pax-protetico.spec.ts).
    await expect(andar.locator(".cc-odonto-botoes > button strong")).toHaveText(["AVALIAÇÃO ODONTOLÓGICA", "ODONTOGRAMA 3D", "HOF — ANTES E DEPOIS"]);
    const b = await botoes(page);
    for (const original of ORIGINAIS) expect(b.grade).toContain(original);
    expect(b.pulso).toEqual(["PULSO DIÁRIO", "DIRETRIZ"]);
    await expect(page.getByTestId("odonto-grupo-pax-protetico")).toHaveCount(0);
    await expect(page.locator('[data-testid^="atalho-dentalworks-"]')).toHaveCount(0);
    expect(bloqueadas).toEqual([]);
    await andar.screenshot({ path: `${SAIDA}/clinica-odonto-regua-${nome}.png` });
    await page.locator(".cc-context-grid").screenshot({ path: `${SAIDA}/clinica-odonto-grade-${nome}.png` });
    await page.getByTestId("odonto-grupo-odontograma").click();
    await expect(page.getByTestId("odonto-modal")).toBeVisible();
    await page.screenshot({ path: `${SAIDA}/clinica-odonto-odontograma-${nome}.png` });
    resultado[`odontologia_${nome}`] = { ...b, chamadasProtetico, escritasAbortadas: bloqueadas };
  });

  test(`sessão real: laboratório Instituto Anderson (PAX DentalWorks) no ${nome}`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    const gravacoes: string[] = [];
    await entrar(page, gravacoes);
    const respostas: string[] = [];
    page.on("response", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/protetico") || u.pathname.startsWith("/api/odonto")) respostas.push(`${r.status()} ${r.request().method()} ${u.pathname}${u.search}`); });
    await page.goto(`/cockpit/${CLIENTE_ID}/cadastro`, { waitUntil: "domcontentloaded" });
    await escolherClinica(page, "Anderson", 143);
    await page.setViewportSize({ width: largura, height: altura });
    const andar = page.getByTestId("odonto-regua");
    await expect(andar.locator(".cc-odonto-botoes > button")).toHaveCount(3, { timeout: 90_000 });
    const nomes = (await andar.locator(".cc-odonto-botoes > button strong").allTextContents()).map((t) => t.trim());
    expect(nomes).toEqual(["PAX DENTALWORKS", "ODONTOGRAMA 3D", "CHEGADA DO CASO"]);
    const b = await botoes(page);
    for (const novo of ["PRODUÇÃO 3D", "ORDENS DE SERVIÇO", "FORNO", "FRESADORA", "ESTOQUE E COMPRAS", "CLÍNICAS"]) expect(b.grade).toContain(novo);
    for (const original of ORIGINAIS) expect(b.grade).not.toContain(original);
    for (const mantido of ["RESUMO", "MENSAGENS", "IMAGENS"]) expect(b.grade).toContain(mantido);
    expect(b.pulso).toEqual(["VISÃO GERAL"]);
    await andar.screenshot({ path: `${SAIDA}/laboratorio-regua-${nome}.png` });
    await page.locator(".cc-context-grid").screenshot({ path: `${SAIDA}/laboratorio-grade-${nome}.png` });

    // Nove seções, lidas do servidor real (somente leitura)
    await page.getByTestId("odonto-grupo-pax-protetico").click();
    const modal = page.getByTestId("pax-protetico-modal");
    await expect(modal.getByTestId("marca-produto")).toHaveText("PAX DentalWorks", { timeout: 60_000 });
    const secoes: Record<string, string> = {};
    for (const id of ["visao-geral", "ordens", "caso", "fresadora", "forno", "estoque", "clinicas", "financeiro", "modulos"]) {
      const item = modal.getByTestId(`menu-${id}`);
      await expect(item).toBeVisible();
      await item.click();
      await expect(item).toHaveAttribute("aria-current", "page");
      secoes[id] = (await item.getAttribute("data-bloqueada")) ?? "sem-atributo";
      if (id === "modulos" || id === "visao-geral") await page.screenshot({ path: `${SAIDA}/laboratorio-${id}-${nome}.png` });
    }
    // Assinatura: módulo contratado = "Liberado"; módulo disponível, não contratado = "Não contratado"
    await expect(modal.getByTestId("modulo-base")).toContainText("Liberado");
    await expect(modal.getByTestId("modulo-visualizador_3d")).toContainText("Não contratado");
    await expect(modal.getByTestId("modulo-visualizador_3d")).toHaveAttribute("data-estado", "disponivel");
    // Os 7 atalhos do cockpit estão no editor, cada um com o destino do banco
    const editor = modal.getByTestId("editor-atalhos");
    await expect(editor.locator('[data-testid^="atalho-slot-"]')).toHaveCount(7);
    // Pelo menos um atalho do cartão abre a área certa (clique em leitura)
    await page.keyboard.press("Escape");
    await page.getByTestId("atalho-dentalworks-fresadora").click();
    await expect(page.getByTestId("pax-protetico-modal").getByTestId("menu-fresadora")).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    // O Odontograma 3D continua ao lado (módulo contratado no laboratório)
    await expect(page.getByTestId("odonto-grupo-odontograma")).not.toHaveAttribute("data-bloqueado", "true");
    expect(gravacoes).toEqual([]);
    expect(respostas.filter((r) => /^(401|403|5\d\d) /.test(r))).toEqual([]);
    resultado[`laboratorio_${nome}`] = { ...b, regua: nomes, secoes, gravacoes, respostas: [...new Set(respostas)] };
  });
}
