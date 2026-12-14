import { expect, test, type Page } from "@playwright/test";

// Dados SINTÉTICOS: clínica e cliente fictícios; nenhuma imagem real. PNG de 1 pixel gerado em memória.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const store = new Map<number, { meta: Record<string, unknown> & { mime: string }; bin: Buffer }>();
async function preparar(page: Page, categoria: string, especialidades: string[], escuro = false) {
  await page.addInitScript((dark) => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
    if (dark) { localStorage.setItem("paxter.cockpit.theme", "dark"); }
  }, escuro);
  const cliente = {
    id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000",
    status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  };
  const posts: string[] = [];
  let seq = 0;
  const guardados = store;
  page.on("request", (r) => { if (r.method() !== "GET" && /odonto|hof|exame|foto/i.test(r.url())) posts.push(r.url()); });
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: categoria, nome: categoria, especialidades } } });
    const m = pathname.match(/^\/api\/clients\/42\/estudio-facial(?:\/(\d+))?(\/arquivo)?$/);
    if (m) {
      const met = route.request().method();
      if (!m[1] && met === "GET") return json({ arquivos: [...guardados.values()].map((g) => g.meta) });
      if (!m[1] && met === "POST") {
        const corpo = route.request().postDataBuffer()!.toString("latin1");
        const campo = (n: string) => corpo.match(new RegExp(`name="${n}"\\r\\n\\r\\n([^\\r]*)`))?.[1] ?? "";
        const nome = corpo.match(/filename="([^"]*)"/)?.[1] ?? "x";
        const id = ++seq;
        const bin = corpo.slice(corpo.indexOf("\r\n\r\n", corpo.indexOf("filename=")) + 4, corpo.lastIndexOf("\r\n--"));
        const mime = bin.startsWith("\x89PNG") ? "image/png" : "application/octet-stream";
        const tipo = campo("slot") === "modelo" || campo("slot") === "implante" ? "modelo3d" : "imagem";
        const meta = { id, slot: campo("slot"), vista: campo("vista"), tipo, mime, nome, tomadaEm: null, origem: "Importação local", bytes: bin.length, sha256: "x" };
        guardados.set(id, { meta, bin: Buffer.from(bin, "latin1") });
        return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(meta) });
      }
      if (m[1] && m[2]) { const g = guardados.get(Number(m[1])); return route.fulfill({ status: 200, contentType: g!.meta.mime, body: g!.bin }); }
      if (m[1] && met === "DELETE") { guardados.delete(Number(m[1])); return json({ ok: true }); }
      if (m[1] && met === "PATCH") return json({});
    }
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas: [] });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
  return posts;
}

test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1366, height: 900 } });

const OBJ = Buffer.from("v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 2 3\nf 1 2 4\nf 1 3 4\nf 2 3 4\n");
const ABAS_HOF = ["Painéis", "Capturas e Arquivos", "Face 3D", "Simulação HOF", "Histórico"];
const ABAS_BUCO = ["Painéis", "Exames e Arquivos", "Face 3D", "Implantes Faciais", "Histórico"];

