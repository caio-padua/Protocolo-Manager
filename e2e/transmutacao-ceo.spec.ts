import { test, expect } from "@playwright/test";
import fs from "node:fs";

// Exige TRANSMUTACAO_TOKEN (token de colaborador do CEO, gerado em dev). Nenhuma mensagem real é enviada.
const token = process.env.TRANSMUTACAO_TOKEN ?? (fs.existsSync("/tmp/ceo.tok") ? fs.readFileSync("/tmp/ceo.tok", "utf8").trim() : "");
const base = `https://${process.env.REPLIT_DEV_DOMAIN}`;

test.skip(!token, "sem token do CEO");
test.use({ viewport: { width: 1366, height: 900 } });

test("transmutação: cadeados, riscado, limpeza e volta à visão CEO", async ({ page }) => {
  await page.addInitScript((t) => { localStorage.setItem("padcom_collab_token", t); }, token);
  await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  const seletor = page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ });
  await expect(seletor).toBeVisible({ timeout: 60000 });
  await expect(page.getByTestId("item-travado")).toHaveCount(0);

  const respostaClinicas = page.waitForResponse((response) =>
    response.url().includes("/api/ceo/visoes/clinicas") && response.request().method() === "GET",
  );
  await seletor.click();
  await expect(page.getByRole("heading", { name: "Visões da Plataforma" })).toBeVisible();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden({ timeout: 30000 });
  const dadosClinicas = await (await respostaClinicas).json();
  expect(Array.isArray(dadosClinicas.clinicas)).toBe(true);
  expect(JSON.stringify(dadosClinicas)).not.toMatch(/cpf|telefone|email|profissional/i);

  const primeiraAtiva = dadosClinicas.clinicas.find((clinica: { ativa: boolean }) => clinica.ativa);
  if (primeiraAtiva) {
    const primeiraCategoria = primeiraAtiva.categorias[0];
    if (primeiraCategoria) {
      await page.getByRole("button", { name: primeiraCategoria.nome, exact: true }).click();
      await expect(page.getByTestId(`clinica-foco-${primeiraAtiva.id}`)).toBeVisible();
      const primeiraEspecialidade = primeiraCategoria.especialidades[0];
      if (primeiraEspecialidade) {
        await page.getByRole("button", { name: new RegExp(primeiraEspecialidade.nome) }).click();
        await expect(page.getByTestId(`clinica-foco-${primeiraAtiva.id}`)).toBeVisible();
      }
    }
    const busca = page.getByTestId("visoes-busca");
    const primeiroNome = primeiraAtiva.nome.split(/\s+/).at(-1);
    if (primeiroNome) {
      await busca.fill(primeiroNome.normalize("NFD").replace(/\p{M}/gu, ""));
      await expect(page.getByTestId(`clinica-foco-${primeiraAtiva.id}`)).toBeVisible();
      await busca.fill("");
    }
    await page.getByTestId(`clinica-foco-${primeiraAtiva.id}`).click();
    await expect(page.getByTestId(`clinica-foco-${primeiraAtiva.id}`)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("aviso-referencia-clinica")).toContainText("não troca a clínica operacional");
    await page.getByTestId("clinica-foco-todas").click();
    await expect(page.getByTestId("clinica-foco-todas")).toHaveAttribute("aria-pressed", "true");
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Visões da Plataforma" })).toBeHidden();
  await page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ }).click();
  await expect(page.getByRole("heading", { name: "Visões da Plataforma" })).toBeVisible();
  await page.getByTestId("perfil-visual-financeiro").click();
  await expect(page.getByTestId("aviso-simulacao")).toBeVisible();
  const travados = page.getByTestId("item-travado");
  await expect(travados.first()).toBeVisible({ timeout: 20000 });
  expect(await travados.count()).toBeGreaterThan(5);
  const riscado = await travados.first().locator("span").first().evaluate((el) => getComputedStyle(el).textDecorationLine);
  expect(riscado).toContain("line-through");
  // item bloqueado não navega
  const url = page.url();
  await travados.first().click({ force: true });
  expect(page.url()).toBe(url);
  await expect(page.getByRole("link", { name: "Pagamentos" })).toBeVisible();

  // tela bloqueada acessada direto: aviso, sem o conteúdo da tela
  await page.goto(`${base}/cockpit`, { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("aviso-acesso-restrito")).toBeVisible({ timeout: 30000 });

  // troca de perfil: aviso some, sem mensagem residual
  await page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ }).click();
  await page.getByTestId("perfil-visual-recepcao").click();
  await expect(page.getByTestId("aviso-acesso-restrito")).toBeVisible();
  await page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ }).click();
  await page.getByTestId("perfil-visual-ceo").click();
  await expect(page.getByTestId("aviso-acesso-restrito")).toHaveCount(0);
  await expect(page.getByTestId("item-travado")).toHaveCount(0);
  await expect(page.getByTestId("aviso-simulacao")).toHaveCount(0);
  await page.screenshot({ path: "generated-artifacts/transmutacao-ceo.png" });

  // Abaixo de 768 pixels, o painel empilha os controles e preserva alvos de toque.
  await page.setViewportSize({ width: 402, height: 874 });
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await expect(page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ })).toBeVisible();
  await page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ }).click();
  await expect(page.getByRole("heading", { name: "Categorias" })).toBeVisible();
  const alvoCelular = await page.getByTestId("clinica-foco-todas").boundingBox();
  expect(alvoCelular?.height).toBeGreaterThanOrEqual(40);
  await page.screenshot({ path: "generated-artifacts/visoes-plataforma-mobile.png" });
});

test("visões da plataforma: erro de carregamento permite nova tentativa", async ({ page }) => {
  test.skip(!token, "sem token do CEO");
  await page.addInitScript((t) => { localStorage.setItem("padcom_collab_token", t); }, token);
  let chamadas = 0;
  await page.route("**/api/ceo/visoes/clinicas", async (route) => {
    chamadas += 1;
    if (chamadas === 1) {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "falha sintética" }) });
      return;
    }
    await route.continue();
  });
  await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await page.getByTestId("seletor-transmutacao").getByRole("button", { name: /Visões da Plataforma/ }).click();
  await expect(page.getByRole("alert")).toContainText("503");
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(page.getByTestId("clinicas-carregando")).toBeHidden({ timeout: 30000 });
  await expect(page.getByRole("heading", { name: "Clínicas de referência" })).toBeVisible();
  expect(chamadas).toBe(2);
});
