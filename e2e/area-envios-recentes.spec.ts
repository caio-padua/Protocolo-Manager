/**
 * SPEC 3 (adendo 16/11/2026): aba ENVIAR da Área do Cliente com o terceiro painel "ENVIOS RECENTES".
 * API simulada com dados SINTÉTICOS (o servidor é provado em exam-marcos-envio-postgres.test.ts). Nenhum paciente real.
 * Prova visual: ordem dos painéis, barra segmentada igual à do protocolo, etapas, sem 100% antes do fim, celular e desktop.
 */
import { test, expect, type Page } from "@playwright/test";
import { entrarNaArea } from "./_apoio/entrar-area";

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const ISO = "2026-11-16T15:00:00.000Z";
const et = (estados: Array<"pendente" | "executando" | "concluido" | "falhou">, metodoId = "Conferência automática de nome, CPF e nascimento") => {
  const base = [["arquivo_recebido", "Arquivo recebido"], ["leitura_preliminar", "Leitura preliminar"], ["dados_extraidos", "Dados extraídos"], ["identidade_validada", "Identificação validada"], ["revisao_c1", "Revisão C1"], ["revisao_c2", "Revisão C2"]];
  return base.map(([chave, rotulo], i) => ({ chave, rotulo, estado: estados[i], em: estados[i] === "concluido" ? ISO : null, metodo: chave === "identidade_validada" && estados[i] === "concluido" ? metodoId : null }));
};
const AV = { rotulo: "Cérebro e sinapses (medicina de alta precisão) — configuração pendente", estado: "pendente" };
const RES = (o: Record<string, unknown> = {}) => ({
  total: 12, elegiveis: 10, convertidos: 2, cincoZonas: 8, simples: 1, divergentes: 1, semClassificacao: 0, faixaIncompleta: 0, faltaSexo: 0, pendentes: 2,
  excluidos: { naoMapeados: 1, semUnidadeHomologada: 1, semValorNumerico: 0 },
  leituras: { leituras: ["gemini", "claude"], reconciliacao: "concluida", analitosRetiradosPorConflito: 0 }, ...o,
});
const ENVIOS = [
  { id: 3, arquivo: "hemograma-sintetico-em-andamento.pdf", enviadoEm: ISO, etapa: "identidade", situacao: "Em conferência pela equipe", finalizado: false, analitos: 0, percentual: 50, resultados: null, etapas: et(["concluido", "concluido", "concluido", "pendente", "pendente", "pendente"]), etapaAvancada: AV },
  { id: 2, arquivo: "perfil-sintetico-validado.pdf", enviadoEm: ISO, etapa: "concluido", situacao: "Concluído", finalizado: true, analitos: 12, percentual: 100, resultados: RES(), etapas: et(["concluido", "concluido", "concluido", "concluido", "concluido", "concluido"]), etapaAvancada: AV },
  { id: 1, arquivo: "arquivo-sintetico-ilegivel.pdf", enviadoEm: ISO, etapa: "erro", situacao: "Não foi possível ler este arquivo", finalizado: true, analitos: 0, percentual: 17, resultados: null, etapas: et(["concluido", "falhou", "pendente", "pendente", "pendente", "pendente"]), etapaAvancada: AV },
];
const ENVIOS_DIVERGENTES = [{
  id: 44,
  arquivo: "documento-de-teste-sintetico.pdf",
  enviadoEm: ISO,
  etapa: "identidade",
  situacao: "Em conferência pela equipe",
  finalizado: false,
  analitos: 0,
  percentual: 50,
  resultados: null,
  etapas: et(["concluido", "concluido", "concluido", "pendente", "pendente", "pendente"]),
  etapaAvancada: AV,
  inconsistenciaIdentidade: {
    nome: { valor: "Bruno H. de Exemplo Lima", status: "diferente" },
    cpf: { valor: "000.0••.•••-••", status: "diferente" },
    dataNascimento: { valor: "04/05/1970", status: "igual" },
  },
}];
const PROTO = [{ id: 1, title: "Protocolo Sintético de Teste", status: "active", startDate: "2026-10-01", endDate: "2026-12-31", unit: "Sede", serviceType: "ev", totalSessions: 8, completedSessions: 3, totalValue: 0, items: [] }];

