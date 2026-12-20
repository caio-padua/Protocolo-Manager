import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * PAX DentalWorks, jornada do caso do paciente fictício "Anderson M." (etapa 4, passo 1).
 *
 * Real: servidor e banco de DESENVOLVIMENTO, verificação do token, contexto da empresa e rotas /api/protetico.
 * Não é um login normal: a sessão é um token do dono da plataforma criado só para este teste (assinado localmente com o SESSION_SECRET,
 * validade de 1 hora) e a empresa é escolhida pelo seletor "Visões da Plataforma" (prévia do CEO, somente leitura).
 * Sintético: o cartão do cliente 42 e tudo ligado a cliente é respondido pelo teste; nenhum paciente real é lido.
 * Gravação: toda chamada que não seja GET feita PELA TELA é abortada e conferida (zero escritas). Uma tentativa de gravação direta ao servidor
 * (sem passar pela tela) precisa ser recusada com 403, e a contagem de ordens no banco não pode mudar.
 * Números: nenhum valor fixo de calendário. A tela é comparada com a resposta viva da API, e a própria API é conferida por contas independentes.
 *   PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/dentalworks-jornada-anderson.spec.ts
 */
const SAIDA = "generated-artifacts/regressao-dentalworks/jornada-anderson";
const psql = (consulta: string) => execFileSync("psql", [process.env.DATABASE_URL!, "-At", "-c", consulta], { encoding: "utf8" }).trim();
const DONO_ID = Number(psql("SELECT id FROM professionals WHERE is_platform_owner AND active ORDER BY id LIMIT 1"));
const CREDENCIAL = Number(psql(`SELECT coalesce(credential_version,0) FROM professionals WHERE id=${DONO_ID}`));
const CLIENTE_ID = 42;
const LAB = 143, AURORA = 144;
const token = () => {
  const exp = Date.now() + 3600_000, payload = `collab:${DONO_ID}:executor:${CREDENCIAL}:${exp}`;
  return Buffer.from(`${payload}:${createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex")}`).toString("base64url");
};
const REAIS = [/^\/api\/protetico\//, /^\/api\/collaborator\/me$/, /^\/api\/ceo\/visoes\/clinicas$/, /^\/api\/odonto\/atlas\//];
const CLIENTE_SINTETICO = {
  id: CLIENTE_ID, name: "Cliente Sintético Homologação", cpf: null, email: null, phone: null, status: "active", birthDate: null, address: null, photoUrl: null,
  empresaId: LAB, locationId: null, clinicaOrigemEmpresaId: LAB, preferredAgendaResourceIds: [], visitPreferencesRevision: 1, classificacao: "D", plano: "ouro",
  createdAt: "2026-01-01T12:00:00Z", updatedAt: "2026-01-01T12:00:00Z",
};
const limpo = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
const brl = (centavos: number) => limpo(new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100));

/** Leitura (GET) com até 3 tentativas SÓ para queda de conexão ("socket hang up") no proxy de desenvolvimento; resposta com erro HTTP nunca é repetida. */
async function ler(request: APIRequestContext, caminho: string) {
  let ultimo: unknown;
  for (let i = 0; i < 3; i++) {
    try { return await request.get(caminho, { headers: { Authorization: `Bearer ${token()}` } }); }
    catch (e) { ultimo = e; await new Promise((r) => setTimeout(r, 1500)); }
  }
  throw ultimo;
}

interface Caso { id: number; clinicaOrigemNome: string | null; clienteRef: string; dente: string; servico: string; etapaOrdem: number; prazo: string | null; valorCentavos: number | null; quantidade: number; atrasado: boolean; comAlerta: boolean; espessuraCritica: boolean; atualizadoEm: string | null }
interface Panorama {
  empresaId: number; empresaNome: string; hoje: string; casos: Caso[]; etapas: { ordem: number; rotulo: string }[];
  clinicas: { nome: string; ordens: number; emProducao: number; prontas: number; valorCentavos: number }[];
  indicadores: { ordensEmProducao: number; entregasHoje: number; ordensComAlerta: number; itensParaRepor: number; valorEmProducaoCentavos: number };
  financeiro: { valorTotalCentavos: number; valorEmProducaoCentavos: number; valorProntoParaEnviarCentavos: number; porEtapa: { ordem: number; ordens: number; valorCentavos: number }[] };
  estoque: { abaixoDoMinimo: boolean }[];
}

