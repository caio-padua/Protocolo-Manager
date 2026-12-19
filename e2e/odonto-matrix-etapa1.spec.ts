import { expect, test, type Page } from "@playwright/test";
import { gerarArcadaSintetica, malhaDaArcada } from "../artifacts/padcom/src/pages/cockpit-cliente/odonto/prototipo/arcadaSintetica";

/**
 * PAX ODONTO etapa 1 (MATRIX 6D): DEMONSTRAÇÃO DE DESENVOLVIMENTO com arcada SINTÉTICA (esferoides, sem paciente).
 * Sessão e API sintéticas; nenhum prontuário, nenhuma imagem clínica, nenhuma gravação. Não é homologação de arcada real.
 */
function stlBinario(tri: Float32Array): Buffer {
  const n = tri.length / 9, b = Buffer.alloc(84 + n * 50);
  b.write("SINTETICO-DESENVOLVIMENTO", 0, "ascii"); b.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) { const o = 84 + i * 50; for (let k = 0; k < 9; k++) b.writeFloatLE(tri[i * 9 + k]!, o + 12 + k * 4); }
  return b;
}
const fixture = gerarArcadaSintetica();
const BYTES = { sup: stlBinario(malhaDaArcada(fixture, "superior")), inf: stlBinario(malhaDaArcada(fixture, "inferior")) };

async function preparar(page: Page, reduzir = false) {
  (page as unknown as { __coletar?: boolean }).__coletar = false;
  await page.emulateMedia({ reducedMotion: reduzir ? "reduce" : "no-preference" });
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
    localStorage.setItem("paxter.cockpit.theme", "light");
    const w = window as unknown as Record<string, unknown>;
    w.__m = { workers: 0, audio: 0, faixas: 0, rotulos: [] as number[] };
    const m = w.__m as { workers: number; audio: number; faixas: number; rotulos: number[] };
    const W = window.Worker; (window as unknown as { Worker: unknown }).Worker = class extends W { constructor(a: string | URL, o?: WorkerOptions) { super(a, o); m.workers++; } };
    const AC = window.AudioContext; if (AC) (window as unknown as { AudioContext: unknown }).AudioContext = class extends AC { constructor(o?: AudioContextOptions) { super(o); m.audio++; } };
    new MutationObserver(() => {
      const f = document.querySelector('[data-testid="matrix-faixa"]') as HTMLElement | null;
      if (f && !f.dataset.visto) { f.dataset.visto = "1"; m.faixas++; }
      if (f) m.rotulos.push(Number(f.getAttribute("aria-valuenow")));
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  const cliente = {
    id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000",
    status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  };
  const exame = (id: string, papel: string, nome: string, n: number) => ({ id, title: nome, file_name: nome, byte_size: n, created_at: "2026-01-01T12:00:00Z", nome_origem: null, data_exame: null, papel, grupo_importacao: null });
  const pedidos: string[] = [];
  // Só conta pedidos feitos DEPOIS de apertar o botão (a casca do aplicativo, login e fontes, não é do MATRIX).
  page.on("request", (r) => { if (!(page as unknown as { __coletar?: boolean }).__coletar) return; const u = new URL(r.url()); if (/(^|\.)replit\.dev$|localhost/.test(u.hostname) === false && !r.url().startsWith("data:") && !r.url().startsWith("blob:")) pedidos.push(`${r.method()} ${u.hostname}`); else if (r.method() !== "GET" && u.pathname.startsWith("/api/odonto")) pedidos.push(`${r.method()} ${u.pathname}`); });
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname.startsWith("/api/odonto/atlas/") || pathname.startsWith("/api/odonto4d/")) return route.fallback();
    if (pathname === "/api/odonto/clientes/42/exames") return json({ exames: [exame("sup1", "ARCADA SUPERIOR", "ARCADA SUPERIOR SINTETICA.stl", BYTES.sup.length), exame("inf1", "ARCADA INFERIOR", "ARCADA INFERIOR SINTETICA.stl", BYTES.inf.length)] });
    if (pathname === "/api/odonto/exames/sup1/arquivo") return route.fulfill({ status: 200, contentType: "application/octet-stream", body: BYTES.sup });
    if (pathname === "/api/odonto/exames/inf1/arquivo") return route.fulfill({ status: 200, contentType: "application/octet-stream", body: BYTES.inf });
    if (pathname === "/api/collaborator/me") {
      return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    }
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas: [] });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
  return pedidos;
}
async function abrirPaineis(page: Page) {
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("odonto-regua")).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("odonto-grupo-odontograma").click();
  await expect(page.getByTestId("odonto-modal")).toBeVisible();
  await page.getByTestId("odonto-sub-paineis").click();
}
const m = (page: Page) => page.evaluate(() => (window as unknown as { __m: { workers: number; audio: number; faixas: number; rotulos: number[] } }).__m);
const principal = (p: Page) => p.getByTestId("matrix-botao-principal");
const topo = (p: Page) => p.getByTestId("matrix-topo");
test.describe.configure({ timeout: 300_000 });
test.use({ viewport: { width: 1366, height: 900 } });

