import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

/**
 * Imagens → Odontologia → Fotos Clínicas. Sessão, clínicas, clientes e imagens 100% sintéticos; nenhum prontuário.
 * A API é simulada aqui seguindo o contrato do servidor (o servidor real é provado por
 * artifacts/api-server/src/tests/odonto-fotos-clinicas.test.ts, com banco descartável).
 */
const GRUPOS = [
  { id: "dentes-gengiva", rotulo: "Dentes e gengiva", vistas: [{ id: "frontal-oclusao", rotulo: "Frontal em oclusão" }, { id: "lateral-direita", rotulo: "Lateral direita" }] },
  { id: "rosto-sorriso", rotulo: "Rosto e sorriso", vistas: [{ id: "sorriso-posado", rotulo: "Sorriso posado" }] },
  { id: "perfis-giro", rotulo: "Perfis e giro", vistas: [{ id: "perfil-direito", rotulo: "Perfil direito" }] },
];

function crc32(b: Buffer): number {
  let c, crc = 0xffffffff;
  for (const x of b) { c = (crc ^ x) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
/** PNG fictício de cor sólida (retrato 40x50), válido para o navegador. */
function png(r: number, g: number, b: number): Buffer {
  const w = 40, h = 50, linha = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => linha));
  const bloco = (tipo: string, dados: Buffer) => {
    const t = Buffer.concat([Buffer.from(tipo), dados]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(dados.length); crc.writeUInt32BE(crc32(t));
    return Buffer.concat([len, t, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco("IHDR", ihdr), bloco("IDAT", deflateSync(raw)), bloco("IEND", Buffer.alloc(0))]);
}

interface Foto { id: number; vista: string; vistaRotulo: string; grupo: string; dataFoto: string; nomeOrigem: string | null; bytes: number; criadoEm: string; hash: string; corpo: Buffer }

async function preparar(page: Page, estado: { fotos: Map<number, Foto[]>; proximoId: { n: number } }) {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
  });
  const cliente = (id: number, name: string) => ({
    id, name, cpf: "52998224725", email: "x@example.invalid", phone: "11900000000",
    status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  });
  const clinicas = [{ id: 99001, nome: "TESTE VISUAL Odontologia", status: "ATIVO", ativa: true, categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }] }];
  await page.route("**/api/**", async (route) => {
    const req = route.request(); const { pathname } = new URL(req.url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const m = /^\/api\/odonto\/clientes\/(\d+)\/fotos-clinicas(?:\/(\d+)\/imagem)?$/.exec(pathname);
    if (m) {
      const cid = Number(m[1]);
      if (cid === 77) return json({ error: "Cliente não encontrado nesta clínica." }, 404); // cliente de outra clínica
      const lista = estado.fotos.get(cid) ?? [];
      if (m[2]) {
        const f = lista.find((x) => x.id === Number(m[2]));
        if (!f) return json({ error: "Foto não encontrada nesta clínica." }, 404);
        return route.fulfill({ status: 200, contentType: "image/png", body: f.corpo });
      }
      if (req.method() === "POST") {
        const q = new URL(req.url()).searchParams; const corpo = req.postDataBuffer() ?? Buffer.alloc(0);
        const hash = createHash("sha256").update(corpo).digest("hex");
        const igual = lista.find((x) => x.hash === hash);
        if (igual) return json({ id: igual.id, duplicado: true }, 200);
        const vista = GRUPOS.flatMap((g) => g.vistas.map((v) => ({ v, g }))).find((x) => x.v.id === q.get("vista"));
        if (!vista) return json({ error: "Vista fotográfica inválida." }, 400);
        const f: Foto = { id: estado.proximoId.n++, vista: vista.v.id, vistaRotulo: vista.v.rotulo, grupo: vista.g.id, dataFoto: q.get("dataFoto")!, nomeOrigem: q.get("nomeOrigem"), bytes: corpo.length, criadoEm: new Date().toISOString(), hash, corpo };
        estado.fotos.set(cid, [f, ...lista].sort((a, b) => b.dataFoto.localeCompare(a.dataFoto) || b.id - a.id));
        return json({ id: f.id, duplicado: false }, 201);
      }
      return json({ grupos: GRUPOS, fotos: lista.map(({ hash: _h, corpo: _c, ...pub }) => pub) });
    }
    if (pathname === "/api/collaborator/me") {
      return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    }
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas });
    if (pathname === "/api/clients/42") return json(cliente(42, "Cliente Sintético Odonto"));
    if (pathname === "/api/clients/77") return json(cliente(77, "Cliente Sintético De Outra Clínica"));
    if (pathname === "/api/clients") return json([cliente(42, "Cliente Sintético Odonto")]);
    if (/fotos-corpo/.test(pathname)) return json({ angulos: [], series: [] });
    return json([]);
  });
}