test("HOF: botão, faixa, painéis, importação local e modelo de demonstração", async ({ page }) => {
  store.clear();
  const posts = await preparar(page, "odontologia", ["harmonizacao-orofacial-hof"]);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  const regua = page.getByTestId("odonto-regua");
  await expect(regua.getByTestId("odonto-grupo-hof")).toContainText("HOF — ANTES E DEPOIS", { timeout: 90_000 });
  await expect(regua.locator("button")).toHaveCount(3);
  await expect(regua.getByTestId("odonto-grupo-plano")).toHaveCount(0);
  await expect(regua.getByTestId("odonto-grupo-bucomaxilo")).toHaveCount(0);
  await page.screenshot({ path: "generated-artifacts/hof-regua.png" });
  await regua.getByTestId("odonto-grupo-hof").click();
  await expect(page.getByTestId("estudio-titulo")).toHaveText(/HOF · Estúdio Facial/i);
  const abas = page.getByTestId("estudio-abas").getByRole("tab");
  expect((await abas.allTextContents()).map((t) => t.trim())).toEqual(ABAS_HOF);
  await expect(abas.first()).toHaveAttribute("aria-selected", "true");
  // padrão: Painel 1 antes, Painel 2 depois ligados; Painel 3 desligado
  await expect(page.getByTestId("estudio-area-1")).toHaveAttribute("data-conteudo", "antes");
  await expect(page.getByTestId("estudio-area-2")).toHaveAttribute("data-conteudo", "depois");
  await expect(page.getByTestId("estudio-area-3")).toHaveAttribute("data-ativo", "false");
  await expect(page.getByTestId("estudio-selo-1")).toContainText("ANTES REAL");
  await expect(page.getByTestId("estudio-selo-2")).toContainText("DEPOIS REAL");
  await expect(page.getByTestId("estudio-area-1").getByTestId("painel-vazio")).toContainText("Nada foi espelhado");
  await page.screenshot({ path: "generated-artifacts/estudio-hof-vazio.png" });
  // importa só o antes frontal
  await abas.nth(1).click();
  await page.getByTestId("input-antes-frente").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("estudio-persistencia")).toContainText("Guardado com segurança: a.png");
  expect(store.size).toBe(1);
  await page.getByTestId("input-antes-perfil_dir").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("texto") });
  await expect(page.getByTestId("estudio-erro")).toContainText("não é JPG, PNG ou WEBP");
  await page.getByTestId("input-referencia").setInputFiles({ name: "v.mp4", mimeType: "video/mp4", buffer: Buffer.from("00000018667479706d703432", "hex").length ? Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(20)]) : Buffer.alloc(0) });
  await expect(page.getByTestId("referencia-nome")).toContainText("vídeo MP4");
  await abas.first().click();
  await expect(page.getByTestId("estudio-area-1").getByTestId("midia-imagem")).toBeVisible();
  await expect(page.getByTestId("estudio-area-2").getByTestId("painel-vazio")).toBeVisible(); // depois NÃO recebe o antes
  // vista de perfil: sem foto, vazio (sem espelhar)
  await page.getByTestId("estudio-vistas-1").click();
  await page.getByTestId("estudio-v1-perfil_dir").click();
  await expect(page.getByTestId("estudio-area-1")).toHaveAttribute("data-vista", "perfil_dir");
  await expect(page.getByTestId("estudio-area-1").getByTestId("painel-vazio")).toBeVisible();
  // vincular câmeras: mudar o 1 muda o 2
  await page.getByTestId("estudio-opcoes-1").click();
  await page.getByTestId("estudio-vincular").click();
  await page.getByTestId("estudio-vistas-1").click();
  await page.getByTestId("estudio-v1-perfil_esq").click();
  await expect(page.getByTestId("estudio-area-2")).toHaveAttribute("data-vista", "perfil_esq");
  // trocar conteúdo entre painéis, sem duplicar
  await page.getByTestId("estudio-opcoes-1").click();
  await page.getByTestId("estudio-trocar-1-2").click();
  await expect(page.getByTestId("estudio-area-1")).toHaveAttribute("data-conteudo", "depois");
  await expect(page.getByTestId("estudio-area-2")).toHaveAttribute("data-conteudo", "antes");
  // expandir um painel
  await page.getByTestId("estudio-expandir-2").click();
  const b2 = (await page.getByTestId("estudio-area-2").boundingBox())!, b1 = (await page.getByTestId("estudio-area-1").boundingBox())!;
  expect(b2.width).toBeGreaterThan(b1.width * 3);
  await page.getByTestId("estudio-expandir-2").click();
  // modelo de demonstração (rosto público) nas três vistas
  await abas.nth(2).click();
  await expect(page.getByTestId("face-vazio")).toBeVisible();
  await page.getByTestId("abrir-demo").click();
  await expect(page.getByTestId("face-origem")).toContainText("MODELO DE DEMONSTRAÇÃO", { timeout: 30_000 });
  await expect(page.getByTestId("face-demo-info")).toContainText("Apache 2.0");
  for (const v of ["frente", "perfil_dir", "perfil_esq"]) {
    await page.getByTestId(`face-vista-${v}`).click();
    await expect(page.getByTestId(`face-vista-${v}`)).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(700);
    await page.screenshot({ path: `generated-artifacts/estudio-face-${v}.png` });
  }
  // demo também aparece no painel 3
  await abas.first().click();
  await page.getByTestId("estudio-painel-3").click();
  await page.getByTestId("estudio-conteudo-3").click();
  await page.getByTestId("estudio-c3-face3d").click();
  await expect(page.getByTestId("estudio-area-3").getByTestId("painel-origem")).toContainText("DEMONSTRAÇÃO");
  await page.screenshot({ path: "generated-artifacts/estudio-hof-tres.png" });
  // simulação
  await abas.nth(3).click();
  await page.getByTestId("regiao-Lábios").click();
  await expect(page.getByTestId("regioes-marcadas")).toContainText("Lábios");
  // fechar e reabrir: Painéis primeiro, importações preservadas
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("estudio-facial")).toHaveCount(0);
  await regua.getByTestId("odonto-grupo-hof").click();
  await expect(abas.first()).toHaveAttribute("aria-selected", "true");
  await abas.nth(1).click();
  await expect(page.getByTestId("slot-nome-antes-frente")).toHaveText("a.png");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByTestId("odonto-grupo-hof").click({ timeout: 90_000 });
  await page.getByTestId("estudio-abas").getByRole("tab").nth(1).click();
  await expect(page.getByTestId("slot-nome-antes-frente")).toHaveText("a.png", { timeout: 20_000 });
  expect(posts).toEqual([]);
});

