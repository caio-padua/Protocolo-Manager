import { expect, test, type Page } from "@playwright/test";

/**
 * Etapa 0 do PAXODONTO: protótipo de interface (três painéis x três linguetas) com FIXTURE SINTÉTICA.
 * Sessão e API sintéticas; nenhum prontuário, nenhum arquivo de cliente, nenhuma gravação.
 */
async function preparar(page: Page, tema: "light" | "dark") {
  await page.addInitScript((t) => {
    localStorage.setItem("padcom_collab_token", "sessao-sintetica");
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id: 101, name: "Profissional Sintético", role: "admin" }));
    localStorage.setItem("paxter.cockpit.theme", t);
  }, tema);
  const cliente = {
    id: 42, name: "Cliente Sintético Odonto", cpf: "52998224725", email: "x@example.invalid", phone: "11900000000",
    status: "active", birthDate: null, address: null, photoUrl: null, empresaId: 5, locationId: null,
    clinicaOrigemEmpresaId: 5, preferredAgendaResourceIds: [], visitPreferencesRevision: 1,
    classificacao: "D", plano: "ouro", createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
  };
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
    if (pathname === "/api/collaborator/me") {
      return json({ professional: {
        id: 101, name: "Profissional Sintético", role: "admin", category: "admin", isPrimaryDoctor: false,
        isPlatformOwner: false, cpf: null, photoUrl: null, googleLinked: false,
        categoriaEmpresa: { slug: "odontologia", nome: "odontologia" },
      } });
    }
    if (pathname === "/api/ceo/visoes/clinicas") return json({ clinicas: [] });
    if (pathname === "/api/clients/42") return json(cliente);
    if (pathname === "/api/clients") return json([cliente]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}

