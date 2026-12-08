import { expect, test, type Page } from "@playwright/test";

async function aba(page: Page, grupo: string) {
  await page.locator(".catalogo-editor:visible").getByTestId(`catalogo-aba-${grupo}`).click();
}

// Componentes reais; transporte inteiramente sintético, sem sessão, banco ou fornecedor real.
async function montar(page: Page, matriz = false, paginaCompleta = false, abrirEditor = true, comSubstancia = false, comFonte = false) {
  page.on("pageerror", (error) => { throw error; });
  const modulo = await page.request.get("/src/pages/substances/InsumosPainel.tsx");
  const versaoDependencias = (await modulo.text()).match(/@tanstack_react-query\.js\?v=([a-f0-9]+)/)?.[1];
  if (!versaoDependencias) throw new Error("Versão das dependências Vite não identificada para o teste isolado.");
  const item = (id: number) => ({
    id, versao: 1, categoria: "HOMOLOGAÇÃO SINTÉTICA", subcategoria: "Material de teste",
    nome: `Insumo sintético ${id}`, dimensao: "10 mL", cor: "Transparente", usoClinico: "Somente teste",
    unidade: "Caixa", quantidadeEmbalagem: 100, ativo: true, sintetico: true, origem: "teste",
    marcas: ["Marca sintética A", "Marca sintética B", "Marca sintética C", "Marca sintética D"],
    ofertas: [{ fornecedorId: 701, fornecedorNome: "Fornecedor sintético", marca: "Marca sintética A",
      custoUnitarioCentavos: 123, custoEmbalagemCentavos: 12345, quantidadeEmbalagem: 100,
      sintetico: true, fonte: "TESTE", dataReferencia: "2026-12-06" }],
  });
  let itens = [item(901), item(902)];
  let substancia = { id: 903, name: "SUBSTÂNCIA SINTÉTICA", category: "VITAMINICO", categoryType: "Vitamina",
    color: "#16284a", procedureType: "im", disponivel: true, durationMinutes: 2.5, pricePerUnit: 12,
    defaultDose: "DOSE SINTÉTICA", description: "Somente homologação sintética.", stockQuantity: 50,
    stockUnit: "ampolas", isBlend: false, components: [], bodySystemEffects: {}, categoryMeters: {} };
  const gravacoes: Record<string, unknown>[] = [];
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "PUT" && url.pathname.startsWith("/api/substances/")) {
      const corpo = route.request().postDataJSON();
      gravacoes.push(corpo);
      if (!url.pathname.endsWith("/components")) substancia = { ...substancia, ...corpo };
      await route.fulfill({ json: url.pathname.endsWith("/components") ? { components: [] } : substancia });
    } else if (route.request().method() === "PUT") {
      const corpo = route.request().postDataJSON();
      gravacoes.push(corpo);
      const id = Number(url.pathname.split("/").at(-1));
      itens = itens.map((i) => i.id !== id ? i : { ...i, ...corpo, versao: i.versao + 1,
        ofertas: corpo.ofertas.map((o: object) => ({ ...i.ofertas[0], ...o })) });
      await route.fulfill({ json: { id } });
    } else if (url.pathname.endsWith("/insumos/matriz")) {
      await route.fulfill({ json: { linhas: itens, fornecedores: [{ id: 701, nome: "Fornecedor sintético", ativo: true }] } });
    } else if (url.pathname.endsWith("/insumos")) {
      await route.fulfill({ json: { insumos: itens } });
    } else if (url.pathname.endsWith("/fornecedores")) {
      await route.fulfill({ json: [
        { id: 701, nome: "Fornecedor sintético", ativo: true, forneceInsumos: true, forneceSubstancias: false },
        { id: 702, nome: "Outro fornecedor sintético", ativo: true, forneceInsumos: true, forneceSubstancias: true },
        { id: 703, nome: "APENAS AMPOLAS SINTÉTICO", ativo: true, forneceInsumos: false, forneceSubstancias: true },
        { id: 704, nome: "SEM CLASSIFICAÇÃO SINTÉTICO", ativo: true, forneceInsumos: false, forneceSubstancias: false },
      ] });
    } else if (url.pathname.endsWith("/substances")) {
      await route.fulfill({ json: comSubstancia ? [substancia] : [] });
    } else if (url.pathname.endsWith("/catalog-options")) {
      await route.fulfill({ json: [] });
    } else if (url.pathname.endsWith("/categorias")) {
      await route.fulfill({ json: [] });
    } else if (url.pathname.endsWith("/limites")) {
      await route.fulfill({ json: { itens: [] } });
    } else if (url.pathname.endsWith("/variantes")) {
      await route.fulfill({ json: { clinica: "CLÍNICA SINTÉTICA", variantes: comFonte ? [1, 2].map((n) => ({
        id: 9100 + n, doseTotal: `${n * 10} mg`, forma: "ampola", volumeMl: String(n), concentracao: "10 mg / 1 mL",
        composicao: null, subtipoImplante: null, viasFonte: "IM",
        ofertas: [{ id: 9200 + n, fornecedor: `FORNECEDOR SINTÉTICO ${n}`, quantidadeEmbalagem: 10,
          custoUnitarioCentavos: 460, custoEmbalagemCentavos: 4600, documento: "FONTE SINTÉTICA",
          pagina: 1, linha: n, embalagemOriginal: "10 ampolas", fonteDataNomeArquivo: null }],
      })) : [] } });
    } else if (url.pathname.endsWith("/matriz-fornecedores/completa")) {
      await route.fulfill({ json: { fornecedores: [], linhas: [] } });
    } else await route.fulfill({ status: 501, json: { error: "Transporte não previsto no teste sintético" } });
  });
  // A página existe somente no interceptador do teste, não é adicionada ao aplicativo.
  await page.route("**/__teste_insumos__", (route) => route.fulfill({ contentType: "text/html", body: `
    <html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
    <body><h1>HOMOLOGAÇÃO SINTÉTICA — edição de insumos</h1><div id="teste"></div>
    <script type="module">
      import React from '/node_modules/.vite/deps/react.js?v=${versaoDependencias}';
      import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js?v=${versaoDependencias}';
      import {QueryClient,QueryClientProvider} from '/node_modules/.vite/deps/@tanstack_react-query.js?v=${versaoDependencias}';
      import '/src/index.css';
      import RefreshRuntime from '/@react-refresh';
      RefreshRuntime.injectIntoGlobalHook(window);
      window.$RefreshReg$ = () => {};
      window.$RefreshSig$ = () => (type) => type;
      window.__vite_plugin_react_preamble_installed__ = true;
      const modulo = await import('/src/pages/${paginaCompleta ? "substances/index" : matriz ? "matriz-fornecedores/MatrizInsumos" : "substances/InsumosPainel"}.tsx');
      const Componente = modulo.${paginaCompleta ? "default" : matriz ? "MatrizInsumos" : "InsumosPainel"};
      localStorage.setItem('substancias-painel-insumos-aberto','1');
      localStorage.setItem('substancias-painel-fornecedores-aberto','0');
      ReactDOM.createRoot(document.getElementById('teste')).render(React.createElement(QueryClientProvider,
        {client:new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})},
        React.createElement(Componente)));
    </script></body></html>` }));
  await page.goto("/__teste_insumos__");
  if (abrirEditor) await page.getByRole("button", { name: "Editar Insumo sintético 901", exact: true }).click();
  return gravacoes;
}

