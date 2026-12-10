/**
 * Aba Classificação da empresa: Categoria + Especialidades. Rotas simuladas, dados 100% sintéticos; nada é gravado em banco real.
 * Cenários: empresa legada (área de atuação antiga), várias categorias, troca de abas sem perder escolhas, salvar e reabrir.
 */
import { expect, test, type Page, type Route } from "@playwright/test";

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const esp = (id: number, nome: string, tela: string, descricao: string | null = null) => ({ id, slug: nome.toLowerCase().replace(/\W+/g, "-"), nome, telaPlanejada: tela, descricao });
const CATALOGO = [
  { id: 1, slug: "medicina", nome: "Medicina", conselho: "CRM", observacao: null, especialidades: [esp(11, "Medicina Integrativa", "Anamnese Metabólica e Exames"), esp(12, "Dermatologia", "Mapa Facial e Estética")] },
  { id: 2, slug: "odontologia", nome: "Odontologia", conselho: "CRO", observacao: null, especialidades: [esp(21, "Estética Dental", "Odontograma Clínico", "Lentes e facetas.")] },
  { id: 3, slug: "psicologia", nome: "Psicologia", conselho: "CRP", observacao: "Sigilo Absoluto é requisito futuro; ainda não está implementado.", especialidades: [] },
];
const EMPRESA = (id: number, nome: string, extra: Record<string, unknown> = {}) => ({
  id, nome, tipo: "clinic", tipoUnidade: "CLINICA", classificacaoAssistencial: null, grauComplexidade: null, areaAtuacao: null,
  status: "ATIVO", ativa: true, cnpj: null, cnae: "86.30-5/03", regimeTributario: "simples_nacional", ...extra,
});
const LEGADA = EMPRESA(901, "Clínica Fictícia Legada", { areaAtuacao: "medicina" });
const NOVA = EMPRESA(902, "Clínica Fictícia Multi");

let salvos: Record<number, { segmentoId: number; especialidadeId: number | null }[]> = {};
const escritas: string[] = [];
const corpos: unknown[] = [];

async function abrir(page: Page, viewport = { width: 1365, height: 900 }) {
  salvos = {}; escritas.length = 0; corpos.length = 0;
  await page.setViewportSize(viewport);
  await page.addInitScript(() => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 6, name: "Sessão sintética", role: "medico" }));
  });
  await page.route("**/api/**", async (route) => {
    const req = route.request(); const p = new URL(req.url()).pathname; const m = req.method();
    if (p === "/api/collaborator/me") return json(route, { professional: { id: 6, name: "Sessão sintética", isPlatformOwner: true } });
    if (p === "/api/empresas/segmentos/catalogo") return json(route, CATALOGO);
    const seg = p.match(/^\/api\/empresas\/(\d+)\/segmentos$/);
    if (seg) {
      const id = Number(seg[1]);
      if (m === "PUT") { const b = req.postDataJSON(); corpos.push(b); salvos[id] = b.segmentos; escritas.push(`PUT ${p}`); return json(route, b.segmentos); }
      return json(route, salvos[id] ?? []);
    }
    if (p === "/api/empresas" && m === "GET") return json(route, [LEGADA, NOVA]);
    if (m !== "GET") { escritas.push(`${m} ${p}`); return json(route, { ...(m === "PUT" ? NOVA : {}), ok: true, id: 902 }); }
    return json(route, []);
  });
  await page.goto("/cadastros/empresas");
  await expect(page.getByTestId("empresa-editar-901")).toBeVisible();
}
const abrirClassificacao = async (page: Page, id: number) => {
  await page.getByTestId(`empresa-editar-${id}`).click();
  await page.getByTestId("empresa-aba-classificacao").click();
  await expect(page.getByTestId("classificacao-aba")).toBeVisible();
};
const escolherOpcao = async (page: Page, testid: string, nome: string) => {
  await page.getByTestId(`${testid}-abrir`).click();
  await page.getByTestId(`${testid}-lista`).getByRole("option", { name: nome }).click();
  await page.keyboard.press("Escape");
};

