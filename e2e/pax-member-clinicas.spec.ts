import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * PAXCARE > PAX MEMBER > "Clínicas por categoria" (protótipo visual, somente leitura).
 * Real: servidor e banco de DESENVOLVIMENTO. A sessão é um token de cliente criado só para o teste (assinado localmente, validade de 25 minutos).
 * A lista de clínicas, categorias e especialidades vem do servidor; o teste confere a tela contra a resposta viva e contra o banco (psql).
 * Simulação (rotulada): no teste "marcas simuladas" a resposta real é copiada e 4 clínicas de categorias diferentes recebem a marca "sou cliente", só para ver a tela povoada.
 * Gravação: qualquer chamada que não seja GET é abortada e contada; o esperado é zero.
 *   PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/pax-member-clinicas.spec.ts
 */
const SAIDA = "generated-artifacts/regressao-pax-member/clinicas";
mkdirSync(SAIDA, { recursive: true });
const psql = (q: string) => execFileSync("psql", [process.env.DATABASE_URL!, "-At", "-F", "|", "-c", q], { encoding: "utf8" }).trim();
const CLIENTE = 1924;
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const token = () => {
  const payload = `${CLIENTE}:${Date.now() + 25 * 60_000}`;
  return Buffer.from(`${payload}:${createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex")}`).toString("base64url");
};

interface Clinica { empresaId: number; nome: string; souCliente: boolean; especialidades: string[]; origens: { codigo: string; rotulo: string }[]; cidade: string | null; estado: string | null }
interface Categoria { id: number; slug: string; nome: string; clinicas: number; souClienteEm: number; especialidades: { nome: string; clinicas: number; souClienteEm: number }[]; lista: Clinica[] }
interface Diretorio { totais: { clinicas: number; categorias: number; souClienteEm: number }; categorias: Categoria[] }

async function abrir(page: Page, gravacoes: string[], simular?: (d: Diretorio) => Diretorio, tema: "light" | "dark" = "light") {
  await page.addInitScript(([t]) => { localStorage.setItem("paxter.theme", t as string); localStorage.setItem("paxcare.area.sessao.v1", "cookie"); }, [tema] as const);
  await page.route("**/api/area-paciente/**", (r) => {
    const req = r.request(); const u = new URL(req.url()).pathname;
    if (req.method() !== "GET" && !u.endsWith("/sessao/renovar")) { gravacoes.push(`${req.method()} ${u}`); return r.abort("blockedbyclient"); }
    return r.fallback(); // leitura: segue para a API real de desenvolvimento (outros cartões da aba precisam de respostas reais)
  });
  await page.route("**/api/area-paciente/sessao/renovar", (r) => r.fulfill(json({ id: CLIENTE, name: "Cliente do teste", cpf: null, token: token() })));
  await page.route("**/api/area-paciente/pre-cadastro", (r) => r.fulfill(json({ exigido: false, completo: true, pendentes: [], valores: {} })));
  await page.route("**/api/area-paciente/pax-member/clinicas", async (r) => {
    if (!simular) return r.continue();
    // resposta REAL lida direto da API local (sem passar pelo proxy público); só a cópia recebe as marcas simuladas
    const real = await fetch("http://localhost:8080/api/area-paciente/pax-member/clinicas", { headers: { authorization: r.request().headers()["authorization"] ?? "" } });
    if (!real.ok) return r.fulfill(json(await real.json().catch(() => ({})), real.status));
    return r.fulfill(json(simular((await real.json()) as Diretorio)));
  });
  const resposta = page.waitForResponse((x) => new URL(x.url()).pathname.endsWith("/area-paciente/pax-member/clinicas"), { timeout: 60_000 });
  await page.goto("/area");
  await page.locator("nav").getByRole("button", { name: "PAXCARE", exact: true }).click({ timeout: 60_000 });
  const dados = (await (await resposta).json()) as Diretorio;
  const painel = page.getByTestId("pax-member-clinicas");
  await expect(painel.getByTestId("resumo")).toBeVisible({ timeout: 30_000 });
  return { painel, dados };
}