test("edita todos os campos comerciais e recalcula preços nos dois sentidos", async ({ page }) => {
  const gravacoes = await montar(page);
  await aba(page, "fornecedores");
  await expect(page.getByLabel("Custo da embalagem 1", { exact: true })).toHaveValue("123,45");
  await aba(page, "identificacao");
  await page.getByLabel("Categoria", { exact: true }).fill("Categoria editada");
  await page.getByLabel("Subcategoria", { exact: true }).fill("Subcategoria editada");
  await page.getByLabel("Nome do item").fill("Insumo sintético reformado");
  await aba(page, "apresentacao");
  await page.getByLabel("Dimensão / volume").fill("20 mL");
  await page.getByLabel("Cor", { exact: true }).fill("Azul");
  await aba(page, "informacoes");
  await page.getByLabel("Uso clínico", { exact: true }).fill("Uso sintético editado");
  await aba(page, "apresentacao");
  await page.getByLabel("Unidade de compra").fill("Pacote");
  for (let k = 1; k <= 4; k++) await page.getByLabel(`Marca ${k}`, { exact: true }).fill(`Fabricante sintético ${k}`);
  await aba(page, "fornecedores");
  await expect(page.getByLabel("Marca ofertada 1")).toHaveValue("Fabricante sintético 1");
  await page.getByLabel("Custo da embalagem 1", { exact: true }).fill("200,00");
  await expect(page.getByLabel("Custo unitário 1", { exact: true })).toHaveValue("2,00");
  await aba(page, "apresentacao");
  await page.getByLabel("Quantidade por embalagem").fill("50");
  await aba(page, "fornecedores");
  await expect(page.getByLabel("Custo unitário 1", { exact: true })).toHaveValue("4,00");
  await page.getByLabel("Custo unitário 1", { exact: true }).fill("5,00");
  await expect(page.getByLabel("Custo da embalagem 1", { exact: true })).toHaveValue("250,00");
  await page.screenshot({ path: "test-results/insumos-edicao-monitor.png", fullPage: true });
  await page.getByLabel("Fornecedor 1", { exact: true }).selectOption("702");
  await page.getByRole("button", { name: "Salvar insumo", exact: true }).click();
  await expect(page.getByTestId("form-insumo")).toHaveCount(0);
  expect(gravacoes[0]).toMatchObject({ categoria: "Categoria editada", subcategoria: "Subcategoria editada",
    nome: "Insumo sintético reformado", dimensao: "20 mL", cor: "Azul", usoClinico: "Uso sintético editado",
    unidade: "Pacote", quantidadeEmbalagem: 50, versao: 1,
    marcas: [1, 2, 3, 4].map((k) => `Fabricante sintético ${k}`),
    ofertas: [{ fornecedorId: 702, marca: "Fabricante sintético 1", custoUnitarioCentavos: 500, custoEmbalagemCentavos: 25000 }] });
  await page.getByRole("button", { name: "Editar Insumo sintético reformado", exact: true }).click();
  await aba(page, "fornecedores");
  await expect(page.getByLabel("Custo da embalagem 1", { exact: true })).toHaveValue("250,00");
});

