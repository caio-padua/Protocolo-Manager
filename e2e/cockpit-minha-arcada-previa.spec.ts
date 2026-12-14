import { expect, test, type Page } from "@playwright/test";

/**
 * Prévia privada da Minha Arcada. O STL abaixo é SINTÉTICO (ferradura de blocos), gerado só para provar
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

test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1366, height: 900 } });

test("Minha Arcada: abre STL, gira, aproxima, exporta GLB e reabre", async ({ page }) => {
  const enviados: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET" && /odonto|exame/i.test(r.url())) enviados.push(r.url()); });
  await preparar(page);
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
  const painel = page.getByTestId("arcada-previa");
  const aba = (n: string) => page.getByTestId("odonto-modal").getByRole("tab", { name: n }).click();
  await expect(painel).toBeVisible();
  await expect(painel.getByTestId("arcada-vazio")).toContainText("Nenhuma arcada genérica");

  // recusa STL truncado
  const bom = stlSintetico(30);
  await painel.getByTestId("arcada-input-superior").setInputFiles({ name: "truncado.stl", mimeType: "model/stl", buffer: bom.subarray(0, 200) });
  await expect(painel.getByTestId("arcada-erro")).toContainText("incompleto ou corrompido");

  await painel.getByTestId("arcada-input-superior").setInputFiles({ name: "upper.stl", mimeType: "model/stl", buffer: bom });
  await painel.getByTestId("arcada-input-inferior").setInputFiles({ name: "lower.stl", mimeType: "model/stl", buffer: stlSintetico(27, 12) });
  const tela = painel.getByTestId("arcada-visualizador");
  await expect(tela.locator("canvas")).toBeVisible();
  const provas = painel.getByTestId("arcada-provas");
  await expect(provas).toContainText("reaberto e com os mesmos", { timeout: 30_000 });
  await expect(provas.locator('tr[data-selo="verificado"]')).toHaveCount(3);

  await page.waitForTimeout(800);
  const antes = await tela.screenshot();
  await page.screenshot({ path: "generated-artifacts/arcada-previa-inicial.png" });
  const box = (await tela.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 60, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const girado = await tela.screenshot();
  expect(Buffer.compare(antes, girado)).not.toBe(0);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(500);
  const zoom = await tela.screenshot();
  expect(Buffer.compare(girado, zoom)).not.toBe(0);
  await page.screenshot({ path: "generated-artifacts/arcada-previa-girado-zoom.png" });

  // GLB: baixa o exportado e reabre pelo botão "Abrir GLB"
  await aba("Arquivos");
  const dlp = page.waitForEvent("download", { timeout: 20000 });
  await painel.getByRole("button", { name: /Baixar GLB sem acabamento/ }).click({ timeout: 10000 });
  const download = await dlp;
  const caminho = await download.path();
  expect(caminho).toBeTruthy();
  await painel.getByTestId("arcada-input-glb").setInputFiles(caminho!);
  await expect(provas).toContainText("Sem cor nem textura no arquivo: não é GLB colorido");
  await aba("Painéis");
  // Dois andares: liga Painel 2, escolhe Conteúdo = GLB aberto, divisória muda a proporção
  const vit = page.getByTestId("vitrine");
  await vit.getByTestId("vitrine-painel-2").click();
  await vit.getByTestId("vitrine-conteudo-2").click();
  await vit.getByTestId("vitrine-c2-glb").click();
  const p2 = page.getByTestId("vitrine-grade-2");
  await expect(p2.getByTestId("vitrine-celula-2").locator("canvas")).toBeVisible({ timeout: 30000 });
  const larg = async () => (await p2.getByTestId("vitrine-celula-1").boundingBox())!.width;
  const larguraAntes = await larg();
  await p2.getByLabel("Aumentar esta tela").click();
  await expect.poll(larg).toBeGreaterThan(larguraAntes);
  // Opções do Painel 2: "com implante" ainda não existe e é dito com clareza; real x real fica possível
  await vit.getByTestId("vitrine-c2-real").click(); // a lingueta de Conteúdo continua aberta
  await vit.getByTestId("vitrine-opcoes-2").click();
  await vit.getByTestId("vitrine-o2-com-implante").click();
  await expect(p2.getByTestId("vitrine-indisponivel")).toContainText("INDISPONÍVEL NESTA ETAPA");
  await vit.getByTestId("vitrine-o2-sem-implante").click();
  await expect(p2.getByTestId("vitrine-celula-2").locator("canvas")).toBeVisible();
  // Painel 3 ligado: duas em cima e uma embaixo
  await vit.getByTestId("vitrine-painel-3").click();
  const p3 = page.getByTestId("vitrine-grade-3");
  const c1 = (await p3.getByTestId("vitrine-celula-1").boundingBox())!, c3 = (await p3.getByTestId("vitrine-celula-3").boundingBox())!;
  expect(c3.y).toBeGreaterThan(c1.y + c1.height - 2);
  await vit.getByTestId("vitrine-conteudo-3").click();
  await vit.getByTestId("vitrine-c3-dente").click();
  await expect(p3.getByTestId("vitrine-celula-3").getByTestId("vitrine-indisponivel")).toBeVisible();
  await page.screenshot({ path: "generated-artifacts/vitrine-painel3.png" });
  // volta a um painel só
  await vit.getByTestId("vitrine-painel-3").click();
  await vit.getByTestId("vitrine-painel-2").click();
  await expect(page.getByTestId("vitrine-grade-1")).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "generated-artifacts/arcada-previa-glb.png" });
  expect(enviados).toEqual([]); // nada saiu do navegador
});
