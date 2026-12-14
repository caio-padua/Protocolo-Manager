import { expect, test, type Page } from "@playwright/test";

/**
 * (importação de ZIP) Prévia privada da Minha Arcada. O STL abaixo é SINTÉTICO (ferradura de blocos), gerado só para provar
 * o visualizador. Não é exame de ninguém. O exame real é aberto pelo Dr. Caio no próprio navegador.
 */
function stlSintetico(raio: number, dentes = 14): Buffer {
  const tri: number[][][] = [];
  const caixa = (cx: number, cy: number, w: number, d: number, h: number, rot: number) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    const p = (x: number, y: number, z: number): number[] => [cx + x * c - y * s, cy + x * s + y * c, z];
    const v = [p(-w, -d, 0), p(w, -d, 0), p(w, d, 0), p(-w, d, 0), p(-w, -d, h), p(w, -d, h), p(w, d, h), p(-w, d, h)];
    for (const f of [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]]) tri.push(f.map((i) => v[i]!));
  };
  for (let i = 0; i < dentes; i++) {
    const a = Math.PI * (0.1 + 0.8 * i / (dentes - 1));
    caixa(raio * Math.cos(a), raio * Math.sin(a) * 0.8, 3, 2.2, 8 + (i % 3), a + Math.PI / 2);
  }
  const b = Buffer.alloc(84 + tri.length * 50);
  b.writeUInt32LE(tri.length, 80);
  tri.forEach((t, i) => {
    const o = 84 + i * 50;
    t.forEach((v, k) => v.forEach((n, j) => b.writeFloatLE(n, o + 12 + k * 12 + j * 4)));
  });
  return b;
}

async function preparar(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
  });
  const cliente = {
    id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000",
    status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas: [{ id: 99001, nome: "TESTE VISUAL Odontologia", status: "ATIVO", ativa: true, categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }] }] });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}

test.describe.configure({ timeout: 420_000 });
test.use({ viewport: { width: 1366, height: 900 } });

import { existsSync, readdirSync } from "node:fs";
const ZIPS = existsSync("attached_assets") ? readdirSync("attached_assets").filter((f) => f.startsWith("19555_") && f.endsWith(".zip")) : [];

test("Minha Arcada: importa ZIP real, desmembra, renomeia, baixa e preserva o ZIP original", async ({ page }) => {
  test.skip(ZIPS.length === 0, "ZIP real do Dr. Caio não está no ambiente.");
  const enviados: string[] = [];
  const gravados: { nome: string; origem: string | null; papel: string | null; data: string | null; bytes: number }[] = [];
  await preparar(page);
  await page.route("**/api/odonto/clientes/42/exames**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") {
      const u = new URL(req.url());
      gravados.push({ nome: u.searchParams.get("nome")!, origem: u.searchParams.get("nomeOrigem"), papel: u.searchParams.get("papel"), data: u.searchParams.get("dataExame"), bytes: req.postDataBuffer()?.length ?? 0 });
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: gravados.length, categoria: "scan", sha256: "x", duplicado: false }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ exames: [] }) });
  });
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
  const painel = page.getByTestId("arcada-previa");
  await painel.getByTestId("arcada-input-importar").setInputFiles(`attached_assets/${ZIPS[0]}`);
  const itens = painel.getByTestId("arcada-item");
  await expect(itens).toHaveCount(6, { timeout: 60_000 });
  const nomes = await painel.getByTestId("arcada-nome-novo").allTextContents();
  console.log(nomes.join("\n"));
  expect(nomes[0]).toBe("26.11.28 ESCANEAMENTO 3D BÁSICO SEM COR ARCADA SUPERIOR CLIENTE SINTÉTICO ODONTO.STL");
  expect(nomes.every((n) => n === n.toUpperCase() || /\.(STL|PDF)$/.test(n))).toBe(true);
  await expect(painel.getByTestId("arcada-origem").first()).toContainText("Origem: upper.stl");
  await expect(painel.getByTestId("arcada-visualizador").locator("canvas")).toBeVisible();
  await expect(painel.getByTestId("arcada-provas").locator('tr[data-selo="verificado"]')).toHaveCount(3, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "generated-artifacts/arcada-importada-zip.png" });
  await page.getByTestId("odonto-modal").getByRole("tab", { name: "Arquivos" }).click();
  const dl = page.waitForEvent("download");
  await painel.getByTestId("arcada-baixar-zip").click();
  expect((await dl).suggestedFilename()).toBe(ZIPS[0]);
  expect(gravados).toHaveLength(0); // importar nao grava sozinho
  await painel.getByTestId("arcada-gravar").click();
  await expect(painel.getByTestId("arcada-gravacao")).toContainText("Gravado: 7 novo(s), 0 já existia(m).", { timeout: 240_000 });
  expect(gravados[0]!.nome).toBe(ZIPS[0]);
  expect(gravados[0]!.bytes).toBeGreaterThan(10_000_000); // zip inteiro
  expect(gravados.slice(1).map((g) => g.origem?.split(" ")[0])).toEqual(["upper.stl", "lower.stl", "bite1.stl", "bite2.stl", "bite3.stl", "19555_1795810357523_CAIO"]);
  expect(gravados[1]).toMatchObject({ data: "26.11.28", papel: "ARCADA SUPERIOR" });
  expect(gravados).toHaveLength(7);
});