test("cartão do insumo mostra preço da embalagem e preço unitário por fornecedor", async ({ page }) => {
  await montar(page, false, false, false);
  const cartao = page.getByTestId("linha-insumo-901");
  await expect(cartao).toContainText("Fornecedor sintético");
  await expect(cartao).toContainText("Embalagem:");
  await expect(cartao).toContainText("123,45");
  await expect(cartao).toContainText("1,23");
});

test("trocar o item reinicializa a edição; cancelar não envia nada", async ({ page }) => {
  const gravacoes = await montar(page);
  await page.getByLabel("Nome do item").fill("Rascunho descartado");
  await page.getByRole("button", { name: "Editar Insumo sintético 901", exact: true }).click();
  await expect(page.getByLabel("Nome do item")).toHaveValue("Rascunho descartado");
  await page.getByRole("button", { name: "Editar Insumo sintético 902", exact: true }).click();
  await expect(page.getByLabel("Nome do item")).toHaveValue("Insumo sintético 902");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(gravacoes).toHaveLength(0);
});

test("opções do insumo excluem fornecedor exclusivo de ampolas e não classificado", async ({ page }) => {
  await montar(page);
  await aba(page, "fornecedores");
  const fornecedor = page.getByLabel("Fornecedor 1", { exact: true });
  await expect(fornecedor.locator('option[value="701"]')).toHaveCount(1);
  await expect(fornecedor.locator('option[value="702"]')).toHaveCount(1);
  await expect(fornecedor.locator('option[value="703"]')).toHaveCount(0);
  await expect(fornecedor.locator('option[value="704"]')).toHaveCount(0);
});