test("legado: mostra categoria do cadastro antigo, sem duplicar a área de atuação, e nada grava sem alterar", async ({ page }) => {
  await abrir(page);
  await abrirClassificacao(page, 901);
  await expect(page.getByTestId("classificacao-eixo-areaAtuacao")).toHaveCount(0);
  await expect(page.getByTestId("categoria-fichas")).toContainText("Medicina");
  await expect(page.getByTestId("categoria-legado")).toBeVisible();
  await expect(page.getByTestId("especialidades-medicina")).toBeVisible();
  expect(escritas).toEqual([]);
});

test("várias categorias e especialidades, explicação, troca de abas sem perder, salvar e reabrir", async ({ page }) => {
  await abrir(page);
  await abrirClassificacao(page, 902);
  await escolherOpcao(page, "categoria", "Odontologia");
  await escolherOpcao(page, "categoria", "Medicina");
  await escolherOpcao(page, "especialidade-odontologia", "Estética Dental");
  await expect(page.getByTestId("categoria-explicacao")).toContainText("Lentes e facetas.");
  await expect(page.getByTestId("categoria-explicacao")).toContainText("Odontograma Clínico");
  await escolherOpcao(page, "especialidade-medicina", "Medicina Integrativa");
  await expect(page.getByTestId("categoria-explicacao")).toContainText("Anamnese Metabólica e Exames");
  await escolherOpcao(page, "categoria", "Psicologia");
  await expect(page.getByTestId("categoria-explicacao")).toContainText("Sigilo Absoluto");
  // troca de abas não perde as escolhas
  await page.getByTestId("empresa-aba-ident").click();
  await page.getByTestId("empresa-aba-classificacao").click();
  await expect(page.getByTestId("categoria-fichas")).toContainText("Odontologia");
  await expect(page.getByTestId("categoria-fichas")).toContainText("Psicologia");
  await expect(page.getByTestId("especialidade-odontologia-fichas")).toContainText("Estética Dental");
  await expect(page.getByTestId("especialidade-medicina-fichas")).toContainText("Medicina Integrativa");
  await page.getByRole("button", { name: /salvar empresa/i }).click();
  await expect.poll(() => escritas.some((e) => e.startsWith("PUT /api/empresas/902/segmentos"))).toBe(true);
  expect((corpos[0] as { segmentos: unknown[] }).segmentos).toHaveLength(3);
  await expect(page.getByTestId("empresa-dialogo")).toBeHidden();
  await abrirClassificacao(page, 902);
  await expect(page.getByTestId("categoria-fichas")).toContainText("Psicologia");
  await expect(page.getByTestId("especialidade-odontologia-fichas")).toContainText("Estética Dental");
});

test("celular: sem rolagem horizontal e sem rolagem aninhada na aba", async ({ page }) => {
  await abrir(page, { width: 390, height: 780 });
  await abrirClassificacao(page, 902);
  await escolherOpcao(page, "categoria", "Medicina");
  const medidas = await page.getByTestId("classificacao-aba").evaluate((el) => {
    let aninhadas = 0;
    let p = el.parentElement;
    while (p) { const o = getComputedStyle(p).overflowY; if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight + 1) aninhadas++; p = p.parentElement; }
    return { horizontal: el.scrollWidth > el.clientWidth + 1, aninhadas };
  });
  const culpados = await page.getByTestId("classificacao-aba").evaluate((el) => {
    const L = el.getBoundingClientRect().right;
    return [...el.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().right > L + 1).slice(0, 5).map((n) => `${n.tagName}.${(n.className || "").toString().slice(0, 60)} ${Math.round(n.getBoundingClientRect().right)}>${Math.round(L)}`);
  });
  expect(culpados).toEqual([]);
  expect(medidas.horizontal).toBe(false);
  expect(medidas.aninhadas).toBeLessThanOrEqual(1);
});
