import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

/** MATRIX sobre STL LOCAL do dono (generated-artifacts/arcada-real, fora do Git). Sessão e API simuladas; nada é gravado nem enviado. Pula sozinho se os arquivos não existirem. */
function stlBinario(tri: Float32Array): Buffer {
  const n = tri.length / 9, b = Buffer.alloc(84 + n * 50);
  b.write("SINTETICO-DESENVOLVIMENTO", 0, "ascii"); b.writeUInt32LE(n, 80);
  for (let i = 0; i < n; i++) { const o = 84 + i * 50; for (let k = 0; k < 9; k++) b.writeFloatLE(tri[i * 9 + k]!, o + 12 + k * 4); }
  return b;
}
const DIR = "generated-artifacts/arcada-real";
const TEM = existsSync(`${DIR}/upper.stl`) && existsSync(`${DIR}/lower.stl`);
const BYTES = TEM ? { sup: readFileSync(`${DIR}/upper.stl`), inf: readFileSync(`${DIR}/lower.stl`) } : { sup: Buffer.alloc(0), inf: Buffer.alloc(0) };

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
    id: 42, name: "Cliente Local", cpf: null, email: null, phone: null,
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
    const atl = /^\/api\/odonto\/atlas\/modelo\/(tooth-\d\d\.glb)$/.exec(pathname);
    if (atl && existsSync(`generated-artifacts/atlas-teste/${atl[1]}`)) return route.fulfill({ status: 200, contentType: "model/gltf-binary", body: readFileSync(`generated-artifacts/atlas-teste/${atl[1]}`) });
    if (pathname.startsWith("/api/odonto/atlas/") || pathname.startsWith("/api/odonto4d/")) return route.fallback();
    if (pathname === "/api/odonto/clientes/42/exames") return json({ exames: [exame("sup1", "ARCADA SUPERIOR", "ARCADA SUPERIOR.stl", BYTES.sup.length), exame("inf1", "ARCADA INFERIOR", "ARCADA INFERIOR.stl", BYTES.inf.length)] });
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
test.describe.configure({ timeout: 1_500_000 });
test.use({ viewport: { width: 1366, height: 900 } });
test.skip(!TEM, "sem arquivos locais em generated-artifacts/arcada-real (nunca versionados)");

// LOCAL, NUNCA COMMITAR RESULTADO: roda o MATRIX sobre os STL reais colocados em generated-artifacts/arcada-real.
test("MATRIX no STL local do dono", async ({ page }) => {
  await preparar(page);
  await abrirPaineis(page);
  const t0 = Date.now();
  await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 120_000 });
  await page.screenshot({ path: `${DIR}/1-antes.png` });
  await principal(page).click();
  await page.waitForTimeout(8000);
  await page.screenshot({ path: `${DIR}/2-durante.png` });
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 1_300_000 });
  const seg = Math.round((Date.now() - t0) / 1000);
  await page.screenshot({ path: `${DIR}/3-depois.png` });
  const estado = await page.getByTestId("matrix-estado").innerText();
  const dentes = await page.getByTestId("matrix-dente").locator("option").allInnerTexts();
  writeFileSync(`${DIR}/resultado.json`, JSON.stringify({ segundos: seg, estado, dentes }, null, 1));
  const ids = dentes.map((d) => Number(d.match(/FDI (\d+)/)?.[1])).filter(Boolean);
  if (ids.includes(11)) { await page.getByTestId("matrix-dente").selectOption("11"); await page.getByTestId("matrix-isolar").click(); await page.screenshot({ path: `${DIR}/4-dente-11.png` }); }
});