async function preparar(page: Page, envios: unknown, status = 200) {
  const escritas: string[] = [];
  await page.route("**/api/area-paciente/**", (r) => {
    const req = r.request(); const u = new URL(req.url()).pathname;
    if (req.method() !== "GET") escritas.push(`${req.method()} ${u}`);
    if (u.endsWith("/exames/envios")) return r.fulfill(json(envios, status));
    if (u.endsWith("/exames/evolucao")) return r.fulfill(json({ columns: [], analytes: [], zones: [] }));
    if (u.endsWith("/protocolos")) return r.fulfill(json(PROTO));
    if (u.endsWith("/resumo")) return r.fulfill(json({ client: { name: "Maria Sintética" }, protocolsCount: 0, activeProtocolsCount: 0, totalSessions: 0, completedSessions: 0, nextSession: null }));
    return r.fulfill(json([]));
  });
  return escritas;
}
async function semRolagemHorizontal(page: Page) {
  const l = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vis: window.innerWidth }));
  expect(l.doc).toBeLessThanOrEqual(l.vis + 1);
}
async function abrirEnviar(page: Page) {
  await entrarNaArea(page);
  await page.locator("nav").getByRole("button", { name: /UPLOAD EXAMES/ }).click({ timeout: 20000 });
}

for (const vp of [{ nome: "celular", width: 390, height: 844 }, { nome: "desktop", width: 1280, height: 900 }]) {
  test.describe(`Envios recentes — ${vp.nome}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("ordem: formulário de envio acima de ENVIOS RECENTES; cartões do mais novo ao mais antigo", async ({ page }) => {
      await preparar(page, ENVIOS);
      await abrirEnviar(page);
      const form = page.getByText("UPLOAD DE EXAMES, LAUDOS E DOCUMENTOS", { exact: true }).first();
      const painel = page.getByTestId("painel-envios-recentes");
      await expect(painel).toBeVisible({ timeout: 15000 });
      const yForm = (await form.boundingBox())!.y, yPainel = (await painel.boundingBox())!.y;
      expect(yForm).toBeLessThan(yPainel);
      const ids = await page.locator('[data-testid^="envio-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
      expect(ids).toEqual(["envio-3", "envio-2", "envio-1"]);
      await expect(painel.getByText(/Atualização automática a cada 4 segundos/)).toBeVisible();
      await expect(painel.getByText(/tempo real/i)).toHaveCount(0);
      await semRolagemHorizontal(page);
      await page.screenshot({ path: `specs/paxterloop/evidencias/envios/envios-${vp.nome}.png`, fullPage: true });
    });

    test("percentuais e etapas: 50% pendente, 100% só validado, falha em vermelho; etapa avançada neutra", async ({ page }) => {
      await preparar(page, ENVIOS);
      await abrirEnviar(page);
      const c3 = page.getByTestId("envio-3"), c2 = page.getByTestId("envio-2"), c1 = page.getByTestId("envio-1");
      await expect(c3).toContainText("50%"); await expect(c3).toContainText("3 de 6 etapas");
      await expect(c3.getByTestId("etapa-3-identidade_validada")).toContainText("Pendente");
      await expect(c3.getByTestId("etapa-3-avancada")).toHaveCount(0);
      await expect(c3.getByTestId("legenda-3")).toContainText("confirmando que este exame pertence a você");
      await expect(c3.getByTestId("etapa-3-revisao_c2")).toContainText("motor clínico do sistema distribui cada resultado");
      await expect(c3).not.toContainText("100%");
      await expect(c2).toContainText("100%");
      
      await expect(c2.getByTestId("legenda-2")).toContainText("conferido com o seu nome");
      await expect(c3.getByTestId("resultados-3")).toHaveCount(0);
      await expect(c2.getByTestId("legenda-2")).toContainText("equipe técnica e pelo Cérebro Clínico");
      await expect(c1.getByTestId("etapa-1-leitura_preliminar")).toContainText("Falhou");
      await expect(c1).toContainText("Envie uma versão mais nítida");
      await expect(page.getByText(/em breve/i)).toHaveCount(0);
    });

    test("hover provisório aparece só em 100% e o cartão 100% não mostra a etapa avançada", async ({ page }) => {
      await preparar(page, ENVIOS);
      await abrirEnviar(page);
      const c2 = page.getByTestId("envio-2");
      await expect(c2.getByTestId("etapa-2-avancada")).toHaveCount(0);
      await expect(c2.getByTestId("legenda-2")).toContainText("8 de 10 resultados elegíveis foram classificados nas faixas de referência");
      await expect(c2.getByTestId("legenda-2")).toContainText("2 pendentes de revisão ou curadoria");
      await expect(c2.getByTestId("legenda-2")).not.toContainText("todos");
      await expect(c2.getByTestId("resultados-2")).toContainText("8 de 10");
      await expect(c2.getByTestId("resultados-2")).toContainText("Fora: sem cadastro no catálogo");
      await expect(c2).toContainText("Verificado, com pendências");
      await expect(c2.getByRole("note")).toHaveCount(0);
    });

    test("estados: vazio, erro de conexão e nenhuma escrita na API", async ({ page }) => {
      const escritas = await preparar(page, []);
      await abrirEnviar(page);
      await expect(page.getByText("Nenhum arquivo enviado ainda.")).toBeVisible({ timeout: 15000 });
      expect(escritas).toEqual([]);
    });
    test("erro do servidor mostra aviso e continua tentando", async ({ page }) => {
      await preparar(page, { error: "x" }, 500);
      await abrirEnviar(page);
      await expect(page.getByText("Não foi possível atualizar agora. Tentando novamente.")).toBeVisible({ timeout: 15000 });
    });
  });
}

test("referência: barra do envio usa a mesma barra segmentada do protocolo do paciente", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparar(page, ENVIOS);
  await entrarNaArea(page);
  await page.locator("nav").getByRole("button", { name: /PROTOCOLOS/ }).click({ timeout: 20000 });
  await expect(page.getByText("Protocolo Sintético de Teste")).toBeVisible({ timeout: 15000 });
  const nProto = await page.locator(".paxter-bar-track").count();
  expect(nProto).toBeGreaterThan(0);
  await page.screenshot({ path: "specs/paxterloop/evidencias/envios/referencia-protocolo-celular.png", fullPage: true });
  await page.locator("nav").getByRole("button", { name: /UPLOAD EXAMES/ }).click();
  await expect(page.getByTestId("envio-3")).toBeVisible({ timeout: 15000 });
  expect(await page.getByTestId("envio-3").locator(".paxter-bar-track").count()).toBe(6);
});

test("a aba EVOLUÇÃO não mostra envios nem processamento de upload (isso fica só em UPLOAD EXAMES)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparar(page, ENVIOS);
  await entrarNaArea(page);
  await page.locator("nav").getByRole("button", { name: /EVOLUÇÃO/ }).click({ timeout: 20000 });
  await expect(page.getByText(/Ainda não há resultados visíveis nesta evolução/i)).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("painel-envios-recentes")).toHaveCount(0);
  await expect(page.locator('[data-testid^="envio-"]')).toHaveCount(0);
  await expect(page.getByText("Cadastro de Faixas de TODOS os exames")).toHaveCount(0);
  await semRolagemHorizontal(page);
});

test("cartão de envio: mostra o nome original e o nome renomeado, e minimiza/maximiza", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const renomeado = { ...ENVIOS[1], id: 7, arquivo: "26.11.16 LABOR MARIA SINTETICA.pdf", nomeOriginal: "laudo-original-sintetico.pdf", nomeRenomeado: "26.11.16 LABOR MARIA SINTETICA.pdf" };
  const semRenomear = { ...ENVIOS[1], id: 8, arquivo: "sem-renomear-sintetico.pdf", nomeOriginal: "sem-renomear-sintetico.pdf", nomeRenomeado: null };
  await preparar(page, [renomeado, semRenomear]);
  await abrirEnviar(page);
  const c7 = page.getByTestId("envio-7"), c8 = page.getByTestId("envio-8");
  await expect(c7.getByTestId("nomes-envio-7")).toContainText("laudo-original-sintetico.pdf", { timeout: 15000 });
  await expect(c7.getByTestId("nomes-envio-7")).toContainText("26.11.16 LABOR MARIA SINTETICA.pdf");
  await expect(c8.getByTestId("nomes-envio-8")).toContainText("Sem renomeação até agora");
  await c7.getByTestId("alternar-envio-7").click();
  await expect(c7.getByTestId("nomes-envio-7")).toHaveCount(0);
  await expect(c7.getByTestId("legenda-7")).toHaveCount(0);
  await expect(c7).toContainText("laudo-original-sintetico.pdf");
  await c7.getByTestId("alternar-envio-7").click();
  await expect(c7.getByTestId("legenda-7")).toBeVisible();
  await semRolagemHorizontal(page);
});

test("100% sem pendências: frase 'sem pendências'; classificação nunca é afirmada sem contagem", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const limpo = { ...ENVIOS[1], resultados: RES({ total: 5, elegiveis: 5, convertidos: 0, cincoZonas: 5, simples: 0, divergentes: 0, pendentes: 0, excluidos: { naoMapeados: 0, semUnidadeHomologada: 0, semValorNumerico: 0 } }) };
  const semContagem = { ...ENVIOS[1], id: 9, resultados: null };
  await preparar(page, [limpo, semContagem]);
  await abrirEnviar(page);
  await expect(page.getByTestId("legenda-2")).toContainText("5 de 5 resultados elegíveis foram classificados nas faixas de referência; sem pendências.");
  await expect(page.getByTestId("envio-2")).toContainText("Validado");
  await expect(page.getByTestId("legenda-9")).toContainText("A contagem dos resultados não está disponível");
  await expect(page.getByTestId("legenda-9")).not.toContainText("classificados nas faixas");
  await semRolagemHorizontal(page);
  await page.screenshot({ path: "specs/paxterloop/evidencias/envios/envio-100-resultados-celular.png", fullPage: true });
});

for (const vp of [{ nome: "celular", width: 390, height: 844 }, { nome: "desktop", width: 1280, height: 900 }]) {
  test(`divergência de identidade visível com privacidade preservada — ${vp.nome}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await preparar(page, ENVIOS_DIVERGENTES);
    await abrirEnviar(page);
    const painel = page.getByTestId("identity-issue-44");
    await expect(painel).toBeVisible({ timeout: 15000 });
    await expect(painel).toContainText("DIVERGÊNCIA DE IDENTIDADE");
    await expect(painel).toContainText("Bruno H. de Exemplo Lima");
    await expect(painel).toContainText("CPF no documento");
    await expect(painel).toContainText("000.0••.•••-••");
    await expect(painel).toContainText("04/05/1970");
    await expect(painel).toContainText("Diferente do cadastro");
    await expect(painel).toContainText("Compatível");
    await expect(painel).not.toContainText("000.000.000-00");
    await expect(painel).not.toContainText("VALOR_CLINICO_SINTETICO");
    await painel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `/tmp/identidade-divergente-${vp.nome}.png` });
    await painel.getByRole("button", { name: "ENVIAR O EXAME CORRETO" }).click();
    await expect(page.locator("#formulario-upload-exame")).toBeVisible();
    await semRolagemHorizontal(page);
  });
}