test("cadastro separa grupos e preserva a classificação depois de salvar e reabrir", async ({ page }) => {
  await montar(page, false, true, false, true);
  let fornecedor = { id: 701, empresaId: 5, versao: 1, nome: "FORNECEDOR SINTÉTICO", ativo: true,
    forneceInsumos: true, forneceSubstancias: false };
  const gravacoes: Record<string, unknown>[] = [];
  await page.route("**/api/fornecedores", r => r.fulfill({ json: [fornecedor] }));
  await page.route("**/api/fornecedores/701", async r => {
    const corpo = r.request().postDataJSON();
    gravacoes.push(corpo);
    fornecedor = { ...fornecedor, ...corpo, versao: fornecedor.versao + 1 };
    await r.fulfill({ json: fornecedor });
  });
  await page.getByTestId("button-toggle-painel-fornecedores").click();
  const painel = page.getByTestId("painel-fornecedores");
  await expect(painel.getByTestId("card-fornecedor-701")).toHaveCount(0);
  await painel.getByRole("button", { name: "Fornecedores de insumos", exact: true }).click();
  await expect(painel.getByTestId("card-fornecedor-701")).toBeVisible();
  await painel.getByTestId("button-edit-fornecedor-701").click();
  await expect(painel.getByRole("checkbox", { name: "Fornece insumos", exact: true })).toBeChecked();
  await painel.getByRole("checkbox", { name: "Fornece insumos", exact: true }).uncheck();
  await painel.getByRole("checkbox", { name: "Fornece substâncias / ampolas", exact: true }).check();
  await painel.locator("form").getByRole("button", { name: /Salvar/ }).click();
  await expect(painel.locator("form")).toHaveCount(0);
  expect(gravacoes[0]).toMatchObject({ forneceInsumos: false, forneceSubstancias: true, versao: 1 });
  await expect(painel.getByRole("button", { name: "Fornecedores de substâncias / ampolas", exact: true })).toHaveAttribute("aria-pressed", "true");
  await painel.getByTestId("button-edit-fornecedor-701").click();
  await expect(painel.getByRole("checkbox", { name: "Fornece substâncias / ampolas", exact: true })).toBeChecked();
  await expect(painel.getByRole("checkbox", { name: "Fornece insumos", exact: true })).not.toBeChecked();
  await page.setViewportSize({ width: 548, height: 874 });
  await painel.getByRole("checkbox", { name: "Fornece insumos", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/fornecedor-classificacao-sintetica.png" });
});

test("oferta incompleta bloqueia a gravação sem excluir ofertas silenciosamente", async ({ page }) => {
  const gravacoes = await montar(page);
  await aba(page, "fornecedores");
  await page.getByLabel("Custo da embalagem 1", { exact: true }).fill("");
  await page.getByRole("button", { name: "Salvar insumo", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Complete fornecedor");
  expect(gravacoes).toHaveLength(0);
});

test("matriz usa a mesma edição no celular e atualiza o preço mostrado", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const gravacoes = await montar(page, true);
  await aba(page, "fornecedores");
  await page.getByLabel("Custo da embalagem 1", { exact: true }).fill("500,00");
  await page.screenshot({ path: "test-results/insumos-edicao-celular.png", fullPage: true });
  await page.getByRole("button", { name: "Salvar insumo", exact: true }).click();
  await expect(page.getByTestId("form-insumo")).toHaveCount(0);
  await expect(page.getByTestId("matriz-insumo-901")).toContainText(/5,00/);
  expect(gravacoes).toHaveLength(1);
});

test("erro de concorrência mantém o formulário e o rascunho", async ({ page }) => {
  const gravacoes = await montar(page);
  await page.route("**/api/insumos/901", (route) => route.fulfill({
    status: 409, json: { error: "Este insumo foi alterado por outra pessoa. Recarregue." },
  }));
  await page.getByLabel("Nome do item").fill("Rascunho sintético preservado");
  await page.getByRole("button", { name: "Salvar insumo", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("alterado por outra pessoa");
  await expect(page.getByLabel("Nome do item")).toHaveValue("Rascunho sintético preservado");
  expect(gravacoes).toHaveLength(0);
});

test("Editar permanece visível na lista de cartões sem rolagem horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 548, height: 619 });
  await montar(page, false, false, false);
  const lista = page.getByTestId("lista-insumos");
  const editar = page.getByRole("button", { name: "Editar Insumo sintético 901", exact: true });
  await expect(editar).toBeInViewport();
  expect(await lista.evaluate((l) => l.scrollWidth <= l.clientWidth)).toBe(true);
  await expect(editar).toBeInViewport();
  await page.screenshot({ path: "test-results/insumos-editar-visivel.png", fullPage: true });
  await editar.click();
  await expect(page.getByTestId("form-insumo")).toBeInViewport();
  await expect(page.getByLabel("Nome do item")).toHaveValue("Insumo sintético 901");
});

test("substância e insumo compartilham cartão, seções e controles sem alterar o corpo clínico", async ({ page }) => {
  const gravacoes = await montar(page, false, true, false, true);
  const insumo = page.getByTestId("linha-insumo-901");
  const substancia = page.getByTestId("registro-substancia-903");
  await expect(insumo).toHaveClass(/catalogo-registro/);
  await expect(substancia).toHaveClass(/catalogo-registro/);
  await insumo.getByRole("button", { name: "Editar Insumo sintético 901", exact: true }).click();
  const editorInsumo = page.getByTestId("form-insumo");
  await expect(editorInsumo.locator("[data-catalogo-secao]")).toHaveCount(5);
  const alturaInsumo = await editorInsumo.getByLabel("Nome do item").evaluate((i) => getComputedStyle(i).minHeight);
  const estiloInsumo = await editorInsumo.locator(".catalogo-secao-cabecalho").first().evaluate((e) => ({
    fundo: getComputedStyle(e).backgroundImage, padding: getComputedStyle(e).padding, raio: getComputedStyle(e.parentElement!).borderRadius,
  }));
  await editorInsumo.getByRole("button", { name: "Cancelar", exact: true }).click();
  await substancia.getByRole("button", { name: "Editar", exact: true }).click();
  const editor = page.getByTestId("form-substancia");
  await expect(editor.locator("[data-catalogo-secao]")).toHaveCount(9);
  const nome = editor.locator("[data-catalogo-secao]").first().locator("input").first();
  await expect(nome).toHaveValue("SUBSTÂNCIA SINTÉTICA");
  expect(await nome.evaluate((i) => getComputedStyle(i).minHeight)).toBe(alturaInsumo);
  const estilos = await editor.locator(".catalogo-secao-cabecalho").evaluateAll((headers) => headers.map((e) => ({
    fundo: getComputedStyle(e).backgroundImage, padding: getComputedStyle(e).padding, raio: getComputedStyle(e.parentElement!).borderRadius,
  })));
  for (const estilo of estilos) expect(estilo).toEqual(estiloInsumo);
  await nome.fill("SUBSTÂNCIA SINTÉTICA EDITADA");
  await editor.screenshot({ path: "test-results/substancia-editor-padronizado.png" });
  await editor.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(gravacoes).toHaveLength(2);
  expect(gravacoes[0]).toMatchObject({ name: "SUBSTÂNCIA SINTÉTICA EDITADA", defaultDose: "DOSE SINTÉTICA",
    durationMinutes: 2.5, pricePerUnit: 12, stockQuantity: 50, procedureType: "im" });
  expect(gravacoes[1]).toEqual({ isBlend: false, components: [] });
});

test("ambos os editores cabem no celular e no painel estreito; cancelar preserva os dados", async ({ page }) => {
  const gravacoes = await montar(page, false, true, false, true);
  for (const largura of [548, 390]) {
    await page.setViewportSize({ width: largura, height: 874 });
    await page.getByTestId("linha-insumo-901").getByRole("button", { name: "Editar Insumo sintético 901", exact: true }).click();
    let editor = page.getByTestId("form-insumo");
    expect(await editor.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    const altura = (await editor.boundingBox())!.height;
    await editor.getByTestId("catalogo-aba-apresentacao").click();
    expect((await editor.boundingBox())!.height).toBeCloseTo(altura, 0);
    await editor.screenshot({ path: `test-results/insumo-abas-${largura}.png` });
    await editor.getByRole("button", { name: "Cancelar", exact: true }).click();
    await page.getByTestId("registro-substancia-903").getByRole("button", { name: "Editar", exact: true }).click();
    editor = page.getByTestId("form-substancia");
    expect(await editor.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    const controles = await editor.locator('input:not([type="checkbox"]), textarea, button[role="combobox"]').evaluateAll((itens) => itens.map((i) => i.getBoundingClientRect().right));
    expect(controles.every((direita) => direita <= largura)).toBe(true);
    await editor.locator("[data-catalogo-secao]").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/substancia-editor-${largura}.png` });
    await editor.getByRole("button", { name: "Cancelar", exact: true }).click();
  }
  expect(gravacoes).toHaveLength(0);
});

test("apresentação é livre, sem lista suspensa ou cópia da fonte, e preserva a dose clínica", async ({ page }) => {
  const gravacoes = await montar(page, false, true, false, true, true);
  await page.getByTestId("registro-substancia-903").getByRole("button", { name: "Editar", exact: true }).click();
  const editor = page.getByTestId("form-substancia");
  await aba(page, "apresentacao");
  await expect(editor.locator('select:visible, [role="combobox"]:visible')).toHaveCount(0);
  await expect(editor.getByLabel("Dose da apresentação", { exact: true })).toHaveValue("");
  await editor.getByLabel("Dose da apresentação", { exact: true }).fill("10 mg");
  await editor.getByLabel("Volume registrado", { exact: true }).fill("1 mL");
  const unidade = editor.locator("[data-catalogo-secao]:visible").getByText("Unidade da apresentação", { exact: true }).locator("..").locator("input");
  await unidade.fill("bujão de teste");
  expect(gravacoes).toHaveLength(0);
  await editor.screenshot({ path: "test-results/substancia-apresentacao-fonte.png" });
  await aba(page, "fornecedores");
  await expect(editor.locator("select:visible")).toHaveCount(0);
  await expect(editor.getByTestId("ofertas-fonte")).toHaveCount(2);
  await expect(editor.getByTestId("ofertas-fonte").first()).toContainText("FORNECEDOR SINTÉTICO 1");
  await expect(editor.getByTestId("ofertas-fonte").last()).toContainText("FORNECEDOR SINTÉTICO 2");
  await expect(editor.locator('[data-testid^="valores-fornecedor"]')).toHaveCount(0);
  await editor.screenshot({ path: "test-results/substancia-ofertas-tabela.png" });
  await editor.getByRole("button", { name: "Salvar alterações", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(gravacoes[0]).toMatchObject({ defaultDose: "DOSE SINTÉTICA", concentrationMg: "10 mg",
    volumeAmpola: "1 mL", ampouleVolumeMl: null, presentationUnit: "bujão de teste", presentationQuantity: null });
});

test("abas preservam rascunho e uma recusa de acesso à fonte nunca vira ausência de dados", async ({ page }) => {
  const gravacoes = await montar(page, false, true, false, true, true);
  await page.route("**/api/substances/903/variantes", (r) => r.fulfill({ status: 403, json: { error: "Negado" } }));
  await page.getByTestId("registro-substancia-903").getByRole("button", { name: "Editar", exact: true }).click();
  const editor = page.getByTestId("form-substancia");
  const nome = editor.locator("[data-catalogo-secao]").first().locator("input").first();
  await nome.fill("RASCUNHO SINTÉTICO PRESERVADO");
  await page.getByTestId("registro-substancia-903").getByRole("button", { name: "Editar", exact: true }).click();
  await expect(nome).toHaveValue("RASCUNHO SINTÉTICO PRESERVADO");
  const antes = (await editor.boundingBox())!.height;
  for (const grupo of ["apresentacao", "informacoes", "fornecedores", "identificacao"]) {
    await aba(page, grupo);
    expect((await editor.boundingBox())!.height).toBeCloseTo(antes, 0);
  }
  await expect(nome).toHaveValue("RASCUNHO SINTÉTICO PRESERVADO");
  await aba(page, "fornecedores");
  await expect(editor.getByRole("alert")).toContainText("Seu acesso não permite");
  await expect(editor.getByRole("button", { name: "Usar dados da fonte no cadastro" })).toHaveCount(0);
  await editor.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(gravacoes).toHaveLength(0);
});

test("listas usam as mesmas barras, filtros e ações; o filtro da substância usa dados do cadastro", async ({ page }) => {
  await montar(page, false, true, false, true);
  const insumos = page.getByTestId("painel-insumos");
  const substancias = page.getByTestId("painel-substancias");
  for (const painel of [insumos, substancias]) {
    await expect(painel.locator(".barra-grupo")).toHaveCount(1);
    await expect(painel.locator(".catalogo-filtros")).toHaveCount(1);
    await expect(painel.locator(".catalogo-registro").first().locator(".catalogo-acoes")).toHaveCount(1);
  }
  await substancias.getByRole("button", { name: "Vitamina", exact: true }).click();
  await expect(substancias.getByTestId("registro-substancia-903")).toBeVisible();
  await expect(substancias.getByRole("button", { name: "Vitamina", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 804, height: 900 });
  await page.screenshot({ path: "test-results/catalogos-listas-compartilhadas.png", fullPage: true });
});

test("novos cadastros usam a mesma estrutura e cancelar não cria registros", async ({ page }) => {
  const gravacoes = await montar(page, false, true, false, true);
  await page.getByRole("button", { name: "Novo insumo", exact: true }).click();
  const insumo = page.getByTestId("form-insumo");
  await expect(insumo).toHaveClass("catalogo-editor");
  await insumo.getByRole("button", { name: "Cancelar", exact: true }).click();
  await page.getByTestId("button-nova-substancia").click();
  const substancia = page.getByTestId("form-nova-substancia");
  await expect(substancia).toHaveClass("catalogo-editor");
  await expect(substancia.locator(".catalogo-editor-cabecalho")).toHaveCount(1);
  await expect(substancia.locator("[data-catalogo-secao]")).toHaveCount(1);
  await substancia.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(substancia).toHaveCount(0);
  expect(gravacoes).toHaveLength(0);
});

test("título completo e três painéis; recolher substâncias preserva a busca", async ({ page }) => {
  await montar(page, false, true, false);
  await expect(page.getByRole("heading", { name: "Substâncias, Insumos e Fornecedores — Cadastro" })).toBeVisible();
  await expect(page.getByTestId("painel-fornecedores")).toBeVisible();
  await expect(page.getByTestId("painel-insumos")).toBeVisible();
  const substancias = page.getByTestId("painel-substancias");
  const busca = substancias.getByPlaceholder("Buscar por nome, categoria ou composição...");
  await busca.fill("Busca sintética preservada");
  const toggle = page.getByTestId("button-toggle-painel-substancias");
  await toggle.click();
  await expect(busca).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.getByTestId("button-toggle-painel-insumos").click();
  await page.screenshot({ path: "test-results/catalogo-tres-paineis-monitor.png", fullPage: true });
  await toggle.click();
  await expect(busca).toHaveValue("Busca sintética preservada");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toggle).toBeInViewport();
  await page.screenshot({ path: "test-results/catalogo-tres-paineis-celular.png", fullPage: true });
});
