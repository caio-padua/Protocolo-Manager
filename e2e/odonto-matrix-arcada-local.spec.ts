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

// VISUAL: acabamento do esmalte e da gengiva (comparar com os prints do Lovable). Só capturas, nada gravado.
test("VISUAL do acabamento no STL local", async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await page.setViewportSize({ width: 1366, height: 1000 });
  const SAIDA = `${DIR}/visual`; mkdirSync(SAIDA, { recursive: true });
  await preparar(page); await abrirPaineis(page);
  await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 120_000 });
  await principal(page).click();
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 1_300_000 });
  await page.waitForTimeout(2500);
  const cv = page.locator("canvas:not([data-faixa])").first(); await cv.scrollIntoViewIfNeeded();
  const bb = (await cv.boundingBox())!; const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  await page.screenshot({ path: `${SAIDA}/v1-oclusal.png`, clip: { x: bb.x, y: bb.y, width: bb.width, height: bb.height }, timeout: 150_000 });
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, cy - 170, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SAIDA}/v2-frente.png`, clip: { x: bb.x, y: bb.y, width: bb.width, height: bb.height }, timeout: 150_000 });
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 140, cy, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SAIDA}/v3-lado.png`, clip: { x: bb.x, y: bb.y, width: bb.width, height: bb.height }, timeout: 150_000 });
  await page.getByTestId("matrix-dente").selectOption("11"); await page.getByTestId("matrix-isolar").click(); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SAIDA}/v4-dente-11.png`, clip: { x: bb.x, y: bb.y, width: bb.width, height: bb.height }, timeout: 150_000 });
});

// VISUAL do PREENCHIMENTO: liga "Preencher dentes (Atlas)" (GLB de teste servidos pelo mock local) e fotografa. Nada gravado.
test("VISUAL do preenchimento no STL local", async ({ page }) => {
  page.setDefaultTimeout(30_000);
  await page.setViewportSize({ width: 1366, height: 1000 });
  const SAIDA = `${DIR}/preenchido`; mkdirSync(SAIDA, { recursive: true });
  const erros: string[] = []; page.on("pageerror", (e) => erros.push(String(e).slice(0, 200)));
  await preparar(page); await abrirPaineis(page);
  await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 120_000 });
  await principal(page).click();
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 1_300_000 });
  const cv = page.locator("canvas:not([data-faixa])").first(); await cv.scrollIntoViewIfNeeded();
  const bb = (await cv.boundingBox())!; const cx = bb.x + bb.width / 2, cy = bb.y + bb.height / 2;
  const foto = (n: string) => page.screenshot({ path: `${SAIDA}/${n}.png`, clip: { x: bb.x, y: bb.y, width: bb.width, height: bb.height }, timeout: 150_000 });
  const botao = page.getByTestId("matrix-preencher");
  await botao.click();
  await expect(botao).toContainText(/Dentes preenchidos/, { timeout: 900_000 });
  const texto = await botao.innerText();
  writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify({ texto, erros }, null, 1));
  await page.waitForTimeout(2500);
  await foto("p1-oclusal");
  await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, cy - 170, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(1500);
  await foto("p2-frente");
  await page.getByTestId("matrix-gengiva").click(); await page.waitForTimeout(1500);
  await foto("p3-frente-sem-gengiva");
});

// GRAVAR/CARREGAR o estudo (implante) pela tela. O servidor é simulado (versões em memória); o do servidor real é provado no teste de integração do api-server.
test("GRAVAR e CARREGAR estudo no STL local", async ({ page }) => {
  page.setDefaultTimeout(60_000);
  await page.setViewportSize({ width: 1366, height: 1000 });
  const SAIDA = `${DIR}/gravacao`; mkdirSync(SAIDA, { recursive: true });
  await preparar(page);
  const guardado: Array<{ versao: number; nome: string; criado_em: string; id: number; payload: unknown }> = [];
  const posts: unknown[] = [];
  await page.route("**/api/odonto/clientes/42/estudos-matrix**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const corpo = req.postDataJSON() as { arcada: string; estudo: unknown };
      posts.push(corpo);
      const ult = guardado[0];
      if (ult && JSON.stringify(ult.payload) === JSON.stringify(corpo.estudo)) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: ult.id, versao: ult.versao, repetido: true }) });
      const v = guardado.length + 1; guardado.unshift({ id: v, versao: v, nome: "Estudo do MATRIX", criado_em: new Date().toISOString(), payload: corpo.estudo });
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: v, versao: v, repetido: false }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ estudos: guardado }) });
  });
  await abrirPaineis(page);
  await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 120_000 });
  await principal(page).click();
  await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 1_300_000 });
  const gravar = page.getByTestId("matrix-gravar-estudo");
  const aviso = page.getByTestId("matrix-gravacao-aviso");
  const resultado: Record<string, unknown> = {};
  // 1. Sem nada mexido, o botão fica desabilitado (nada para gravar).
  await expect(gravar).toBeDisabled({ timeout: 30_000 });
  resultado.vazio_desabilitado = true;
  // 2. Coloca um implante no 11 com ajuste fino e grava.
  await page.getByTestId("matrix-dente").selectOption("11");
  await page.getByTestId("matrix-estudio").click();
  await page.getByTestId("estudio-aba-implante").click();
  await page.getByTestId("implante-colocar").click();
  await page.getByTestId("implante-aj-tiltXDeg").fill("8");
  await expect(gravar).toBeEnabled({ timeout: 30_000 });
  await gravar.click();
  await expect(aviso).toContainText("versão 1", { timeout: 30_000 });
  resultado.aviso_gravou = await aviso.innerText();
  // 3. Segundo clique sem mudar nada: não duplica.
  await gravar.click();
  await expect(aviso).toContainText("Já estava gravado", { timeout: 30_000 });
  resultado.aviso_repetido = await aviso.innerText();
  // 4. Retira o implante, carrega a versão 1: o implante volta com o ajuste.
  await page.getByTestId("implante-retirar").click();
  await expect(page.getByTestId("implante-colocar")).toBeVisible();
  await page.getByTestId("matrix-carregar-estudo").click();
  await expect(aviso).toContainText("Versão 1 carregada", { timeout: 30_000 });
  await expect(page.getByTestId("implante-aj-tiltXDeg")).toHaveValue("8", { timeout: 30_000 });
  resultado.ajuste_voltou = await page.getByTestId("implante-aj-tiltXDeg").inputValue();
  const corpo = posts[0] as { arcada: string; estudo: { implantes: Record<string, { adjustment?: { tiltXDeg: number } }> } };
  resultado.arcada = corpo.arcada; resultado.implante_11_tilt = corpo.estudo.implantes["11"]?.adjustment?.tiltXDeg; resultado.posts = posts.length;
  expect(corpo.arcada).toMatch(/^sup:[0-9a-f]{16}\|inf:[0-9a-f]{16}$/);
  expect(corpo.estudo.implantes["11"]?.adjustment?.tiltXDeg).toBe(8);
  await page.screenshot({ path: `${SAIDA}/g1-carregado.png` });
  writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify(resultado, null, 1));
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

// DEMONSTRAÇÃO EM VÍDEO (robô dentista): mesmo caminho do Dr. Caio, com cursor vermelho e legenda em cada passo. Local, nunca commitar o vídeo.
test.describe("DEMO em vídeo", () => {
  test("DEMO do Estúdio no STL local", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL, viewport: { width: 1366, height: 900 }, recordVideo: { dir: `${DIR}/estudio/video-bruto`, size: { width: 1366, height: 900 } } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(60_000);
    await page.addInitScript(() => {
      const w = window as unknown as { __leg?: (t: string) => void };
      const montar = () => {
        if (document.getElementById("demo-cursor")) return;
        const c = document.createElement("div"); c.id = "demo-cursor";
        c.style.cssText = "position:fixed;z-index:2147483647;width:22px;height:22px;border-radius:50%;background:rgba(220,30,30,.85);border:2px solid #fff;pointer-events:none;left:-50px;top:-50px;transform:translate(-50%,-50%);box-shadow:0 0 0 4px rgba(220,30,30,.25)";
        const l = document.createElement("div"); l.id = "demo-legenda";
        l.style.cssText = "position:fixed;z-index:2147483647;left:50%;top:6px;transform:translateX(-50%);background:#16284a;color:#f4e2a8;font:700 15px Inter,sans-serif;padding:8px 16px;border:2px solid #c2a05a;border-radius:6px;pointer-events:none;max-width:90vw;text-align:center";
        document.body.append(c, l);
        document.addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
      };
      w.__leg = (t: string) => { montar(); (document.getElementById("demo-legenda") as HTMLElement).textContent = t; };
      new MutationObserver(montar).observe(document, { childList: true, subtree: true });
    });
    const leg = (t: string) => page.evaluate((x) => (window as unknown as { __leg: (t: string) => void }).__leg(x), t);
    const pausa = (ms = 1500) => page.waitForTimeout(ms);
    const clicar = async (id: string, texto: string) => {
      await leg(texto); const alvo = page.getByTestId(id); await alvo.scrollIntoViewIfNeeded(); const b = await alvo.boundingBox();
      if (b) { await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 30 }); await pausa(600); }
      await alvo.click(); await pausa(1200);
    };
    await preparar(page);
    await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("odonto-regua")).toBeVisible({ timeout: 90_000 });
    await leg("Cockpit do cliente: vou abrir o Odontograma 3D"); await pausa(2000);
    await clicar("odonto-grupo-odontograma", "1. Clique em ODONTOGRAMA na régua do segundo andar");
    await expect(page.getByTestId("odonto-modal")).toBeVisible();
    await clicar("odonto-sub-paineis", "2. Aba PAINÉIS");
    await expect(topo(page)).toHaveAttribute("data-estado", "executar", { timeout: 120_000 });
    await clicar("matrix-botao-principal", "3. RECONSTRUIR MINHA ARCADA (o motor trabalha no seu STL, alguns minutos)");
    await leg("O motor está separando os dentes de verdade (sem enviar nada para fora)");
    await expect(topo(page)).toHaveAttribute("data-estado", "pronto_exibindo", { timeout: 1_300_000 });
    await leg("Pronto: 31 dentes estimados. Agora escolho o dente 11"); await pausa(2500);
    await page.getByTestId("matrix-dente").selectOption("11"); await pausa(1500);
    await clicar("matrix-isolar", "4. ISOLAR o dente 11"); await clicar("matrix-isolar", "   e voltar à arcada");
    await clicar("matrix-estudio", "5. ESTÚDIO DO DENTE: abre o painel no lado oposto ao 3D");
    await expect(page.getByTestId("lente-estado")).toContainText(/Deslocamento externo|não formou/, { timeout: 180_000 });
    await leg("Aba LENTE: a lente (faceta) foi gerada sobre o dente 11"); await pausa(3000);
    await clicar("lente-so-lente", "6. VER SÓ A LENTE (esconde o dente original)"); await pausa(1500);
    await clicar("lente-modo-soften", "7. SUAVIZAR a face externa");
    await clicar("lente-quina-round", "8. Quina REDONDA");
    await clicar("lente-abraco-0.4", "9. ABRAÇO incisal de 0,40 mm");
    await expect(page.getByTestId("lente-estado")).toContainText(/Abraço não aplicado|Deslocamento externo/, { timeout: 180_000 });
    await leg("Neste dente o motor RECUSA o abraço: falta apoio incisal. Ele avisa e mostra a original, não inventa"); await pausa(5000);
    await clicar("lente-abraco-0", "   Volto para SEM RETORNO");
    await expect(page.getByTestId("lente-estado")).toContainText(/Deslocamento externo/, { timeout: 180_000 }); await pausa(2500);
    await clicar("lente-salvar", "10. SALVAR VERSÃO (V1)");
    await clicar("estudio-aba-entrega", "11. Aba ENTREGA");
    await clicar("entrega-baixar", "12. BAIXAR PARA REVISÃO (gera o STL neste aparelho)"); await pausa(3000);
    await clicar("entrega-conferir", "13. CONFERIR MALHA (o motor confere a margem)");
    await expect(page.getByTestId("entrega-status")).not.toContainText("Conferindo", { timeout: 120_000 }); await pausa(1500);
    await leg("Liberar ao protético fica TRAVADO enquanto a margem não fecha (trava de segurança)"); await pausa(4000);
    // ---- IMPLANTE (motor DRESTEVES): mesmo dente 11, isolado para o implante aparecer ----
    const SAI = `${DIR}/estudio`; const ri: Record<string, unknown> = {};
    await clicar("estudio-aba-implante", "14. Aba IMPLANTE");
    await clicar("matrix-isolar", "15. ISOLAR o dente 11 para enxergar o implante");
    await clicar("implante-colocar", "16. COLOCAR IMPLANTE no dente 11 (o motor assenta pela coroa)");
    await expect(page.getByTestId("implante-eixo")).toBeVisible({ timeout: 180_000 });
    ri.leitura_inicial = await page.getByTestId("implante-leitura").innerText();
    await leg("O implante aparece sob a coroa (titânio, plataforma 2 mm abaixo da junção)"); await pausa(3500); await page.screenshot({ path: `${SAI}/i1-implante-colocado.png` });
    await clicar("implante-tipo-cilindrico", "17. Troco o TIPO: cilíndrico, rosca paralela");
    await clicar("implante-material-zirconia", "18. Troco o MATERIAL: zircônia (cerâmica, só em parafuso reto)"); await pausa(2000);
    await clicar("implante-material-ti5", "   e volto para titânio grau 5");
    const eixoAntes = await page.getByTestId("implante-eixo").innerText();
    await leg("19. AJUSTE FINO: inclino o implante 8 graus"); await page.getByTestId("implante-aj-tiltXDeg").fill("8"); await pausa(2500);
    const eixoDepois = await page.getByTestId("implante-eixo").innerText(); ri.eixo_antes = eixoAntes; ri.eixo_depois = eixoDepois;
    await page.screenshot({ path: `${SAI}/i2-inclinado.png` });
    await leg("20. AJUSTE FINO: desloco 0,5 mm para mesial"); await page.getByTestId("implante-aj-xMm").fill("0.5"); await pausa(2000);
    await clicar("implante-vazada", "21. COROA VAZADA: vejo o eixo de acesso dentro da coroa"); await pausa(2500); await page.screenshot({ path: `${SAI}/i3-coroa-vazada.png` });
    await clicar("implante-vazada", "   volto à coroa fechada");
    await clicar("implante-coroa-nao", "22. SEM COROA: o dente é retirado e só o implante fica"); await pausa(3000); await page.screenshot({ path: `${SAI}/i4-sem-coroa.png` });
    await clicar("implante-coroa-sim", "   volto COM COROA");
    {
      const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), (async () => { await leg("23. BAIXAR O STL do implante (neste aparelho)"); await page.getByTestId("implante-baixar").click(); })()]);
      const cam = `${SAI}/${d.suggestedFilename()}`; await d.saveAs(cam); const b = readFileSync(cam); const tri = b.readUInt32LE(80);
      ri.stl_implante = { arquivo: d.suggestedFilename(), bytes: b.length, triangulos: tri, confere: b.length === 84 + tri * 50 };
      expect(b.length).toBe(84 + tri * 50); expect(tri).toBeGreaterThan(500); await pausa(2000);
    }
    await clicar("implante-zerar", "24. ZERAR o ajuste (volta ao assento do motor)");
    await clicar("implante-retirar", "25. RETIRAR o implante da simulação");
    await expect(page.getByTestId("implante-colocar")).toBeVisible(); await pausa(1500);
    await clicar("matrix-isolar", "   e voltar à arcada");
    writeFileSync(`${SAI}/resultado-implante.json`, JSON.stringify(ri, null, 1));
    expect(eixoDepois).not.toBe(eixoAntes);
    await clicar("estudio-aba-ausente", "26. Aba DENTE AUSENTE");
    await clicar("ausente-28", "27. Dente 28: o motor tenta propor um dente");
    await expect(page.getByTestId("ausente-estado")).toContainText(/Proposta|Sem proposta/, { timeout: 180_000 });
    await leg("Sem espaço medido, o motor recusa e não inventa dente"); await pausa(4000);
    await leg("Fim da demonstração: lente, entrega, implante e dente ausente."); await pausa(3000);
    const v = page.video(); await ctx.close();
    if (v) await v.saveAs(`${DIR}/estudio/demo-estudio-matrix.webm`);
  });
});