const nomesNaTela = (l: Locator) => l.getByTestId("clinica-nome").allTextContents();
const limpo = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** Marca 4 clínicas de categorias diferentes como "sou cliente" (SIMULAÇÃO, só na cópia da resposta). */
function simularMarcas(d: Diretorio): Diretorio {
  const copia: Diretorio = JSON.parse(JSON.stringify(d));
  const alvos = [["odontologia", 0, "vinculo_adicional", "Vínculo adicional"], ["nutricao", 1, "pax_member", "Vínculo PAX Member"], ["psicologia", 0, "pax_member", "Vínculo PAX Member"], ["protetico", 0, "pax_member", "Vínculo PAX Member"]] as const;
  for (const [slug, i, codigo, rotulo] of alvos) {
    const cat = copia.categorias.find((c) => c.slug === slug);
    if (!cat) continue;
    const c = cat.lista[i]; c.souCliente = true; c.origens = [{ codigo, rotulo }];
    cat.lista.sort((a, b) => Number(b.souCliente) - Number(a.souCliente) || a.nome.localeCompare(b.nome, "pt-BR"));
    cat.souClienteEm = cat.lista.filter((x) => x.souCliente).length;
  }
  const ids = new Set(copia.categorias.flatMap((c) => c.lista.filter((x) => x.souCliente).map((x) => x.empresaId)));
  copia.totais.souClienteEm = ids.size;
  return copia;
}

test.describe.configure({ timeout: 180_000, mode: "serial" });
const resultado: Record<string, unknown> = {};
test.afterAll(() => writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify(resultado, null, 1)));