async function entrar(page: Page, gravacoes: string[]) {
  const t = token();
  await page.addInitScript(([tk, id]) => {
    localStorage.setItem("padcom_collab_token", tk as string);
    localStorage.setItem("padcom_collab_prof", JSON.stringify({ id, name: "Sessão de teste do dono", role: "executor" }));
    localStorage.setItem("paxter.cockpit.theme", "light");
  }, [t, DONO_ID] as const);
  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() !== "GET") { gravacoes.push(`${req.method()} ${pathname}`); return route.abort("blockedbyclient"); }
    if (REAIS.some((r) => r.test(pathname))) return route.fallback();
    const json = (b: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
    if (pathname === `/api/clients/${CLIENTE_ID}`) return json(CLIENTE_SINTETICO);
    if (pathname === "/api/clients") return json([CLIENTE_SINTETICO]);
    if (/fotos/.test(pathname)) return json({ series: [] });
    return json([]);
  });
}

async function escolherClinica(page: Page, busca: string, id: number) {
  const campo = page.getByTestId("visoes-busca");
  await campo.click({ timeout: 90_000 });
  await campo.fill(busca);
  await page.getByTestId(`clinica-foco-${id}`).click({ timeout: 30_000 });
}

/** O seletor "Visões da Plataforma" é ferramenta do CEO no computador: troca a janela só para escolher a empresa e devolve o tamanho do teste. */
async function escolherNoComputador(page: Page, busca: string, id: number, largura: number, altura: number) {
  await page.setViewportSize({ width: 1366, height: 900 });
  await escolherClinica(page, busca, id);
  await page.setViewportSize({ width: largura, height: altura });
}

/** Abre o DentalWorks do laboratório e devolve o panorama VIVO da API (o mesmo que a tela recebeu). */
async function abrirLaboratorio(page: Page): Promise<Panorama> {
  const resposta = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/protetico/panorama" && r.url().includes(`empresaId=${LAB}`) && r.status() === 200, { timeout: 120_000 });
  const botao = page.getByTestId("odonto-grupo-pax-protetico");
  await botao.waitFor({ timeout: 120_000 });
  await botao.click();
  const panorama = (await (await resposta).json()) as Panorama;
  await expect(page.getByTestId("pax-protetico-modal").getByTestId("marca-produto")).toHaveText("PAX DentalWorks", { timeout: 60_000 });
  return panorama;
}

async function historicoNaTela(page: Page): Promise<string[]> {
  const linhas = page.getByTestId("pax-protetico-modal").getByTestId("historico-linha");
  await expect(linhas.first()).toBeVisible({ timeout: 30_000 });
  return (await linhas.locator("strong").allTextContents()).map(limpo);
}

const resultado: Record<string, unknown> = {};
mkdirSync(SAIDA, { recursive: true });
test.describe.configure({ timeout: 300_000, mode: "serial" });
test.afterAll(() => { writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify(resultado, null, 1)); });