async function abrirProtótipo(page: Page) {
  await page.goto("/cockpit/42/cadastro", { waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("odonto-regua")).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("odonto-grupo-odontograma").click();
  await expect(page.getByTestId("odonto-modal")).toBeVisible();
  await page.getByTestId("odonto-sub-paineis").click();
  await page.getByTestId("proto-recolhivel-alternar").click();
  await expect(page.getByTestId("proto-raiz")).toBeVisible();
  await expect(page.getByTestId("proto-hash-superior")).toContainText(/[0-9a-f]{64}/);
}

const painel = (page: Page, i: number) => page.getByTestId(`proto-painel-${i}`);
const dente = (page: Page, i: number, fdi: number) => page.getByTestId(`proto-dente-${i}-${fdi}`);
const modal = (page: Page) => page.getByTestId("odonto-modal");
test.describe.configure({ timeout: 120_000 });

for (const [nome, viewport] of [["computador", { width: 1366, height: 900 }], ["celular", { width: 402, height: 874 }]] as const) {
  test.describe(`protótipo da arcada sintética no ${nome}`, () => {
    test.use({ viewport });

    test("32 dentes FDI, clique adiciona, multi-seleção e painéis independentes", async ({ page }) => {
      await preparar(page, "light");
      await abrirProtótipo(page);
      await expect(page.getByTestId("proto-faixa")).toContainText("Fixture sintético");
      await expect(page.locator('[data-testid^="proto-dente-0-"]')).toHaveCount(32);
      await expect(painel(page, 0)).toHaveAttribute("data-objetos", "");

      await dente(page, 0, 11).click();
      await dente(page, 0, 21).click();
      await expect(painel(page, 0)).toHaveAttribute("data-objetos", "11,21");
      await expect(painel(page, 0)).toHaveAttribute("data-selecionados", "21");
      await dente(page, 0, 11).click({ modifiers: ["Shift"] });
      await expect(painel(page, 0)).toHaveAttribute("data-selecionados", "11,21");
      await dente(page, 0, 36).click({ modifiers: ["Control"] });
      await expect(painel(page, 0)).toHaveAttribute("data-selecionados", "11,21,36");
      // os outros painéis não mudam
      await expect(painel(page, 1)).toHaveAttribute("data-objetos", "");
      await expect(painel(page, 2)).toHaveAttribute("data-objetos", "");
      await page.screenshot({ path: `generated-artifacts/odonto-etapa0/painel-selecao-${nome}.png` });
    });

    test("transferir por botão e por arrastar entrega só a referência; câmera é por painel", async ({ page }) => {
      await preparar(page, "light");
      await abrirProtótipo(page);
      for (const f of [11, 12, 13]) await dente(page, 0, f).click({ modifiers: ["Shift"] });
      await page.getByTestId("proto-mover-0-1").click();
      await expect(painel(page, 0)).toHaveAttribute("data-objetos", "");
      await expect(painel(page, 1)).toHaveAttribute("data-objetos", "11,12,13");

      await page.getByTestId("proto-chip-1-12").click(); // seleciona só o 12
      await expect(painel(page, 1)).toHaveAttribute("data-selecionados", "12");
      if (nome === "computador") {
        // arrastar de verdade (HTML5): Alt = copiar a referência
        await page.keyboard.down("Alt");
        await page.getByTestId("proto-chip-1-12").dragTo(painel(page, 2));
        await page.keyboard.up("Alt");
      } else {
        // no celular o arrastar nativo do navegador não funciona por toque: os botões Copiar/Mover fazem o mesmo
        await page.getByTestId("proto-copiar-1-2").click();
      }
      await expect(painel(page, 2)).toHaveAttribute("data-objetos", "12");
      await expect(painel(page, 1)).toHaveAttribute("data-objetos", "11,12,13");
      await page.getByTestId("proto-chip-1-13").click();
      if (nome === "computador") await page.getByTestId("proto-chip-1-13").dragTo(painel(page, 2));
      else await page.getByTestId("proto-mover-1-2").click();
      await expect(painel(page, 2)).toHaveAttribute("data-objetos", "12,13");
      await expect(painel(page, 1)).toHaveAttribute("data-objetos", "11,12");

      // câmera independente: vista oclusal só no painel 2
      await page.getByTestId("proto-aba-1-opcoes").click();
      await page.getByTestId("proto-vista-1-oclusal").click();
      await expect(painel(page, 1)).toHaveAttribute("data-vista", "oclusal");
      await expect(painel(page, 1)).toHaveAttribute("data-pitch", "89.0");
      await expect(painel(page, 0)).toHaveAttribute("data-vista", "frontal");
      await expect(painel(page, 2)).toHaveAttribute("data-vista", "frontal");
      // camadas e translucidez locais
      await page.getByTestId("proto-camada-1-gengiva").click();
      await expect(painel(page, 1)).toHaveAttribute("data-camada-gengiva", "false");
      await expect(painel(page, 0)).toHaveAttribute("data-camada-gengiva", "true");
      await page.getByTestId("proto-gengiva-1").fill("80");
      await expect(painel(page, 1)).toHaveAttribute("data-gengiva", "0.80");
      await expect(painel(page, 2)).toHaveAttribute("data-gengiva", "0.35");
      // sincronizar entre 1 e 3 (painel 2 fica de fora)
      await page.getByTestId("proto-sincronizar-1").click();
      await page.getByTestId("proto-aba-2-opcoes").click();
      await page.getByTestId("proto-sincronizar-2").click();
      await page.getByTestId("proto-vista-2-lateral").click();
      await expect(painel(page, 1)).toHaveAttribute("data-vista", "lateral");
      await expect(painel(page, 0)).toHaveAttribute("data-vista", "frontal");
      // Projeto: reservado e indisponível
      await page.getByTestId("proto-aba-0-projeto").click();
      await expect(page.getByTestId("proto-projeto-0")).toContainText("Indisponível");
      await page.screenshot({ path: `generated-artifacts/odonto-etapa0/painel-camera-${nome}.png` });
    });

    test("arrastar no visor gira só aquele painel e a geometria fonte não muda (hash)", async ({ page }) => {
      await preparar(page, "light");
      await abrirProtótipo(page);
      await dente(page, 0, 11).click();
      await page.getByTestId("proto-conferir").click();
      await expect(page.getByTestId("proto-conferencia")).toContainText("IGUAL");
      const visor = page.getByTestId("proto-canvas-0");
      await visor.scrollIntoViewIfNeeded();
      const caixa = (await visor.boundingBox())!;
      await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
      await page.mouse.down();
      await page.mouse.move(caixa.x + caixa.width / 2 + 40, caixa.y + caixa.height / 2 + 20, { steps: 5 });
      await page.mouse.up();
      await expect(painel(page, 0)).not.toHaveAttribute("data-yaw", "0.0");
      await expect(painel(page, 1)).toHaveAttribute("data-yaw", "0.0");
      await visor.hover();
      await page.mouse.wheel(0, -300);
      await expect(painel(page, 0)).not.toHaveAttribute("data-zoom", "1.00");
      await expect(painel(page, 1)).toHaveAttribute("data-zoom", "1.00");
      await page.getByTestId("proto-mover-0-1").click({ trial: true }).catch(() => undefined);
      await page.getByTestId("proto-conferir").click();
      await expect(page.getByTestId("proto-conferencia")).toContainText("IGUAL");
      await page.getByTestId("proto-provar").click();
      await expect(page.getByTestId("proto-prova")).toContainText("GLB: 32 de 32", { timeout: 30_000 });
      await expect(page.getByTestId("proto-prova")).not.toContainText("DIFERENTE");
      await expect(page.getByTestId("proto-prova")).not.toContainText("PERDIDOS");
    });

    test("clicar na malha 3D seleciona o dente e a mudança de tema preserva o estado", async ({ page }) => {
      await preparar(page, "light");
      await abrirProtótipo(page);
      for (const f of [11, 21]) await dente(page, 0, f).click({ modifiers: ["Shift"] });
      await expect(painel(page, 0)).toHaveAttribute("data-selecionados", "11,21");
      // selecionar um só e depois clicar no centro do visor (a malha do 11 ou do 21 fica perto do meio)
      await dente(page, 0, 11).click();
      await expect(painel(page, 0)).toHaveAttribute("data-selecionados", "11");
      const visor = page.getByTestId("proto-canvas-0");
      await visor.scrollIntoViewIfNeeded();
      const c = (await visor.boundingBox())!;
      // varre o visor até acertar a malha do dente 21 (clique simples troca a seleção para o dente acertado)
      let acertou = false;
      for (let iy = 0; iy < 9 && !acertou; iy++) {
        for (let ix = 0; ix < 21 && !acertou; ix++) {
          await page.mouse.click(c.x + c.width * (0.3 + 0.02 * ix), c.y + c.height * (0.25 + 0.06 * iy));
          acertou = (await painel(page, 0).getAttribute("data-selecionados")) === "21";
        }
      }
      expect(acertou, "nenhum clique na malha 3D selecionou o dente 21").toBe(true);

      await expect(modal(page)).not.toHaveClass(/(^|\s)dark(\s|$)/);
      const fundoClaro = await visor.evaluate((e) => getComputedStyle(e).backgroundColor);
      await page.screenshot({ path: `generated-artifacts/odonto-etapa0/tema-claro-${nome}.png` });
      await page.getByLabel("Mudar para tema escuro").evaluate((el) => (el as HTMLElement).click());
      await expect(modal(page)).toHaveClass(/(^|\s)dark(\s|$)/);
      const fundoEscuro = await visor.evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(fundoEscuro).not.toBe(fundoClaro);
      await expect(painel(page, 0)).toHaveAttribute("data-objetos", "11,21");
      await page.screenshot({ path: `generated-artifacts/odonto-etapa0/tema-escuro-${nome}.png` });
    });
  });
}