for (const [nome, largura, altura] of [["computador", 1366, 900], ["celular", 402, 874]] as const) {
  test(`dados reais no ${nome}: lista, filtros, marca "sou cliente" e contagens fecham com o banco`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura });
    const gravacoes: string[] = [];
    const { painel, dados } = await abrir(page, gravacoes);

    // 1. Contagens da tela = resposta viva = banco (conta independente)
    const noBanco = Number(psql("SELECT count(DISTINCT e.id) FROM empresas e JOIN empresa_segmentos es ON es.empresa_id=e.id JOIN segmentos_catalogo sc ON sc.id=es.segmento_id AND sc.ativo WHERE e.ativa AND e.status='ATIVO' AND e.tipo='clinic'"));
    const catsBanco = Number(psql("SELECT count(DISTINCT sc.id) FROM empresas e JOIN empresa_segmentos es ON es.empresa_id=e.id JOIN segmentos_catalogo sc ON sc.id=es.segmento_id AND sc.ativo WHERE e.ativa AND e.status='ATIVO' AND e.tipo='clinic'"));
    expect(dados.totais.clinicas).toBe(noBanco);
    expect(dados.totais.categorias).toBe(catsBanco);
    expect(limpo(await painel.getByTestId("resumo-clinicas").textContent())).toBe(String(noBanco));
    expect(limpo(await painel.getByTestId("resumo-categorias").textContent())).toBe(String(catsBanco));
    expect(limpo(await painel.getByTestId("resumo-cliente").textContent())).toBe(String(dados.totais.souClienteEm));
    await expect(painel.locator('[data-testid^="categoria-"]:not([data-testid="categoria-marca"])')).toHaveCount(dados.categorias.length);
    for (const c of dados.categorias) expect(c.lista).toHaveLength(c.clinicas);

    // 2. "Onde sou cliente": o cadastro real do cliente 1924 está no Instituto Pádua
    const protetora = psql(`SELECT e.nome FROM clients c JOIN empresas e ON e.id=c.empresa_id WHERE c.id=${CLIENTE}`);
    const minhas = await painel.getByTestId("minha-linha").locator("p.font-black").allTextContents();
    expect(minhas).toContain(protetora);
    // Clínica de duas categorias aparece nos dois grupos: a conta certa é por clínica (id único), não por linha.
    const idsMinhas = await painel.getByTestId("minha-linha").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-empresa-id"))));
    expect(new Set(idsMinhas).size).toBe(dados.totais.souClienteEm);

    // 3. Categoria aberta ao chegar = a primeira em que sou cliente; mostra só as 10 primeiras e o botão de mais
    const inicial = dados.categorias.find((c) => c.souClienteEm > 0)!;
    await expect(painel.getByTestId(`categoria-${inicial.slug}`)).toHaveAttribute("aria-pressed", "true");
    await expect(painel.getByTestId("clinica-linha")).toHaveCount(Math.min(10, inicial.clinicas));
    if (inicial.clinicas > 10) {
      await expect(painel.getByTestId("mostrar-mais")).toBeVisible();
      await painel.getByTestId("mostrar-mais").click();
      await expect(painel.getByTestId("clinica-linha")).toHaveCount(Math.min(20, inicial.clinicas));
    }
    // a clínica protetora vem primeiro e marcada
    const primeira = painel.getByTestId("clinica-linha").first();
    await expect(primeira).toHaveAttribute("data-sou-cliente", "true");
    await expect(primeira.getByTestId("clinica-nome")).toHaveText(protetora);
    await expect(primeira.getByTestId("selo-cliente")).toContainText("Cadastro original");
    await painel.screenshot({ path: `${SAIDA}/real-${nome}.png` });

    // 4. Trocar de categoria zera especialidade e busca; cada categoria mostra exatamente as clínicas do servidor
    for (const c of dados.categorias) {
      await painel.getByTestId(`categoria-${c.slug}`).click();
      await expect(painel.getByTestId("contagem")).toContainText(`${c.nome}: ${c.clinicas}`);
      await expect(painel.getByTestId("esp-botao")).toHaveCount(c.especialidades.length);
    }

    // 5. Especialidade: o número no botão e a lista concordam
    const med = dados.categorias.find((c) => c.slug === "medicina")!;
    await painel.getByTestId("categoria-medicina").click();
    const espMed = med.especialidades.find((e) => e.clinicas > 1) ?? med.especialidades[0];
    await painel.getByTestId("esp-botao").filter({ hasText: espMed.nome }).first().click();
    await expect(painel.getByTestId("contagem")).toContainText(`${med.nome} / ${espMed.nome}: ${espMed.clinicas}`);
    await expect(painel.getByTestId("esp-todas")).toHaveAttribute("aria-pressed", "false");
    const esperadas = med.lista.filter((c) => c.especialidades.includes(espMed.nome)).length;
    expect(esperadas).toBe(espMed.clinicas);

    // 6. "Só onde sou cliente" e busca sem resultado: estados vazios honestos
    await painel.getByTestId("esp-todas").click();
    await painel.getByTestId("categoria-psicologia").click();
    await painel.getByTestId("ver-minhas").click();
    await expect(painel.getByTestId("lista-vazia")).toContainText("não é cliente de nenhuma clínica");
    await painel.getByTestId("ver-todas").click();
    await painel.getByTestId("busca-clinica").fill("zzzz-inexistente");
    await expect(painel.getByTestId("lista-vazia")).toContainText("Nenhuma clínica com este filtro");
    await painel.getByTestId("busca-clinica").fill("");

    // 7. Busca sem acento acha cidade com acento (conferido no que o servidor mandou)
    const comAcento = dados.categorias.flatMap((c) => c.lista.map((x) => ({ c, x }))).find(({ x }) => /[áâãéêíóôõúç]/i.test(x.cidade ?? ""));
    if (comAcento) {
      await painel.getByTestId(`categoria-${comAcento.c.slug}`).click();
      const semAcento = (comAcento.x.cidade ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      await painel.getByTestId("busca-clinica").fill(semAcento);
      expect(await nomesNaTela(painel)).toContain(comAcento.x.nome);
    }

    // 8. Layout: sem rolagem horizontal; alvo de toque >= 44 px nos botões de filtro
    const larg = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    expect(larg[0]).toBeLessThanOrEqual(larg[1] + 1);
    for (const id of ["ver-todas", "ver-minhas", "esp-todas"]) expect((await painel.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(43.5);

    expect(gravacoes).toEqual([]);
    resultado[`real_${nome}`] = { totais: dados.totais, protetora, categoriaInicial: inicial.slug, minhas };
  });

  test(`marcas simuladas no ${nome}: quatro categorias com "sou cliente", ordem e contagens`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura });
    const gravacoes: string[] = [];
    const { painel, dados } = await abrir(page, gravacoes, simularMarcas);
    expect(dados.totais.souClienteEm).toBeGreaterThanOrEqual(4);
    await expect(painel.getByTestId("minha-linha")).toHaveCount(dados.totais.souClienteEm);
    await expect(painel.getByTestId("resumo-cliente")).toHaveText(String(dados.totais.souClienteEm));
    await painel.screenshot({ path: `${SAIDA}/simulado-topo-${nome}.png` });
    // categoria com marca mostra "Cliente em N" visível; sem marca o texto fica invisível mas OCUPA o lugar (altura igual)
    // (Nutrição tem marca simulada; Educação Física não. Na ordem do cadastro as duas ficam na mesma linha da grade.)
    const comMarca = painel.getByTestId("categoria-nutricao");
    const semMarca = painel.getByTestId("categoria-educacao-fisica");
    await expect(comMarca.getByTestId("categoria-marca")).toBeVisible();
    await expect(semMarca.getByTestId("categoria-marca")).toBeHidden();
    const [bm, bs] = [(await comMarca.boundingBox())!, (await semMarca.boundingBox())!];
    expect(bm.y).toBe(bs.y);
    expect(bm.height).toBe(bs.height);
    const reservado = (await semMarca.getByTestId("categoria-marca").boundingBox())!; // invisível, mas o lugar continua reservado
    expect(reservado.width).toBeGreaterThan(20);
    expect(reservado.height).toBeGreaterThan(5);
    await painel.getByTestId("categoria-odontologia").click();
    await painel.getByTestId("ver-minhas").click();
    await expect(painel.getByTestId("clinica-linha")).toHaveCount(dados.categorias.find((c) => c.slug === "odontologia")!.souClienteEm);
    await expect(painel.getByTestId("clinica-linha").first().getByTestId("selo-cliente")).toContainText("Vínculo adicional");
    await painel.getByTestId("todas-clinicas").screenshot({ path: `${SAIDA}/simulado-categoria-${nome}.png` });
    expect(gravacoes).toEqual([]);
  });
}