test("servidor real: contas fecham entre si e o caso Anderson tem 4 x R$ 650,00 = R$ 2.600,00", async ({ request }) => {
  const r = await ler(request, `/api/protetico/panorama?empresaId=${LAB}`);
  expect(r.status()).toBe(200);
  const p = (await r.json()) as Panorama;
  const ultima = Math.max(...p.etapas.map((e) => e.ordem));
  const valor = (c: Caso) => c.valorCentavos as number;
  const total = p.casos.reduce((a, c) => a + valor(c), 0);
  const producao = p.casos.filter((c) => c.etapaOrdem < ultima);
  // 1. Cálculo independente do servidor
  expect(p.financeiro.valorTotalCentavos).toBe(total);
  expect(p.clinicas.reduce((a, c) => a + c.valorCentavos, 0)).toBe(total);
  expect(p.financeiro.porEtapa.reduce((a, e) => a + e.valorCentavos, 0)).toBe(total);
  expect(p.clinicas.reduce((a, c) => a + c.ordens, 0)).toBe(p.casos.length);
  expect(p.financeiro.porEtapa.reduce((a, e) => a + e.ordens, 0)).toBe(p.casos.length);
  for (const c of p.clinicas) expect(c.emProducao + c.prontas).toBe(c.ordens);
  expect(p.indicadores.ordensEmProducao).toBe(producao.length);
  expect(p.indicadores.valorEmProducaoCentavos).toBe(producao.reduce((a, c) => a + valor(c), 0));
  expect(p.financeiro.valorEmProducaoCentavos + p.financeiro.valorProntoParaEnviarCentavos).toBe(total);
  expect(p.indicadores.entregasHoje).toBe(p.casos.filter((c) => c.prazo === p.hoje).length);
  expect(p.indicadores.ordensComAlerta).toBe(p.casos.filter((c) => c.comAlerta).length);
  expect(p.indicadores.itensParaRepor).toBe(p.estoque.filter((e) => e.abaixoDoMinimo).length);
  for (const c of p.casos.filter((x) => x.atrasado)) { expect(c.etapaOrdem).toBeLessThan(ultima); expect((c.prazo as string) < p.hoje).toBe(true); }
  // 2. Tela povoada: várias clínicas, valores variados, etapas variadas, pelo menos 1 atraso e 1 alerta de espessura
  expect(p.casos.length).toBeGreaterThanOrEqual(13);
  expect(p.clinicas.length).toBeGreaterThanOrEqual(5);
  expect(new Set(p.casos.map(valor)).size).toBeGreaterThanOrEqual(6);
  expect(new Set(p.casos.map((c) => c.etapaOrdem)).size).toBeGreaterThanOrEqual(6);
  expect(p.casos.some((c) => c.atrasado)).toBe(true);
  expect(p.casos.some((c) => c.espessuraCritica)).toBe(true);
  // 3. O caso Anderson
  const a = p.casos.filter((c) => c.clienteRef === "Anderson M.");
  expect(a).toHaveLength(1);
  expect(a[0]).toMatchObject({ quantidade: 4, valorCentavos: 260000, dente: "12, 11, 21, 22", clinicaOrigemNome: "Clínica Odontológica Aurora", servico: "Lente de contato dental" });
  expect(valor(a[0]) / a[0].quantidade).toBe(65000);
  expect(p.etapas.find((e) => e.ordem === a[0].etapaOrdem)?.rotulo).toBe("Ajuste e aprovação");
  expect(p.empresaNome).toMatch(/Anderson/);
  // 4. Histórico do Anderson lido do servidor real, na ordem
  const h = await ler(request, `/api/protetico/casos/${a[0].id}/historico?empresaId=${LAB}`);
  const eventos = (await h.json()) as { de: string | null; para: string; em: string }[];
  expect(eventos.map((e) => [e.de, e.para])).toEqual([[null, "Recebido"], ["Recebido", "STL conferido"], ["STL conferido", "Ajuste e aprovação"]]);
  expect([...eventos].map((e) => e.em).sort()).toEqual(eventos.map((e) => e.em));
  // 5. Todos os casos têm histórico que termina na etapa atual
  for (const c of p.casos) {
    const hc = (await (await ler(request, `/api/protetico/casos/${c.id}/historico?empresaId=${LAB}`)).json()) as { para: string }[];
    expect(hc.length).toBeGreaterThanOrEqual(1);
    expect(hc[hc.length - 1].para).toBe(p.etapas.find((e) => e.ordem === c.etapaOrdem)?.rotulo);
  }
  // 6. Prévia do CEO: gravação direta no servidor é recusada e nada muda no banco
  const antes = psql(`SELECT count(*) FROM protetico_casos WHERE empresa_id=${LAB}`);
  const antesHist = psql(`SELECT count(*) FROM protetico_caso_historico WHERE empresa_id=${LAB}`);
  const tentativas = [
    await request.post(`/api/protetico/casos?empresaId=${LAB}`, { headers: { Authorization: `Bearer ${token()}` }, data: { clienteRef: "Teste", dente: "11", servico: "Lente", quantidade: 2, valorCentavos: 100 } }),
    await request.post(`/api/protetico/casos/${a[0].id}/avancar?empresaId=${LAB}`, { headers: { Authorization: `Bearer ${token()}` } }),
  ];
  expect(tentativas.map((t) => t.status())).toEqual([403, 403]);
  expect(psql(`SELECT count(*) FROM protetico_casos WHERE empresa_id=${LAB}`)).toBe(antes);
  expect(psql(`SELECT count(*) FROM protetico_caso_historico WHERE empresa_id=${LAB}`)).toBe(antesHist);
  expect(psql(`SELECT etapa_ordem FROM protetico_casos WHERE id=${a[0].id}`)).toBe(String(a[0].etapaOrdem));
  // 7. Isolamento: a clínica Aurora (144) não tem módulos de laboratório e não enxerga os casos do laboratório
  const aurora = await ler(request, `/api/protetico/panorama?empresaId=${AURORA}`);
  expect([403, 404]).toContain(aurora.status());
  expect(JSON.stringify(await aurora.json())).not.toContain("Anderson M.");
  resultado.servidor = { casos: p.casos.length, clinicas: p.clinicas.length, totalCentavos: total, emProducao: producao.length, atrasados: p.casos.filter((c) => c.atrasado).length,
    alertas: p.indicadores.ordensComAlerta, aurora: aurora.status(), tentativasDeGravacao: tentativas.map((t) => t.status()) };
});

