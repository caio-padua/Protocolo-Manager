import { expect, test, type Page } from "@playwright/test";

// Componentes reais; transporte inteiramente sintético, sem sessão, banco ou fornecedor real.
async function montar(page: Page, matriz = false, paginaCompleta = false, abrirEditor = true) {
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
  const gravacoes: Record<string, unknown>[] = [];
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "PUT") {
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
      await route.fulfill({ json: [{ id: 701, nome: "Fornecedor sintético", ativo: true }, { id: 702, nome: "Outro fornecedor sintético", ativo: true }] });
    } else if (url.pathname.endsWith("/substances")) {
      await route.fulfill({ json: [] });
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
  await expect(page.getByLabel("Custo da embalagem 1", { exact: true })).toHaveValue("123,45");
  await page.getByLabel("Categoria", { exact: true }).fill("Categoria editada");
  await page.getByLabel("Subcategoria", { exact: true }).fill("Subcategoria editada");
  await page.getByLabel("Nome do item").fill("Insumo sintético reformado");
  await page.getByLabel("Dimensão / volume").fill("20 mL");
  await page.getByLabel("Cor", { exact: true }).fill("Azul");
  await page.getByLabel("Uso clínico", { exact: true }).fill("Uso sintético editado");
  await page.getByLabel("Unidade de compra").fill("Pacote");
  for (let k = 1; k <= 4; k++) await page.getByLabel(`Marca ${k}`, { exact: true }).fill(`Fabricante sintético ${k}`);
  await expect(page.getByLabel("Marca ofertada 1")).toHaveValue("Fabricante sintético 1");
  await page.getByLabel("Custo da embalagem 1", { exact: true }).fill("200,00");
  await expect(page.getByLabel("Custo unitário 1", { exact: true })).toHaveValue("2,00");
  await page.getByLabel("Quantidade por embalagem").fill("50");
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
  await expect(page.getByLabel("Custo da embalagem 1", { exact: true })).toHaveValue("250,00");
});

test("trocar o item reinicializa a edição; cancelar não envia nada", async ({ page }) => {
  const gravacoes = await montar(page);
  await page.getByLabel("Nome do item").fill("Rascunho descartado");
  await page.getByRole("button", { name: "Editar Insumo sintético 902", exact: true }).click();
  await expect(page.getByLabel("Nome do item")).toHaveValue("Insumo sintético 902");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(gravacoes).toHaveLength(0);
});

test("oferta incompleta bloqueia a gravação sem excluir ofertas silenciosamente", async ({ page }) => {
  const gravacoes = await montar(page);
  await page.getByLabel("Custo da embalagem 1", { exact: true }).fill("");
  await page.getByRole("button", { name: "Salvar insumo", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Complete fornecedor");
  expect(gravacoes).toHaveLength(0);
});

test("matriz usa a mesma edição no celular e atualiza o preço mostrado", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const gravacoes = await montar(page, true);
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

test("Editar permanece visível na largura do painel e após rolar a tabela", async ({ page }) => {
  await page.setViewportSize({ width: 548, height: 619 });
  await montar(page, false, false, false);
  const tabela = page.getByTestId("tabela-insumos");
  const editar = page.getByRole("button", { name: "Editar Insumo sintético 901", exact: true });
  await expect(editar).toBeInViewport();
  await tabela.evaluate((t) => { t.parentElement!.scrollLeft = 500; });
  await expect(editar).toBeInViewport();
  await page.screenshot({ path: "test-results/insumos-editar-visivel.png", fullPage: true });
  await editar.click();
  await expect(page.getByTestId("form-insumo")).toBeInViewport();
  await expect(page.getByLabel("Nome do item")).toHaveValue("Insumo sintético 901");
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
  await expect(toggle).toHaveText("Maximizar");
  await page.getByTestId("button-toggle-painel-insumos").click();
  await page.screenshot({ path: "test-results/catalogo-tres-paineis-monitor.png", fullPage: true });
  await toggle.click();
  await expect(busca).toHaveValue("Busca sintética preservada");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toggle).toBeInViewport();
  await page.screenshot({ path: "test-results/catalogo-tres-paineis-celular.png", fullPage: true });
});