test("após upload, a mesma divergência aparece e o botão retorna ao formulário", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await preparar(page, ENVIOS_DIVERGENTES);
  await page.route("**/api/client-portal/upload", (route) => route.fulfill(json({
    fileName: "documento-de-teste-sintetico.pdf",
    exameDocumentoId: 44,
    processamento: "iniciado",
  })));
  // Porta única do cofre (ÁREA -> NATUREZA -> TIPO + conferência + termo): respostas SIMULADAS, dados sintéticos.
  const tp = (id: string, rotulo: string, natureza: string, pasta: string) => ({ id, rotulo, natureza, pasta });
  await page.route("**/api/client-portal/cofre/**", (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u.endsWith("/catalogo")) return r.fulfill(json({ naturezas: [{ id: "exame", rotulo: "EXAME" }, { id: "laudo", rotulo: "LAUDO" }, { id: "documento", rotulo: "DOCUMENTO" }], areas: [{ id: "medicina", rotulo: "Medicina", perfil: "medico", bloqueada: false, tipos: [tp("exame_sangue", "Exame de sangue", "exame", "EXAMES")] }] }));
    if (u.endsWith("/liberacao")) return r.fulfill(json({ clinicas: [], liberados: [] }));
    if (u.endsWith("/regra")) return r.fulfill(json({ rigor: "nome", origem: "padrao", assinado: true, termo: null }));
    if (u.endsWith("/conferir")) return r.fulfill(json({ resultado: { status: "confirmado", motivos: [], nomeNoArquivo: null, cpfNoArquivo: null, nascimentoNoArquivo: null }, regra: { rigor: "nome", origem: "padrao", assinado: true }, selo: "selo-sintetico", bloqueado: false, pdfsLidos: [] }));
    return r.fulfill(json([]));
  });
  await abrirEnviar(page);
  await page.locator("#upload-cofre select").first().selectOption("medicina");
  await page.getByRole("button", { name: "EXAME", exact: true }).click();
  await page.locator("#upload-cofre select").nth(1).selectOption("exame_sangue");
  await page.locator('input[type="file"]').setInputFiles({
    name: "documento-de-teste-sintetico.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 conteúdo sintético de teste"),
  });
  await page.getByPlaceholder("Ex: 26/06/2026").fill("16/11/2026");
  await page.getByRole("button", { name: "ENVIAR ARQUIVO" }).click();
  const painel = page.getByTestId("upload-identity-issue");
  await expect(painel).toBeVisible({ timeout: 15000 });
  await expect(painel).toContainText("Bruno H. de Exemplo Lima");
  await painel.getByRole("button", { name: "ENVIAR O EXAME CORRETO" }).click();
  await expect(page.getByText("UPLOAD DE EXAMES, LAUDOS E DOCUMENTOS", { exact: true })).toBeVisible();
});