// ESTÚDIO do MATRIX (lente, entrega, dente ausente) sobre o STL local. Nada é enviado nem gravado; downloads ficam em generated-artifacts/arcada-real/estudio.
test("ESTÚDIO do MATRIX no STL local", async ({ page }) => {
  page.setDefaultTimeout(30_000);
  const SAIDA = `${DIR}/estudio`; mkdirSync(SAIDA, { recursive: true });
  const r: Record<string, unknown> = {}; const passo = async (nome: string, f: () => Promise<unknown>) => { try { r[nome] = (await f()) ?? "ok"; } catch (e) { r[nome] = "FALHOU: " + String(e).slice(0, 300); } writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify(r, null, 1)); };
  const erros: string[] = []; page.on("pageerror", (e) => erros.push(String(e).slice(0, 200)));
  const atlas: string[] = []; page.on("response", (x) => { if (x.url().includes("/api/odonto/atlas/modelo/")) atlas.push(`${x.status()} ${x.url().split("/").pop()}`); });
  await preparar(page); await abrirPaineis(page);
  await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 120_000 });
  await principal(page).click();
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 1_300_000 });
  await passo("1_abrir_estudio", async () => { await page.getByTestId("matrix-estudio").click(); await expect(page.getByTestId("estudio")).toBeVisible(); await page.screenshot({ path: `${SAIDA}/1-estudio-sem-dente.png` }); });
  await passo("2_selecionar_11_e_lente", async () => {
    await page.getByTestId("matrix-dente").selectOption("11");
    await expect(page.getByTestId("lente-estado")).toContainText(/Deslocamento externo|não formou|Exibindo a original/, { timeout: 180_000 });
    r["2_texto"] = await page.getByTestId("lente-estado").innerText(); r["2_atlas_http"] = [...atlas]; await page.waitForTimeout(1500); await page.screenshot({ path: `${SAIDA}/2-lente-11-original.png` });
  });
  await passo("3_suavizar_e_quina", async () => {
    await page.getByTestId("lente-modo-soften").click(); await page.getByTestId("lente-quina-round").click();
    await page.waitForTimeout(500); await expect(page.getByTestId("lente-estado")).toContainText(/Deslocamento externo|Exibindo a original|não formou/, { timeout: 180_000 });
    r["3_texto"] = await page.getByTestId("lente-estado").innerText(); await page.getByTestId("lente-so-lente").click(); await page.waitForTimeout(1500); await page.screenshot({ path: `${SAIDA}/3-lente-11-suavizada.png` });
  });
  await passo("4_salvar_versao", async () => { await page.getByTestId("lente-salvar").click({ timeout: 8000 }); await expect(page.getByTestId("lente-v1")).toBeVisible(); });
  await passo("5_entrega_stl", async () => {
    await page.getByTestId("estudio-aba-entrega").click(); await page.screenshot({ path: `${SAIDA}/5-entrega.png` });
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), page.getByTestId("entrega-baixar").click()]);
    const caminho = `${SAIDA}/${d.suggestedFilename()}`; await d.saveAs(caminho); const b = readFileSync(caminho);
    const tri = b.readUInt32LE(80); r["5_stl"] = { arquivo: d.suggestedFilename(), bytes: b.length, triangulos: tri, tamanhoConfere: b.length === 84 + tri * 50 };
    if (b.length !== 84 + tri * 50 || tri < 100) throw new Error("STL incoerente");
  });
  await passo("6_conferir_e_liberar", async () => {
    await page.getByTestId("entrega-conferir").click(); await expect(page.getByTestId("entrega-status")).not.toContainText("Conferindo", { timeout: 120_000 });
    r["6_status"] = await page.getByTestId("entrega-status").innerText(); r["6_liberar_habilitado"] = await page.getByTestId("entrega-liberar").isEnabled(); await page.screenshot({ path: `${SAIDA}/6-conferir.png` });
  });
  await passo("7_dente_ausente", async () => {
    await page.getByTestId("estudio-aba-ausente").click();
    const botoes = await page.locator('[data-testid^="ausente-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    r["7_botoes"] = botoes; const alvo = botoes.find((t) => /^ausente-\d\d$/.test(t ?? ""));
    if (!alvo) throw new Error("nenhum dente ausente listado"); await page.getByTestId(alvo).click();
    await expect(page.getByTestId("ausente-estado")).toContainText(/Proposta|Sem proposta/, { timeout: 180_000 });
    r["7_texto"] = await page.getByTestId("ausente-estado").innerText(); await page.waitForTimeout(1500); await page.screenshot({ path: `${SAIDA}/7-ausente.png` });
  });
  await passo("8_celular", async () => { await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(1500); await page.getByTestId("estudio-aba-lente").click(); await page.screenshot({ path: `${SAIDA}/8-celular.png` }); });
  r["atlas_http"] = atlas; r["erros_pagina"] = erros; writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify(r, null, 1));
  expect(Object.entries(r).filter(([k, v]) => /^\d_/.test(k) && typeof v === "string" && v.startsWith("FALHOU"))).toEqual([]);
});