test("tema escuro: texto legível e marca visível (computador)", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const gravacoes: string[] = [];
  const { painel } = await abrir(page, gravacoes, simularMarcas, "dark");
  const baixos = await painel.evaluate((raiz) => {
    const parse = (c: string) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; };
    const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const fundo = (el: Element): number[] => { for (let e: Element | null = el; e; e = e.parentElement) { const cs = getComputedStyle(e); const img = cs.backgroundImage;
      if (img && img.includes("gradient")) { const cores = (img.match(/rgba?\([^)]+\)/g) ?? []).map(parse).filter((x): x is number[] => !!x && x[3] > 0.5); if (cores.length) return cores.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]).map((v) => v / cores.length); }
      const bg = parse(cs.backgroundColor); if (bg && bg[3] > 0.5) return bg.slice(0, 3); } return [11, 30, 58]; };
    const ruins: string[] = []; const w = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); let n: Node | null;
    while ((n = w.nextNode())) { const t = (n.textContent ?? "").trim(); const el = n.parentElement; if (!t || !el) continue;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); if (r.width < 2 || r.height < 2 || cs.visibility === "hidden" || cs.display === "none") continue;
      const fg = parse(cs.color); if (!fg) continue; const l1 = lum(fg), l2 = lum(fundo(el)); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (ratio < 3 && Number(cs.opacity) > 0) ruins.push(`${ratio.toFixed(2)} | ${t.slice(0, 40)}`); }
    return Array.from(new Set(ruins)).slice(0, 12);
  });
  await painel.screenshot({ path: `${SAIDA}/simulado-escuro-computador.png` });
  expect(baixos, baixos.join("\n")).toEqual([]);
  expect(gravacoes).toEqual([]);
});