test("Bucomaxilo: botão, faixa, implante como camada separada sem alinhamento", async ({ page }) => {
  const posts = await preparar(page, "odontologia", ["cirurgia-bucomaxilofacial"]);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  const regua = page.getByTestId("odonto-regua");
  await expect(regua.getByTestId("odonto-grupo-bucomaxilo")).toContainText("BUCOMAXILO — FACE E IMPLANTES", { timeout: 90_000 });
  await expect(regua.locator("button")).toHaveCount(3);
  await expect(regua.getByTestId("odonto-grupo-hof")).toHaveCount(0);
  await regua.getByTestId("odonto-grupo-bucomaxilo").click();
  await expect(page.getByTestId("estudio-titulo")).toHaveText(/Bucomaxilo · Face e Implantes/i);
  const abas = page.getByTestId("estudio-abas").getByRole("tab");
  expect((await abas.allTextContents()).map((t) => t.trim())).toEqual(ABAS_BUCO);
  await abas.nth(2).click();
  await page.getByTestId("abrir-demo").click();
  await expect(page.getByTestId("face-origem")).toContainText("MODELO DE DEMONSTRAÇÃO", { timeout: 30_000 });
  await abas.nth(3).click();
  await page.getByTestId("input-implante").setInputFiles({ name: "implante.obj", mimeType: "text/plain", buffer: OBJ });
  await expect(page.getByTestId("implante-nome")).toContainText("OBJ, 4 triângulos");
  await expect(page.getByTestId("implante-registro")).toContainText("SEM REGISTRO DE ALINHAMENTO");
  await expect(page.getByTestId("implante-camadas")).toContainText("PENDENTE");
  await page.getByTestId("implante-modo-implante").click();
  await expect(page.getByTestId("implante-modo-implante")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("input-implante").setInputFiles({ name: "falso.obj", mimeType: "text/plain", buffer: Buffer.from("isto não é malha") });
  await expect(page.getByTestId("estudio-erro")).toContainText("não é um GLB, OBJ ou STL válido");
  await page.screenshot({ path: "generated-artifacts/estudio-bucomaxilo-implante.png" });
  expect(posts).toEqual([]);
});

test("Odontologia sem HOF mantém o terceiro botão atual", async ({ page }) => {
  await preparar(page, "odontologia", ["estetica-dental"]);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  const regua = page.getByTestId("odonto-regua");
  await expect(regua.getByTestId("odonto-grupo-plano")).toContainText("PLANO DE TRATAMENTO", { timeout: 90_000 });
  await expect(regua.getByTestId("odonto-grupo-hof")).toHaveCount(0);
  await expect(regua.getByTestId("odonto-grupo-bucomaxilo")).toHaveCount(0);
  await expect(regua.locator("button")).toHaveCount(3);
});

test("Medicina não mostra o andar odontológico nem HOF", async ({ page }) => {
  await preparar(page, "medicina", ["harmonizacao-orofacial-hof"]);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("cockpit-tabs").or(page.locator("main")).first()).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(2500);
  await expect(page.getByTestId("odonto-regua")).toHaveCount(0);
  await expect(page.getByTestId("odonto-grupo-hof")).toHaveCount(0);
});

test("HOF no tema escuro", async ({ page }) => {
  await preparar(page, "odontologia", ["harmonizacao-orofacial-hof"], true);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await page.getByTestId("odonto-grupo-hof").click({ timeout: 90_000 });
  await expect(page.getByTestId("estudio-facial")).toBeVisible();
  await page.screenshot({ path: "generated-artifacts/estudio-hof-escuro.png" });
});