const abrir = (page: Page, id = 42) => page.goto(`/cockpit/${id}/cadastro`, { waitUntil: "domcontentloaded" });
const abrirFotosClinicas = async (page: Page) => {
  await page.getByRole("button", { name: /IMAGENS/ }).click({ timeout: 90_000 });
  await page.getByTestId("odonto-imagem-fotos-clinicas").click();
  await expect(page.getByTestId("fotos-clinicas")).toBeVisible();
};
async function anexar(page: Page, vista: string, data: string, corpo: Buffer, nome: string) {
  await page.getByTestId("foto-vista").selectOption(vista);
  await page.getByTestId("foto-data").fill(data);
  await page.getByTestId("foto-arquivo").setInputFiles({ name: nome, mimeType: "image/png", buffer: corpo });
  await page.getByTestId("foto-anexar").click();
}
test.describe.configure({ timeout: 180_000 });

for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test.describe(`Fotos Clínicas no ${nome}`, () => {
    test.use({ viewport });

    test("anexa, identifica por data e vista, amplia, reabre depois de sair e volta, sem duplicar", async ({ page }) => {
      const estado = { fotos: new Map<number, Foto[]>(), proximoId: { n: 1 } };
      await preparar(page, estado);
      await abrir(page);
      await abrirFotosClinicas(page);
      await expect(page.getByTestId("fotos-grupo-vazio")).toBeVisible();
      await expect(page.locator('[data-testid^="foto-grupo-"]')).toHaveText(["Dentes e gengiva (0)", "Rosto e sorriso (0)", "Perfis e giro (0)"]);
      await page.screenshot({ path: `generated-artifacts/fotos-clinicas-vazio-${nome}.png` });

      // recusas antes de enviar
      await page.getByTestId("foto-anexar").click();
      await expect(page.getByTestId("foto-aviso")).toHaveText("Escolha a vista da foto.");
      await page.getByTestId("foto-vista").selectOption("frontal-oclusao");
      await page.getByTestId("foto-data").fill("2099-01-01");
      await page.getByTestId("foto-anexar").click();
      await expect(page.getByTestId("foto-aviso")).toContainText("não pode ser futura");

      // três fotos fictícias em três grupos e datas
      await anexar(page, "frontal-oclusao", "2026-12-18", png(200, 60, 60), "frente.png");
      await expect(page.getByTestId("foto-aviso")).toHaveText("Foto anexada.");
      await anexar(page, "sorriso-posado", "2026-12-10", png(60, 160, 90), "sorriso.png");
      await anexar(page, "perfil-direito", "2026-12-19", png(70, 90, 200), "perfil.png");
      await expect(page.locator('[data-testid^="foto-grupo-"]')).toHaveText(["Dentes e gengiva (1)", "Rosto e sorriso (1)", "Perfis e giro (1)"]);

      // duplicata: a mesma imagem não vira segunda foto
      await anexar(page, "lateral-direita", "2026-12-18", png(200, 60, 60), "copia.png");
      await expect(page.getByTestId("foto-aviso")).toContainText("já estava anexada");
      await page.getByTestId("foto-grupo-dentes-gengiva").click();
      await expect(page.locator('[data-testid^="foto-miniatura-"]')).toHaveCount(1);
      await expect(page.getByRole("list", { name: "Fotos do grupo" })).toContainText("Frontal em oclusão");
      await expect(page.getByRole("list", { name: "Fotos do grupo" })).toContainText("18/12/2026");
      await expect(page.getByTestId("foto-clinica-img").first()).toBeVisible();
      await page.screenshot({ path: `generated-artifacts/fotos-clinicas-galeria-${nome}.png` });

      // ampliar e navegar dentro do grupo
      await page.locator('[data-testid^="foto-miniatura-"]').first().click();
      const dialogo = page.getByRole("dialog");
      await expect(dialogo).toContainText("Frontal em oclusão");
      await expect(dialogo).toContainText("18/12/2026");
      await expect(dialogo.getByTestId("foto-clinica-img")).toBeVisible();
      await expect(dialogo.getByText("1 de 1")).toBeVisible();
      await page.screenshot({ path: `generated-artifacts/fotos-clinicas-ampliada-${nome}.png` });
      await page.keyboard.press("Escape");
      await expect(dialogo).toBeHidden();

      // sair e voltar: recarrega a página e reabre tudo
      await page.reload({ waitUntil: "domcontentloaded" });
      await abrirFotosClinicas(page);
      await expect(page.locator('[data-testid^="foto-grupo-"]')).toHaveText(["Dentes e gengiva (1)", "Rosto e sorriso (1)", "Perfis e giro (1)"]);
      await page.getByTestId("foto-grupo-perfis-giro").click();
      await expect(page.getByRole("list", { name: "Fotos do grupo" })).toContainText("Perfil direito");
      await expect(page.getByRole("list", { name: "Fotos do grupo" })).toContainText("19/12/2026");
      await expect(page.getByTestId("foto-clinica-img").first()).toBeVisible();
    });

    test("galeria anterior e demais imagens odontológicas continuam como estavam", async ({ page }) => {
      const estado = { fotos: new Map<number, Foto[]>(), proximoId: { n: 1 } };
      await preparar(page, estado);
      await abrir(page);
      await page.getByRole("button", { name: /IMAGENS/ }).click({ timeout: 90_000 });
      await expect(page.locator("#cc-imagem-cliente").getByText("Foto do cadastro")).toBeVisible();
      await expect(page.locator('[data-testid^="odonto-imagem-"]')).toHaveText(["Fotos Clínicas", "Radiografias", "Tomografia DICOM", "Escaneamentos STL"]);
      for (const id of ["radiografias", "tomografia-dicom", "escaneamentos-stl"]) {
        await page.getByTestId(`odonto-imagem-${id}`).click();
        await expect(page.getByTestId("odonto-imagens").getByTestId("odonto-indisponivel")).toBeVisible();
        await expect(page.getByTestId("fotos-clinicas")).toHaveCount(0);
      }
      // a galeria anterior (fotos de evolução) abre como sempre
      await page.getByRole("button", { name: "Fotos de evolução" }).click();
      await expect(page.getByRole("dialog")).toContainText("Fotos de evolução");
      await page.keyboard.press("Escape");
      // o botão principal continua único
      await expect(page.getByRole("button", { name: /IMAGENS/ })).toHaveCount(1);
    });

    test("cliente de outra clínica: a tela mostra a recusa do servidor e nenhuma foto", async ({ page }) => {
      const estado = { fotos: new Map<number, Foto[]>(), proximoId: { n: 1 } };
      await preparar(page, estado);
      await abrir(page, 77);
      await abrirFotosClinicas(page).catch(() => undefined);
      await expect(page.getByTestId("fotos-clinicas-erro")).toContainText("Cliente não encontrado nesta clínica.");
      await expect(page.locator('[data-testid^="foto-miniatura-"]')).toHaveCount(0);
      await page.screenshot({ path: `generated-artifacts/fotos-clinicas-recusa-${nome}.png` });
    });
  });
}