for (const [nome, largura, altura] of [["computador", 1366, 900], ["celular", 402, 874]] as const) {
  test(`tela: abrir o Instituto Anderson, acompanhar o caso Anderson, fechar, recarregar e reabrir no ${nome}`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    const gravacoes: string[] = [];
    await entrar(page, gravacoes);
    await page.goto(`/cockpit/${CLIENTE_ID}/cadastro`, { waitUntil: "domcontentloaded" });
    await escolherClinica(page, "Anderson", LAB);
    await page.setViewportSize({ width: largura, height: altura });
    const panorama = await abrirLaboratorio(page);
    const modal = page.getByTestId("pax-protetico-modal");
    const anderson = panorama.casos.find((c) => c.clienteRef === "Anderson M.")!;

    // Produto, empresa e paciente são coisas diferentes na tela
    await expect(modal.getByTestId("marca-produto")).toHaveText("PAX DentalWorks");
    if (largura >= 1024) await expect(modal.getByTestId("empresa-nome")).toContainText("Anderson");

    // Visão geral: números iguais aos da API e o caso Anderson já aparece
    await expect(modal.getByTestId("secao-visao-geral")).toBeVisible();
    const kpis = modal.getByTestId("kpis").locator("> div");
    await expect(kpis).toHaveCount(5);
    expect(limpo(await kpis.nth(0).locator("b").textContent())).toBe(String(panorama.indicadores.ordensEmProducao));
    expect(limpo(await kpis.nth(1).locator("b").textContent())).toBe(String(panorama.indicadores.entregasHoje));
    expect(limpo(await kpis.nth(2).locator("b").textContent())).toBe(String(panorama.indicadores.ordensComAlerta));
    expect(limpo(await kpis.nth(3).locator("b").textContent())).toBe(String(panorama.indicadores.itensParaRepor));
    expect(limpo(await kpis.nth(4).locator("b").textContent())).toBe(brl(panorama.indicadores.valorEmProducaoCentavos));
    const destaque = modal.getByTestId("ordens-destaque");
    await expect(destaque).toContainText("Anderson M.");
    await expect(destaque).toContainText("4 × Lente de contato dental");
    await expect(destaque).toContainText("Dentes 12, 11, 21, 22");
    await expect(destaque.getByTestId("valor-unitario").first()).toBeVisible();
    await page.screenshot({ path: `${SAIDA}/visao-geral-${nome}.png` });
    // Capa: a tela inicial rolada até a linha do Anderson em "Ordens em destaque" (computador e celular).
    await destaque.locator("tr", { hasText: "Anderson M." }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SAIDA}/capa-anderson-${nome}.png` });
    await modal.getByTestId("kpis").scrollIntoViewIfNeeded();

    // Abrir a ordem do Anderson pelo número
    await destaque.getByRole("button", { name: `OS ${String(anderson.id).padStart(4, "0")}` }).click();
    await expect(modal.getByTestId("secao-caso")).toBeVisible();
    await expect(modal.getByTestId("seletor-caso")).toHaveValue(String(anderson.id));
    // innerText aplica a caixa alta do estilo; a comparação ignora maiúsculas.
    const ficha = limpo(await modal.getByTestId("zona-centro").innerText()).toLowerCase();
    expect(ficha).toContain("Clínica de origem Clínica Odontológica Aurora".toLowerCase());
    expect(ficha).toContain("Paciente (referência autorizada) Anderson M.".toLowerCase());
    expect(ficha).toContain("Dentes 12, 11, 21, 22".toLowerCase());
    expect(ficha).toContain("Serviço 4 × Lente de contato dental".toLowerCase());
    expect(ficha).toContain("Material Dissilicato de lítio".toLowerCase());
    expect(limpo(await modal.getByTestId("valor-ordem").textContent())).toBe(`4 × ${brl(65000)} cada = ${brl(260000)}`);
    await expect(modal.getByTestId("alerta-espessura")).toHaveCount(0); // 0,35 mm >= 0,30 mm do dissilicato em lente
    const esteira = modal.getByTestId("esteira").locator("li[data-atual='true']");
    await expect(esteira).toHaveCount(1);
    await expect(esteira).toContainText("Ajuste e aprovação");
    await expect(modal.getByTestId("avancar-etapa")).toBeDisabled(); // prévia do CEO: somente leitura
    const historico1 = await historicoNaTela(page);
    expect(historico1).toEqual(["Recebido", "Recebido → STL conferido", "STL conferido → Ajuste e aprovação"]);
    const detalhes1 = (await modal.getByTestId("historico-linha").locator("small").allTextContents()).map(limpo);
    expect(detalhes1).toHaveLength(3);
    expect(detalhes1[0]).toMatch(/^Chegada do caso · 18\/12\/2026,? 14:10$/);
    expect(detalhes1[1]).toMatch(/^Avanço de etapa · \d{2}\/\d{2}\/2026,? \d{2}:\d{2}$/);
    await page.screenshot({ path: `${SAIDA}/caso-anderson-${nome}.png` });

    // Ordens: busca por paciente, todas as ordens e a mesma conta por linha
    await modal.getByTestId("menu-ordens").click();
    await expect(modal.getByTestId("tabela-ordens")).toContainText("Clínica / paciente");
    await expect(modal.getByTestId("tabela-ordens").locator("tbody tr")).toHaveCount(panorama.casos.length);
    await modal.getByTestId("busca-ordens").fill("anderson");
    await expect(modal.getByTestId("tabela-ordens").locator("tbody tr")).toHaveCount(1);
    await expect(modal.getByTestId("tabela-ordens")).toContainText("4 × Lente de contato dental");
    expect(limpo(await modal.getByTestId("valor-unitario").textContent())).toBe(`4 × ${brl(65000)}`);
    await page.screenshot({ path: `${SAIDA}/ordens-anderson-${nome}.png` });
    await modal.getByTestId("busca-ordens").fill("Aurora");
    await expect(modal.getByTestId("tabela-ordens").locator("tbody tr")).toHaveCount(panorama.casos.filter((c) => (c.clinicaOrigemNome ?? "").includes("Aurora")).length);
    await modal.getByTestId("busca-ordens").fill("zzzz-inexistente");
    await expect(modal.getByText("Nenhuma ordem neste filtro.")).toBeVisible();
    await modal.getByTestId("busca-ordens").fill("");
    await page.screenshot({ path: `${SAIDA}/ordens-${nome}.png` });

    // Clínicas e Financeiro: somas iguais às da API
    await modal.getByTestId("menu-clinicas").click();
    await expect(modal.getByTestId("cartao-clinica")).toHaveCount(panorama.clinicas.length);
    await modal.getByTestId("menu-financeiro").click();
    const cartoes = modal.getByTestId("secao-financeiro").locator(".screen-3d b");
    expect(limpo(await cartoes.nth(0).textContent())).toBe(brl(panorama.financeiro.valorTotalCentavos));
    expect(limpo(await cartoes.nth(1).textContent())).toBe(brl(panorama.financeiro.valorEmProducaoCentavos));
    expect(limpo(await cartoes.nth(2).textContent())).toBe(brl(panorama.financeiro.valorProntoParaEnviarCentavos));
    await page.screenshot({ path: `${SAIDA}/financeiro-${nome}.png` });

    // Sem rolagem horizontal da página inteira em nenhuma seção
    const larguras: Record<string, [number, number]> = {};
    for (const id of ["visao-geral", "ordens", "caso", "clinicas", "financeiro", "estoque"]) {
      await modal.getByTestId(`menu-${id}`).click();
      await expect(modal.getByTestId(`menu-${id}`)).toHaveAttribute("aria-current", "page");
      larguras[id] = await page.evaluate(() => {
        const rolagem = document.querySelector('[data-testid="pax-protetico-modal"] .overflow-y-auto') as HTMLElement;
        return [Math.max(document.documentElement.scrollWidth, rolagem.scrollWidth), Math.min(window.innerWidth, rolagem.clientWidth)] as [number, number];
      });
      expect(larguras[id][0], `seção ${id}: conteúdo mais largo que a janela`).toBeLessThanOrEqual(Math.max(larguras[id][1], largura) + 1);
    }

    // Acessibilidade básica (sem o pacote axe, que não está instalado): nomes de botões e campos, título do diálogo
    const a11y = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="pax-protetico-modal"]') as HTMLElement;
      const nome = (e: Element) => ((e as HTMLElement).innerText || e.getAttribute("aria-label") || e.getAttribute("title") || "").trim();
      const botoesSemNome = [...m.querySelectorAll("button")].filter((b) => !nome(b)).length;
      const camposSemRotulo = [...m.querySelectorAll("input, select, textarea")].filter((c) => !(c.closest("label") || c.getAttribute("aria-label") || (c.id && document.querySelector(`label[for="${c.id}"]`)))).length;
      return { botoesSemNome, camposSemRotulo, papel: m.getAttribute("role"), titulo: !!m.querySelector('[id^="radix-"][id$="title"], h2') };
    });
    expect(a11y).toMatchObject({ botoesSemNome: 0, camposSemRotulo: 0, papel: "dialog" });

    // Fechar, recarregar a página e reabrir: o histórico é o mesmo
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
    await page.reload({ waitUntil: "domcontentloaded" });
    await escolherNoComputador(page, "Anderson", LAB, largura, altura);
    const panorama2 = await abrirLaboratorio(page);
    expect(panorama2.casos.find((c) => c.id === anderson.id)).toMatchObject({ etapaOrdem: anderson.etapaOrdem, valorCentavos: 260000, quantidade: 4 });
    await modal.getByTestId("menu-caso").click();
    await modal.getByTestId("seletor-caso").selectOption(String(anderson.id));
    expect(await historicoNaTela(page)).toEqual(historico1);
    expect((await modal.getByTestId("historico-linha").locator("small").allTextContents()).map(limpo)).toEqual(detalhes1);

    // Outra empresa autorizada (Aurora): sem DentalWorks e sem nenhum dado do laboratório na tela
    await page.keyboard.press("Escape");
    await escolherNoComputador(page, "Aurora", AURORA, largura, altura);
    await expect(page.getByTestId("odonto-grupo-pax-protetico")).toHaveCount(0, { timeout: 60_000 });
    await expect(page.getByText("Anderson M.")).toHaveCount(0);
    // E de volta ao laboratório: o caso continua lá, igual
    await escolherNoComputador(page, "Anderson", LAB, largura, altura);
    const panorama3 = await abrirLaboratorio(page);
    expect(panorama3.casos.find((c) => c.id === anderson.id)).toMatchObject({ etapaOrdem: anderson.etapaOrdem, valorCentavos: 260000 });

    expect(gravacoes).toEqual([]);
    resultado[`tela_${nome}`] = { larguras, a11y, escritasAbortadas: gravacoes, historico: historico1 };
  });
}