test("DEMONSTRAÇÃO DE DESENVOLVIMENTO (arcada sintética): botão no alto, execução, resultado existente e rever sem novo trabalho", async ({ page }) => {
  const pedidos = await preparar(page);
  const erros: string[] = []; page.on("pageerror", (e) => erros.push(e.message));
  await abrirPaineis(page);

  // botão principal: texto oficial, ACIMA de todos os painéis
  await expect(principal(page)).toHaveText("RECONSTRUIR MINHA ARCADA • PAX MATRIX 6D");
  await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 90_000 });
  const yBotao = (await principal(page).boundingBox())!.y, yGrade = (await page.getByTestId("vitrine").boundingBox())!.y;
  expect(yBotao).toBeLessThan(yGrade);
  await expect(page.getByTestId("vitrine-painel-1")).toBeVisible();
  await page.screenshot({ path: "generated-artifacts/odonto-matrix/1-antes.png" });
  const base = (await m(page)).workers; // Workers de outras partes da tela, antes de qualquer reconstrução

  // EXECUTAR
  (page as unknown as { __coletar?: boolean }).__coletar = true;
  await principal(page).click();
  await expect(topo(page)).toHaveAttribute("data-estado", /executando|pronto_exibindo/, { timeout: 30_000 });
  await page.screenshot({ path: "generated-artifacts/odonto-matrix/2-durante-melhor-esforco.png" });
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 200_000 });
  let est = await m(page);
  const aposExecutar = est.workers;
  expect(aposExecutar - base).toBeGreaterThanOrEqual(2); // ao menos uma compilação por arcada (o modo estrito do desenvolvimento pode dobrar)
  expect(est.faixas).toBeGreaterThanOrEqual(1); // a faixa apareceu durante o trabalho
  expect(est.audio).toBe(0);         // som desligado por padrão
  await expect(page.getByTestId("matrix-estado")).toContainText("dentes estimados");
  await expect(page.getByTestId("matrix-estado")).toContainText("pode divergir da anatomia real");
  await page.screenshot({ path: "generated-artifacts/odonto-matrix/3-depois.png" });

  // seleção, isolamento, gengiva (incerteza explícita: rotulado "estimado")
  const seletor = page.getByTestId("matrix-dente");
  await expect(seletor.locator("option", { hasText: "FDI 11 (estimado)" })).toHaveCount(1);
  await expect(seletor.locator("option", { hasText: "FDI 16 (estimado)" })).toHaveCount(1);
  expect(await seletor.locator("option").count()).toBeLessThan(34); // nunca força 32 dentes + "Arcada" além do que detectou
  await seletor.selectOption("11");
  await page.getByTestId("matrix-isolar").click();
  await expect(page.getByTestId("matrix-isolar")).toHaveText("Ver arcada");
  await page.screenshot({ path: "generated-artifacts/odonto-matrix/4-dente-11-isolado.png" });
  await page.getByTestId("matrix-isolar").click();
  await page.getByTestId("matrix-gengiva").click();
  await expect(page.getByTestId("matrix-gengiva")).toHaveText("Mostrar gengiva");
  await page.getByTestId("matrix-gengiva").click();
  await expect(page.getByTestId("matrix-gengiva")).toHaveText("Ocultar gengiva");

  // RESULTADO EXISTENTE: voltar ao original e reabrir SEM novo trabalho
  await page.getByTestId("matrix-original").click();
  await expect(topo(page)).toHaveAttribute("data-estado", "existente");
  await expect(principal(page)).toHaveText("ABRIR RESULTADO EXISTENTE");
  await principal(page).click();
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo");
  est = await m(page);
  expect(est.workers).toBe(aposExecutar);

  // REVER animação, sem novo trabalho
  const faixasAntes = est.faixas;
  await page.getByTestId("matrix-rever").click();
  await expect(page.getByTestId("matrix-faixa")).toBeVisible();
  await expect(page.getByTestId("matrix-estado")).toContainText("sem novo cálculo, sem cobrança");
  await expect(page.getByTestId("matrix-faixa")).toBeHidden({ timeout: 20_000 });
  est = await m(page);
  expect(est.workers).toBe(aposExecutar);
  expect(est.faixas).toBeGreaterThan(faixasAntes);

  // Atlas básico segue separado, com fundo e luz próprios
  await expect(page.getByTestId("vitrine-atlas")).toBeVisible();
  await expect(page.getByTestId("vitrine-palco-1")).toHaveAttribute("data-luz", /.+/);
  await expect(page.getByTestId("vitrine-palco-1")).toHaveAttribute("data-fundo", /^#?f{3,6}$|white/i);

  // ISOLAMENTO: nenhum pedido externo nem escrita
  expect(pedidos, pedidos.join("\n")).toEqual([]);
  expect(erros).toEqual([]);
});

test("movimento reduzido: rever não anima e não recalcula", async ({ page }) => {
  await preparar(page, true);
  await abrirPaineis(page);
  await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 90_000 });
  await principal(page).click();
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 200_000 });
  const antes = await m(page);
  expect(antes.faixas).toBeGreaterThanOrEqual(1);
  await page.getByTestId("matrix-rever").click();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("matrix-faixa")).toHaveCount(0);
  const depois = await m(page);
  expect(depois.faixas).toBe(antes.faixas);
  expect(depois.workers).toBe(antes.workers);
});

test("sem exame: botão desabilitado e explica o motivo", async ({ page }) => {
  await preparar(page);
  await page.route("**/api/odonto/clientes/42/exames", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ exames: [] }) }));
  await abrirPaineis(page);
  await expect(topo(page)).toHaveAttribute("data-estado", "sem_exame", { timeout: 90_000 });
  await expect(principal(page)).toBeDisabled();
});
