import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Pintura da arcada (somente PAXODONTO): lista, imagens, tabelas por dente, blocos dentista/protético, confirmação de custo em 2 passos no mesmo lugar. API sintética com imagens reais geradas na prova. */
const LISTA = JSON.parse(readFileSync("generated-artifacts/pintura/pintura2-lista.json", "utf8"));
const IMG = readFileSync("generated-artifacts/pintura/p2-frente-comparacao.png");
let posts: unknown[] = [];

async function preparar(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
  });
  const cliente = { id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000", status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null, clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1, classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z" };
  posts = [];
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url()); const m = route.request().method();
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") return json({ professional: { id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false, isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false, categoriaEmpresa: { slug: "odontologia", nome: "odontologia" } } });
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas: [{ id: 99001, nome: "TESTE VISUAL Odontologia", status: "ATIVO", ativa: true, categorias: [{ slug: "odontologia", nome: "Odontologia", especialidades: [] }] }] });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/\/pinturas-arcada$/.test(pathname) && m === "GET") return json({ pinturas: [LISTA], podeIniciar: true, vistasPadrao: LISTA.vistas.map((v: any) => ({ id: v.vista, rotulo: v.rotulo })), reservaPorChamadaUsd: 0.8, legenda: [{ cor: "#FAFAFA", texto: "Nos dois métodos (corte manual e pintura)" }, { cor: "#3C78FF", texto: "Só no corte manual" }, { cor: "#FF3C3C", texto: "Só na pintura" }] });
    if (/\/pinturas-arcada$/.test(pathname) && m === "POST") { posts.push(route.request().postDataJSON()); return json({ aceita: true, custoMaximoUsd: 3.2, aviso: "A pintura roda em segundo plano." }, 202); }
    if (/\/pinturas-arcada\/2\/imagem\//.test(pathname)) return route.fulfill({ status: 200, contentType: "image/png", body: IMG });
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}
test.describe.configure({ timeout: 120_000 });
for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test(`pintura da arcada no ${nome}`, async ({ page }) => {
    await page.setViewportSize(viewport); await preparar(page);
    await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
    await page.getByTestId("odonto-grupo-odontograma").click({ timeout: 90_000 });
    const modal = page.getByTestId("odonto-modal");
    await modal.getByRole("tab", { name: "Pintura da Arcada (IA de imagem)" }).click();
    const painel = modal.getByTestId("pintura-arcada-painel"); await expect(painel).toBeVisible();
    await expect(painel.getByTestId("pintura-detalhe")).toContainText("Concluída");
    await expect(painel.getByTestId("pintura-detalhe")).toContainText("não conferido");
    await expect(painel.getByTestId("pintura-img-comparacao")).toBeVisible();
    await expect(painel.getByTestId("pintura-img-comparacao").locator("img")).toBeVisible();
    await expect(painel.getByTestId("pintura-tabela-11")).toContainText("Margem gengival");
    await expect(painel.getByTestId("pintura-tabela-21")).toContainText("Lente fechada");
    await expect(painel.getByTestId("pintura-bloco-dentista")).toContainText("decisão clínica continua sendo sua");
    await expect(painel.getByTestId("pintura-bloco-protetico")).toContainText("não para fresar".replace("não para fresar", "rascunhos de estudo"));
    await painel.getByRole("tab", { name: "Oclusal" }).click();
    // Lei do Lugar Fixo: o botão que pede a confirmação não muda; a confirmação nasce num slot reservado à direita
    const pedir = painel.getByRole("button", { name: "Iniciar nova pintura" }), conf = painel.getByTestId("pintura-confirmar");
    await pedir.scrollIntoViewIfNeeded();
    const antes = (await pedir.boundingBox())!, confAntes = (await conf.boundingBox())!;
    await pedir.click();
    const depois = (await pedir.boundingBox())!, confDepois = (await conf.boundingBox())!;
    expect(Math.abs(antes.x - depois.x)).toBeLessThan(1); expect(Math.abs(antes.y - depois.y)).toBeLessThan(1);
    expect(Math.abs(confAntes.x - confDepois.x)).toBeLessThan(1); expect(Math.abs(confAntes.y - confDepois.y)).toBeLessThan(1);
    await expect(conf).toContainText("US$ 3,20");
    await page.screenshot({ path: `generated-artifacts/pintura-arcada-${nome}.png` });
    await conf.click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toMatchObject({ confirmoCustoMaximoUsd: 3.2, vistas: ["frente", "obliqua-a", "obliqua-b", "oclusal"] });
    // sem rolagem horizontal da página
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}
