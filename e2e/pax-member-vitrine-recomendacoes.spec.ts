import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

/**
 * PAXCARE > PAX MEMBER > pedidos de clínica, clínicas recomendadas (filtros), vitrine em tela cheia, nota e avaliação.
 * Real: servidor e banco de DESENVOLVIMENTO. A sessão do cliente é um token assinado localmente (25 minutos), igual aos outros testes da área do cliente.
 * Parte 1 (somente leitura, claro e escuro, computador e celular): a tela precisa ser IGUAL à resposta viva do servidor, para cada filtro.
 * Parte 2 (grava, mas só no cliente SINTÉTICO 5318 e reversível): recepção pede -> titular aceita -> a clínica aparece sozinha -> avalia. No fim tudo volta ao estado de partida
 *   (vínculo revogado, avaliação desativada; nada é apagado).
 *   PADCOM_BASE_URL=https://$REPLIT_DEV_DOMAIN pnpm exec playwright test e2e/pax-member-vitrine-recomendacoes.spec.ts
 * Precisa do endereço público: o servidor recusa gravação (POST/PUT) vinda de origem não autorizada, e localhost é uma delas.
 */
const SAIDA = "generated-artifacts/regressao-pax-member/vitrine-recomendacoes";
mkdirSync(SAIDA, { recursive: true });
const API = "http://localhost:8080/api";
const psql = (q: string) => execFileSync("psql", [process.env.DATABASE_URL!, "-At", "-F", "|", "-c", q], { encoding: "utf8" }).trim();
const DAYANA = 12;
const SINTETICO = 5318;
const PADUA = 5;
const ESTEVES = 15;
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const token = (id: number) => {
  const payload = `${id}:${Date.now() + 25 * 60_000}`;
  return Buffer.from(`${payload}:${createHmac("sha256", process.env.SESSION_SECRET!).update(payload).digest("hex")}`).toString("base64url");
};

interface Nota { total: number; geral: number | null; atendimento: number | null; qualidade: number | null }
interface Rec { empresaId: number; nome: string; cidade: string | null; estado: string | null; regiao: string | null; categorias: { slug: string; nome: string }[]; especialidades: string[]; chamada: string; nota: Nota }
interface Recs { total: number; facetas: { categorias: { slug: string }[]; especialidades: string[]; regioes: string[]; estados: { uf: string }[]; cidades: string[] }; recomendacoes: Rec[] }
interface Vit { empresaId: number; nome: string; chamada: string; diferencial: string; nota: Nota; avaliacoes: { comentario: string }[]; souCliente: boolean }
interface Dir { categorias: { slug: string; lista: { empresaId: number; souCliente: boolean }[] }[] }

async function chamar<T>(cliente: number, metodo: string, caminho: string, corpo?: unknown, esperado = [200, 201]): Promise<T> {
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers: { "content-type": "application/json", authorization: `Bearer ${token(cliente)}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!esperado.includes(r.status)) throw new Error(`${metodo} ${caminho}: HTTP ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j as T;
}
const recs = (cliente: number, filtro: Record<string, string> = {}) => chamar<Recs>(cliente, "GET", `/area-paciente/pax-member/recomendacoes${Object.keys(filtro).length ? `?${new URLSearchParams(filtro)}` : ""}`);
let tokenColab = "";
async function colab<T>(metodo: string, caminho: string, corpo?: unknown, esperado = [200, 201]): Promise<T> {
  if (!tokenColab) {
    const l = await fetch(`${API}/collaborator/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN, password: process.env.PAXTER_OPERATOR_PASSWORD }) });
    if (l.status !== 200) throw new Error(`Login operacional recusado (HTTP ${l.status}).`);
    tokenColab = ((await l.json()) as { token: string }).token;
  }
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers: { "content-type": "application/json", authorization: `Bearer ${tokenColab}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!esperado.includes(r.status)) throw new Error(`${metodo} ${caminho}: HTTP ${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return j as T;
}

/** No endereço público de desenvolvimento a Replit põe um aviso fixo por cima da tela, que intercepta cliques. Ele não existe na publicação; o teste só o esconde. */
const esconderAvisoDev = (page: Page) => page.addInitScript(() => {
  const css = "#replit-dev-banner{display:none!important}";
  const por = () => { const st = document.createElement("style"); st.textContent = css; (document.head ?? document.documentElement).appendChild(st); };
  if (document.head) por(); else document.addEventListener("DOMContentLoaded", por);
});

/** Abre a área do cliente já na aba PAXCARE, com a sessão do cliente indicado. Escrita só passa quando permitida. */
async function abrirArea(page: Page, cliente: number, tema: "light" | "dark", o: { escrita?: boolean; gravacoes?: string[] } = {}) {
  await esconderAvisoDev(page);
  await page.addInitScript(([t]) => { localStorage.setItem("paxter.theme", localStorage.getItem("e2e.tema") || (t as string)); localStorage.setItem("paxcare.area.sessao.v1", "cookie"); }, [tema] as const);
  await page.route("**/api/area-paciente/**", (r) => {
    const req = r.request(); const u = new URL(req.url()).pathname;
    if (!o.escrita && req.method() !== "GET" && !u.endsWith("/sessao/renovar")) { o.gravacoes?.push(`${req.method()} ${u}`); return r.abort("blockedbyclient"); }
    return r.fallback();
  });
  await page.route("**/api/area-paciente/sessao/renovar", (r) => r.fulfill(json({ id: cliente, name: "Cliente do teste", cpf: null, token: token(cliente) })));
  await page.route("**/api/area-paciente/pre-cadastro", (r) => r.fulfill(json({ exigido: false, completo: true, pendentes: [], valores: {} })));
  await page.goto("/area");
  await page.locator("nav").getByRole("button", { name: "PAXCARE", exact: true }).click({ timeout: 60_000 });
  const rec = page.getByTestId("pax-member-recomendacoes");
  await expect(rec.getByTestId("recomendacao-contagem")).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId("pax-member-clinicas").getByTestId("resumo")).toBeVisible({ timeout: 40_000 });
  return rec;
}

const idsDe = (l: Locator) => l.getByTestId("recomendacao-linha").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-empresa-id"))));
async function mostrarTodas(rec: Locator) {
  for (let i = 0; i < 30 && (await rec.getByTestId("recomendacao-mais").isVisible()); i++) await rec.getByTestId("recomendacao-mais").click();
}
const valoresDe = (s: Locator) => s.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
const limpo = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
async function limpar(rec: Locator) { if (await rec.getByTestId("limpar-filtros").isEnabled()) await rec.getByTestId("limpar-filtros").click(); }

/** Aplica o filtro na tela e confere: mesma lista (mesma ordem) que o servidor devolve para o mesmo filtro, e contagem coerente. */
async function conferir(rec: Locator, cliente: number, f: Record<string, string>, total: number) {
  for (const k of ["categoria", "especialidade", "regiao", "estado", "cidade"]) if (f[k]) await rec.getByTestId(`filtro-${k}`).selectOption(f[k]);
  const api = await recs(cliente, f);
  await mostrarTodas(rec);
  expect(await idsDe(rec), `filtro ${JSON.stringify(f)}`).toEqual(api.recomendacoes.map((r) => r.empresaId));
  const n = api.recomendacoes.length;
  if (n > 0) expect(limpo(await rec.getByTestId("recomendacao-contagem").textContent())).toMatch(new RegExp(`^${n} cl[ií]nicas?${Object.keys(f).length ? ` de ${total}` : ""}`));
  return api;
}

/** Mesma medida da guarda de contraste da área do cliente (3:1), restrita a um trecho da tela. */
async function contrasteBaixo(page: Page, seletor: string, fundoPadrao: number[]) {
  return page.evaluate(([sel, padrao]) => {
    const raiz = document.querySelector(sel as string); if (!raiz) return ["trecho não encontrado: " + sel];
    const parse = (c: string): [number, number, number, number] | null => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1]!.split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0]!, p[1]!, p[2]!, p[3] ?? 1]; };
    const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!); };
    const fundoDe = (el: Element): number[] => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e); const img = cs.backgroundImage;
        if (img && img !== "none" && img.includes("gradient")) {
          const cores = (img.match(/rgba?\([^)]+\)/g) ?? []).map(parse).filter((x): x is [number, number, number, number] => !!x && x[3] > 0.5);
          if (cores.length) { const t = cores.reduce((a, c) => [a[0]! + c[0], a[1]! + c[1], a[2]! + c[2]], [0, 0, 0]); return t.map((v) => v! / cores.length); }
        }
        const bg = parse(cs.backgroundColor); if (bg && bg[3] > 0.5) return bg.slice(0, 3);
      }
      return padrao as number[];
    };
    const ruins: string[] = []; const walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); let n: Node | null;
    while ((n = walker.nextNode())) {
      const txt = (n.textContent ?? "").trim(); const el = n.parentElement;
      if (!txt || !el || el.closest("script,style,iframe,svg,option")) continue;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
      const fg = parse(cs.color); if (!fg) continue;
      const l1 = lum(fg), l2 = lum(fundoDe(el)); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (ratio < 3) ruins.push(`${ratio.toFixed(2)} | "${txt.slice(0, 40)}" | <${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 70)}">`);
    }
    return Array.from(new Set(ruins)).slice(0, 12);
  }, [seletor, fundoPadrao] as const);
}

test.describe.configure({ timeout: 240_000, mode: "serial" });
// O servidor aceita 200 chamadas por minuto por origem; a pausa evita que um teste gaste a cota do seguinte.
test.afterEach(async ({ page }) => { await page.waitForTimeout(30_000); });
const resultado: Record<string, unknown> = {};
test.afterAll(() => writeFileSync(`${SAIDA}/resultado.json`, JSON.stringify(resultado, null, 1)));

// ---------------------------------------------------------------- PARTE 1: leitura (claro/escuro x computador/celular)
for (const [nome, largura, altura] of [["computador", 1366, 900], ["celular", 402, 874]] as const) {
  for (const tema of ["light", "dark"] as const) {
    test(`leitura no ${nome}, tema ${tema === "light" ? "claro" : "escuro"}: recomendações, filtros e vitrine iguais ao servidor; clínicas vinculadas por categoria`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      const gravacoes: string[] = [];
      const esperado = await recs(DAYANA);
      const dir = await chamar<Dir>(DAYANA, "GET", "/area-paciente/pax-member/clinicas");
      const rec = await abrirArea(page, DAYANA, tema, { gravacoes });
      const fundo = tema === "dark" ? [11, 30, 58] : [255, 255, 255];

      // 1. Lista inicial = servidor (mesma ordem), 6 por vez, e quem já é cliente NUNCA é recomendado
      expect(esperado.total).toBeGreaterThan(10);
      await expect(rec.getByTestId("recomendacao-linha")).toHaveCount(Math.min(6, esperado.total));
      expect(await idsDe(rec)).toEqual(esperado.recomendacoes.slice(0, 6).map((r) => r.empresaId));
      expect(limpo(await rec.getByTestId("recomendacao-contagem").textContent())).toMatch(new RegExp(`^${esperado.total} cl[ií]nicas`));
      await rec.getByTestId("recomendacao-mais").click();
      await expect(rec.getByTestId("recomendacao-linha")).toHaveCount(Math.min(12, esperado.total));
      const meus = new Set(dir.categorias.flatMap((c) => c.lista.filter((x) => x.souCliente).map((x) => x.empresaId)));
      for (const id of [PADUA, 14, ESTEVES]) expect(meus.has(id), `Dayana é cliente da clínica ${id}`).toBe(true);
      await mostrarTodas(rec);
      const naTela = await idsDe(rec);
      expect(naTela).toHaveLength(esperado.total);
      for (const id of naTela) expect(meus.has(id), `clínica ${id} já é cliente e não pode ser recomendada`).toBe(false);
      await rec.screenshot({ path: `${SAIDA}/recomendacoes-${nome}-${tema}.png` });

      // 2. "Onde sou cliente": agrupado por categoria, cada clínica no(s) grupo(s) certo(s), nenhuma faltando
      const painel = page.getByTestId("pax-member-clinicas");
      const gruposApi = dir.categorias.filter((c) => c.lista.some((x) => x.souCliente));
      await expect(painel.getByTestId("minha-categoria")).toHaveCount(gruposApi.length);
      for (const g of gruposApi) {
        const doGrupo = await painel.locator(`[data-testid="minha-categoria"][data-categoria="${g.slug}"]`).getByTestId("minha-linha").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-empresa-id"))));
        expect(doGrupo.sort((a, b) => a - b), `grupo ${g.slug}`).toEqual(g.lista.filter((x) => x.souCliente).map((x) => x.empresaId).sort((a, b) => a - b));
      }
      const unicas = new Set(await painel.getByTestId("minha-linha").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-empresa-id")))));
      expect([...unicas].sort((a, b) => a - b)).toEqual([...meus].sort((a, b) => a - b));
      await painel.getByTestId("minhas-clinicas").screenshot({ path: `${SAIDA}/minhas-${nome}-${tema}.png` });

      // 3. Cada opção de cada filtro leva a uma lista igual à do servidor e nunca a uma lista vazia
      resultado[`${nome}-${tema}`] = {};
      for (const [chave, selector] of [["categoria", "filtro-categoria"], ["especialidade", "filtro-especialidade"], ["regiao", "filtro-regiao"], ["estado", "filtro-estado"], ["cidade", "filtro-cidade"]] as const) {
        const opcoes = await valoresDe(rec.getByTestId(selector));
        expect(opcoes.length, `opções de ${chave}`).toBeGreaterThan(0);
        // Exaustivo (toda opção de todo filtro) no computador claro; nos demais, primeira, do meio e última (o limite do servidor é 200 chamadas por minuto por origem).
        const amostra = nome === "computador" && tema === "light" ? opcoes : [...new Set([opcoes[0]!, opcoes[Math.floor(opcoes.length / 2)]!, opcoes[opcoes.length - 1]!])];
        for (const v of amostra) {
          const api = await conferir(rec, DAYANA, { [chave]: v }, esperado.total);
          expect(api.recomendacoes.length, `${chave}=${v} não pode levar a lista vazia`).toBeGreaterThan(0);
          await limpar(rec);
        }
        (resultado[`${nome}-${tema}`] as Record<string, number>)[chave] = amostra.length;
      }

      // 4. Cascata: escolhida a categoria, estado e cidade só oferecem o que existe nela; combinação confere com o servidor
      const maior = esperado.facetas.categorias.map((c) => ({ slug: c.slug, n: esperado.recomendacoes.filter((r) => r.categorias.some((x) => x.slug === c.slug)).length })).sort((a, b) => b.n - a.n)[0]!;
      await rec.getByTestId("filtro-categoria").selectOption(maior.slug);
      const daCategoria = await recs(DAYANA, { categoria: maior.slug });
      const ufs = [...new Set(daCategoria.recomendacoes.map((r) => (r.estado ?? "").toUpperCase()).filter(Boolean))].sort();
      expect((await valoresDe(rec.getByTestId("filtro-estado"))).sort(), "estados oferecidos após a categoria").toEqual(ufs);
      await limpar(rec);
      await conferir(rec, DAYANA, { categoria: maior.slug, estado: ufs[0]! }, esperado.total);
      const cidades = await valoresDe(rec.getByTestId("filtro-cidade"));
      expect(cidades.length).toBeGreaterThan(0);
      await conferir(rec, DAYANA, { categoria: maior.slug, estado: ufs[0]!, cidade: cidades[0]! }, esperado.total);
      await limpar(rec);
      await expect(rec.getByTestId("recomendacao-linha")).toHaveCount(Math.min(6, esperado.total));

      // 5. Vitrine em tela cheia: clínica COM nota e clínica SEM avaliação
      const comNota = esperado.recomendacoes.find((r) => r.nota.total > 0)!; const semNota = esperado.recomendacoes.find((r) => r.nota.total === 0)!;
      expect(comNota && semNota, "a demonstração precisa ter clínica com e sem avaliação").toBeTruthy();
      for (const alvo of [comNota, semNota]) {
        await mostrarTodas(rec);
        const v = await chamar<Vit>(DAYANA, "GET", `/area-paciente/pax-member/vitrine/${alvo.empresaId}`);
        await rec.locator(`[data-testid="recomendacao-linha"][data-empresa-id="${alvo.empresaId}"] button`).click();
        const tela = page.getByTestId("vitrine-tela-cheia");
        await expect(tela).toBeVisible();
        await expect(tela.getByTestId("vitrine-nome")).toHaveText(alvo.nome);
        await expect(tela.getByTestId("vitrine-chamada")).toHaveText(v.chamada);
        await expect(tela.getByTestId("vitrine-diferencial")).toHaveText(v.diferencial);
        expect(v.souCliente).toBe(false);
        await expect(tela.getByTestId("vitrine-avaliar")).toHaveCount(0);
        if (alvo.nota.total > 0) {
          expect(limpo(await tela.getByTestId("vitrine-nota-geral").textContent()).replace(/\s/g, "")).toContain(String(v.nota.geral).replace(".", ","));
          await expect(tela.getByTestId("vitrine-sem-nota")).toHaveCount(0);
          await expect(tela.getByTestId("vitrine-comentario")).toHaveCount(v.avaliacoes.length);
          expect(await tela.getByTestId("vitrine-avaliacoes").textContent()).not.toMatch(/Dayana|Carl[uú]cia|cpf/i);
        } else {
          await expect(tela.getByTestId("vitrine-sem-nota")).toBeVisible();
          await expect(tela.getByTestId("vitrine-nota-geral")).toHaveCount(0);
        }
        await page.screenshot({ path: `${SAIDA}/vitrine-${alvo.nota.total > 0 ? "com-nota" : "sem-nota"}-${nome}-${tema}.png` });
        const ruins = await contrasteBaixo(page, '[data-testid="vitrine-tela-cheia"]', fundo);
        expect(ruins, `contraste da vitrine (${tema})`).toEqual([]);
        await page.keyboard.press("Escape"); // Esc fecha
        await expect(tela).toHaveCount(0);
      }
      // Voltar também fecha
      await rec.locator('[data-testid="recomendacao-linha"] button').first().click();
      await page.getByTestId("vitrine-voltar").click();
      await expect(page.getByTestId("vitrine-tela-cheia")).toHaveCount(0);

      // 6. Contraste (3:1) nas áreas novas, no tema atual
      for (const sel of ['[data-testid="pax-member-recomendacoes"]', '[data-testid="pax-member-clinicas"]', '[data-testid="pax-member-pedidos-clinica"]']) {
        expect(await contrasteBaixo(page, sel, fundo), `contraste ${sel} (${tema})`).toEqual([]);
      }
      // 7. Nada foi gravado
      expect(gravacoes, "a leitura não pode gravar nada").toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- PARTE 1b: aba "Vitrine PAX Member" no cadastro da empresa (somente leitura)
// O cadastro de empresas é tela de equipe e só existe no tema claro (o escuro é das telas do cliente), por isso aqui só há computador e celular no claro.
for (const [nome, largura, altura] of [["computador", 1366, 900], ["celular", 402, 874]] as const) {
  for (const tema of ["light"] as const) {
    test(`cadastro da empresa, aba Vitrine PAX Member, ${nome}, tema claro: campos = servidor, módulo só o dono liga, legível, nada gravado`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      const sessao = await (await fetch(`${API}/collaborator/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN, password: process.env.PAXTER_OPERATOR_PASSWORD }) })).json() as { token: string; professional: unknown };
      const vit = await colab<{ moduloAtivo: boolean; publicada: boolean; chamada: string; diferencial: string; destaques: string[]; podeAlterarModulo: boolean }>("GET", `/pax-member/vitrine/${ESTEVES}`);
      expect(vit.chamada.length).toBeGreaterThan(5);
      await esconderAvisoDev(page);
      await page.addInitScript(([x, t]) => { localStorage.setItem("padcom_collab_token", (x as { token: string }).token); localStorage.setItem("padcom_collab_prof", JSON.stringify((x as { professional: unknown }).professional)); localStorage.setItem("paxter.theme", t as string); }, [sessao, tema] as const);
      const gravacoes: string[] = [];
      await page.route("**/api/**", (r) => { const q = r.request(); if (q.method() !== "GET" && !q.url().includes("/collaborator/")) { gravacoes.push(`${q.method()} ${new URL(q.url()).pathname}`); return r.abort("blockedbyclient"); } return r.fallback(); });
      // A tela de empresas pede, para CADA empresa da lista (141), os responsáveis e o símbolo: cerca de 280 chamadas ao abrir, acima do limite do servidor (200 por minuto).
      // Isso é anterior à vitrine e não é o que este teste mede; sem estas duas famílias a cota sobra para a vitrine.
      await page.route(/\/api\/(ceo\/empresas\/\d+\/responsaveis|paxmed-2b\/empresas-simbolos\/\d+)/, (r) => r.abort("blockedbyclient"));
      await page.goto(`/cadastros/empresas?empresa=${ESTEVES}&aba=vitrine-pax-member`);
      const aba = page.getByTestId("vitrine-aba");
      await expect(aba).toBeVisible({ timeout: 60_000 });
      await expect(aba.getByTestId("vitrine-chamada-campo")).toHaveValue(vit.chamada, { timeout: 30_000 });
      await expect(aba.getByTestId("vitrine-diferencial-campo")).toHaveValue(vit.diferencial);
      await expect(aba.getByTestId("vitrine-destaques-campo")).toHaveValue(vit.destaques.join("\n"));
      await expect(aba.getByTestId("vitrine-modulo-ligado")).toHaveAttribute("aria-pressed", String(vit.moduloAtivo));
      await expect(aba.getByTestId("vitrine-modulo-desligado")).toHaveAttribute("aria-pressed", String(!vit.moduloAtivo));
      await expect(aba.getByTestId("vitrine-publicada-ligado")).toHaveAttribute("aria-pressed", String(vit.publicada));
      expect(vit.podeAlterarModulo, "o operador do teste é o dono da plataforma").toBe(true);
      await expect(aba.getByTestId("vitrine-modulo-ligado")).toBeEnabled();
      await expect(aba.getByTestId("vitrine-modulo-aviso")).toContainText("titular da plataforma");
      await expect(aba.getByTestId("vitrine-salvar")).toBeDisabled(); // nada mudou: não há o que salvar
      await expect(aba.getByTestId("vitrine-nota-atual")).toBeVisible();
      // digitar habilita salvar e valida na hora; sem salvar nada
      await aba.getByTestId("vitrine-chamada-campo").fill("");
      await expect(aba.getByTestId("vitrine-salvar")).toBeDisabled(); // publicada exige chamada
      await expect(aba.getByTestId("vitrine-mensagem")).not.toHaveText("");
      await page.screenshot({ path: `${SAIDA}/aba-vitrine-empresa-${nome}-${tema}.png` });
      expect(await contrasteBaixo(page, '[data-testid="vitrine-aba"]', [255, 255, 255]), `contraste da aba (${tema})`).toEqual([]);
      expect(gravacoes, "só leitura").toEqual([]);
    });
  }
}

// PARTE 1c: grava pela aba (liga/desliga o módulo e salva o conteúdo) e SEMPRE devolve a clínica ao estado de partida
for (const [nome, largura, altura, tema] of [["computador", 1366, 900, "light"], ["celular", 402, 874, "light"]] as const) {
  test(`cadastro da empresa, aba Vitrine PAX Member, ${nome}, tema claro: dono liga e desliga o módulo sem apagar nada e salva o conteúdo (tudo revertido)`, async ({ page }) => {
    type V = { moduloAtivo: boolean; publicada: boolean; chamada: string; diferencial: string; sobre: string; destaques: string[] };
    const inicio = await colab<V>("GET", `/pax-member/vitrine/${ESTEVES}`);
    const restaurar = async () => {
      await colab("PUT", `/pax-member/vitrine/${ESTEVES}`, { chamada: inicio.chamada, diferencial: inicio.diferencial, sobre: inicio.sobre, destaques: inicio.destaques, publicada: inicio.publicada });
      await colab("PUT", `/pax-member/vitrine/${ESTEVES}/modulo`, { ativo: inicio.moduloAtivo });
    };
    try {
      expect(inicio.moduloAtivo && inicio.publicada, "partida: Esteves com módulo ligado e vitrine publicada").toBe(true);
      expect((await recs(SINTETICO)).recomendacoes.map((r) => r.empresaId), "partida: sintético já recebe a recomendação").toContain(ESTEVES);
      const sessao = await (await fetch(`${API}/collaborator/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN, password: process.env.PAXTER_OPERATOR_PASSWORD }) })).json() as { token: string; professional: unknown };
      await page.setViewportSize({ width: largura, height: altura });
      await esconderAvisoDev(page);
      await page.addInitScript(([x, t]) => { localStorage.setItem("padcom_collab_token", (x as { token: string }).token); localStorage.setItem("padcom_collab_prof", JSON.stringify((x as { professional: unknown }).professional)); localStorage.setItem("paxter.theme", t as string); }, [sessao, tema] as const);
      await page.route(/\/api\/(ceo\/empresas\/\d+\/responsaveis|paxmed-2b\/empresas-simbolos\/\d+)/, (r) => r.abort("blockedbyclient"));
      await page.goto(`/cadastros/empresas?empresa=${ESTEVES}&aba=vitrine-pax-member`);
      const aba = page.getByTestId("vitrine-aba");
      await expect(aba.getByTestId("vitrine-chamada-campo")).toHaveValue(inicio.chamada, { timeout: 60_000 });
      const salvar = aba.getByTestId("vitrine-salvar");

      // 1. DESLIGAR o módulo pela tela: o servidor desliga, nada do conteúdo some, a clínica sai das recomendações
      await aba.getByTestId("vitrine-modulo-desligado").click();
      await expect(aba.getByTestId("vitrine-mensagem")).toContainText("Módulo desligado. O conteúdo foi preservado.", { timeout: 20_000 });
      await expect(aba.getByTestId("vitrine-modulo-desligado")).toHaveAttribute("aria-pressed", "true");
      await expect(aba.getByTestId("vitrine-aparece")).toHaveAttribute("data-aparece", "false");
      await expect(aba.getByTestId("vitrine-pendencias")).toContainText("módulo ainda não foi ligado");
      const apos = await colab<V>("GET", `/pax-member/vitrine/${ESTEVES}`);
      expect(apos.moduloAtivo).toBe(false);
      expect({ c: apos.chamada, d: apos.diferencial, s: apos.sobre, x: apos.destaques, p: apos.publicada }).toEqual({ c: inicio.chamada, d: inicio.diferencial, s: inicio.sobre, x: inicio.destaques, p: inicio.publicada });
      expect((await recs(SINTETICO)).recomendacoes.map((r) => r.empresaId)).not.toContain(ESTEVES);
      await page.screenshot({ path: `${SAIDA}/aba-vitrine-modulo-desligado-${nome}-${tema}.png` });

      // 2. LIGAR de novo: volta a aparecer
      await aba.getByTestId("vitrine-modulo-ligado").click();
      await expect(aba.getByTestId("vitrine-mensagem")).toContainText("Módulo ligado.", { timeout: 20_000 });
      await expect(aba.getByTestId("vitrine-aparece")).toHaveAttribute("data-aparece", "true");
      expect((await recs(SINTETICO)).recomendacoes.map((r) => r.empresaId)).toContain(ESTEVES);

      // 3. SALVAR conteúdo: o botão só liga quando algo mudou; o servidor guarda; a tela mostra "Vitrine salva."
      const marca = `${inicio.sobre} (teste de tela ${nome})`.trim();
      await aba.getByTestId("vitrine-sobre-campo").fill(marca);
      await expect(salvar).toBeEnabled();
      await salvar.click();
      await expect(aba.getByTestId("vitrine-mensagem")).toContainText("Vitrine salva.", { timeout: 20_000 });
      expect((await colab<V>("GET", `/pax-member/vitrine/${ESTEVES}`)).sobre).toBe(marca);
      await expect(salvar).toBeDisabled(); // salvo: nada pendente
      // a tela cheia que o cliente vê já traz o texto novo
      expect((await chamar<{ sobre: string }>(SINTETICO, "GET", `/area-paciente/pax-member/vitrine/${ESTEVES}`)).sobre).toBe(marca);

      // 4. Texto longo demais é barrado na própria tela, antes de enviar
      await aba.getByTestId("vitrine-chamada-campo").fill("x".repeat(130));
      await expect(salvar).toBeDisabled();
      await expect(aba.getByTestId("vitrine-mensagem")).toContainText("até 120 caracteres");
      expect((await colab<V>("GET", `/pax-member/vitrine/${ESTEVES}`)).chamada, "nada foi enviado").toBe(inicio.chamada);
    } finally { await restaurar(); }
    const fim = await colab<V>("GET", `/pax-member/vitrine/${ESTEVES}`);
    expect(fim, "a clínica voltou ao estado de partida").toMatchObject({ moduloAtivo: inicio.moduloAtivo, publicada: inicio.publicada, chamada: inicio.chamada, diferencial: inicio.diferencial, sobre: inicio.sobre, destaques: inicio.destaques });
  });
}

// ---------------------------------------------------------------- PARTE 2: fluxo completo, cliente sintético, reversível
async function contextoTitular(browser: Browser, largura: number, altura: number) {
  return browser.newContext({ baseURL: process.env.PADCOM_BASE_URL || "http://localhost:18148", viewport: { width: largura, height: altura } });
}
const ativoEm = (emp: number) => psql(`SELECT count(*) FROM pax_member_vinculos WHERE client_id=${SINTETICO} AND empresa_id=${emp} AND estado='ativo'`) === "1";
const pendentes = () => Number(psql(`SELECT count(*) FROM pax_member_pedidos_clinica WHERE client_id=${SINTETICO} AND estado='pendente'`));

test("fluxo completo: recepção pede por CPF, titular aceita, a clínica aparece sozinha e ele a avalia (tudo reversível)", async ({ browser, page }) => {
  const cpf = psql(`SELECT regexp_replace(cpf,'[^0-9]','','g') FROM clients WHERE id=${SINTETICO}`);
  const [ano, mes, dia] = psql(`SELECT birth_date FROM clients WHERE id=${SINTETICO}`).slice(0, 10).split("-");
  const nasc = `${dia}/${mes}/${ano}`;
  const notaDe = async (emp: number) => (await chamar<Vit>(DAYANA, "GET", `/area-paciente/pax-member/vitrine/${emp}`)).nota;
  const sessaoColab = await (await fetch(`${API}/collaborator/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: process.env.PAXTER_OPERATOR_LOGIN_RETRY || process.env.PAXTER_OPERATOR_LOGIN, password: process.env.PAXTER_OPERATOR_PASSWORD }) })).json() as { token: string; professional: unknown };

  // 0. Partida limpa (restos de uma execução interrompida voltam ao estado base; nada é apagado)
  if (ativoEm(ESTEVES)) await chamar(SINTETICO, "POST", "/area-paciente/pax-member/revogar", { alvo: "vinculo", empresaId: ESTEVES });
  if (pendentes() > 0) for (const p of (await colab<{ pedidos: { id: number; estado: string }[] }>("GET", `/pax-member/recepcao/vinculo-clinica?empresaId=${PADUA}`)).pedidos.filter((x) => x.estado === "pendente")) await colab("POST", `/pax-member/recepcao/vinculo-clinica/${p.id}/cancelar`, {}, [200, 404]);
  expect(ativoEm(ESTEVES)).toBe(false);
  expect(ativoEm(PADUA)).toBe(true);
  const notaAntes = await notaDe(ESTEVES);
  const antesRec = (await recs(SINTETICO)).recomendacoes.map((r) => r.empresaId);
  expect(antesRec).toContain(ESTEVES);

  let titular: Awaited<ReturnType<typeof contextoTitular>> | null = null;
  try {
    // 1. RECEPÇÃO (computador, sessão de colaborador): Pádua pede o vínculo de quem já era membro e teve o vínculo com ela revogado
    await chamar(SINTETICO, "POST", "/area-paciente/pax-member/revogar", { alvo: "vinculo", empresaId: PADUA });
    expect(ativoEm(PADUA)).toBe(false);
    await page.setViewportSize({ width: 1366, height: 900 });
    await esconderAvisoDev(page);
    await page.addInitScript((s) => { localStorage.setItem("padcom_collab_token", s.token); localStorage.setItem("padcom_collab_prof", JSON.stringify(s.professional)); localStorage.setItem("paxter.theme", "light"); }, sessaoColab);
    await page.goto("/pax-member/recepcao");
    const form = page.getByTestId("vincular-membro-clinica");
    await expect(form.getByTestId("vincular-clinica-nome")).toContainText("Instituto Pádua", { timeout: 40_000 });
    await expect(form.getByTestId("vincular-enviar")).toBeDisabled(); // sem CPF e nascimento não envia
    // anti-enumeração: CPF inexistente e nascimento errado recebem a MESMA resposta (e a mesma mensagem na tela)
    const enviar = async () => {
      const [resp] = await Promise.all([page.waitForResponse((x) => x.url().includes("/pax-member/recepcao/vinculo-clinica") && x.request().method() === "POST"), form.getByTestId("vincular-enviar").click()]);
      await expect(form.getByTestId("vincular-enviar")).not.toHaveText("Enviando…", { timeout: 20_000 }); // (depois do sucesso os campos limpam e o botão volta a ficar desligado: isso é o esperado)
      return resp.status();
    };
    await form.getByTestId("vincular-cpf").fill("52998224725"); await form.getByTestId("vincular-nascimento").fill("01/01/1980");
    expect(await enviar()).toBe(403);
    const msgInexistente = limpo(await form.getByTestId("vincular-mensagem").textContent());
    expect(msgInexistente).toBe("Não foi possível reconhecer como PAX Member nesta consulta."); // é a recusa do motor, não outro 403 qualquer (ex.: origem)
    await form.getByTestId("vincular-cpf").fill(cpf); await form.getByTestId("vincular-nascimento").fill("01/01/1999");
    expect(await enviar()).toBe(403);
    expect(limpo(await form.getByTestId("vincular-mensagem").textContent())).toBe(msgInexistente);
    expect(msgInexistente).not.toMatch(/n[ãa]o [ée] membro|n[ãa]o existe|nascimento/i);
    // pedido certo
    await form.getByTestId("vincular-nascimento").fill(nasc);
    await form.getByTestId("vincular-finalidade").fill("Teste do fluxo de vínculo pela recepção");
    expect(await enviar()).toBe(201);
    await expect(form.getByTestId("vincular-mensagem")).toContainText("Pedido enviado", { timeout: 20_000 });
    const linhaPendente = form.getByTestId("vincular-pedido").first();
    await expect(linhaPendente).toHaveAttribute("data-estado", "pendente");
    await expect(form.getByTestId("vincular-cpf")).toHaveValue(""); // campos limpos depois do envio
    await page.screenshot({ path: `${SAIDA}/recepcao-pedido-pendente-computador.png` });
    expect(pendentes()).toBe(1);
    expect(Number(psql(`SELECT count(*) FROM pax_member_outbox WHERE tipo='pedido_vinculo_clinica' AND estado='NAO_ENVIADA_DEV'`))).toBeGreaterThan(0); // nada foi enviado de verdade

    // 2. TITULAR (celular, tema escuro): vê o pedido, confere contraste, e aceita no tema claro
    titular = await contextoTitular(browser, 402, 874);
    const t = await titular.newPage();
    let rec = await abrirArea(t, SINTETICO, "dark", { escrita: true });
    const pedido = t.getByTestId("pax-member-pedidos-clinica").locator(`[data-testid="pedido-clinica"][data-empresa-id="${PADUA}"]`);
    await expect(pedido).toBeVisible({ timeout: 30_000 });
    await expect(pedido.getByTestId("pedido-clinica-nome")).toHaveText("Instituto Pádua");
    expect(await contrasteBaixo(t, '[data-testid="pax-member-pedidos-clinica"]', [11, 30, 58]), "contraste do pedido (escuro)").toEqual([]);
    await pedido.screenshot({ path: `${SAIDA}/pedido-clinica-celular-escuro.png` });
    await t.evaluate(() => localStorage.setItem("e2e.tema", "light")); await t.reload();
    await t.locator("nav").getByRole("button", { name: "PAXCARE", exact: true }).click({ timeout: 60_000 });
    const pedidoClaro = t.getByTestId("pax-member-pedidos-clinica").locator(`[data-testid="pedido-clinica"][data-empresa-id="${PADUA}"]`);
    await expect(pedidoClaro).toBeVisible({ timeout: 30_000 });
    expect(await contrasteBaixo(t, '[data-testid="pax-member-pedidos-clinica"]', [255, 255, 255]), "contraste do pedido (claro)").toEqual([]);
    // Lei do Lugar Fixo: dois botões lado a lado, mesma altura e largura, sempre nos mesmos lugares
    const bAceitar = (await pedidoClaro.getByTestId("pedido-aceitar").boundingBox())!; const bRecusar = (await pedidoClaro.getByTestId("pedido-recusar").boundingBox())!;
    expect(Math.abs(bAceitar.width - bRecusar.width)).toBeLessThanOrEqual(1); expect(Math.abs(bAceitar.y - bRecusar.y)).toBeLessThanOrEqual(1); expect(bAceitar.x).toBeGreaterThan(bRecusar.x);
    await pedidoClaro.screenshot({ path: `${SAIDA}/pedido-clinica-celular-claro.png` });
    await pedidoClaro.getByTestId("pedido-aceitar").click();
    await expect(t.getByTestId("pedidos-mensagem")).toContainText("agora aparece entre as suas clínicas", { timeout: 20_000 });
    await expect(t.getByTestId("pax-member-pedidos-clinica").getByTestId("pedido-clinica")).toHaveCount(0);
    expect(ativoEm(PADUA)).toBe(true); expect(pendentes()).toBe(0);
    // A recepção enxerga o resultado
    await page.reload();
    await expect(page.getByTestId("vincular-pedido").first()).toHaveAttribute("data-estado", "aceito", { timeout: 30_000 });
    await page.screenshot({ path: `${SAIDA}/recepcao-pedido-aceito-computador.png` });

    // 3. Segunda clínica (Odontologia Esteves): a recepção do dono pede pela rota real; o titular aceita e a clínica aparece SOZINHA
    await colab("POST", "/pax-member/recepcao/vinculo-clinica", { cpf, nascimento: nasc, empresaId: ESTEVES, finalidade: "Teste do fluxo de vínculo da segunda clínica" }, [201]);
    await t.reload();
    await t.locator("nav").getByRole("button", { name: "PAXCARE", exact: true }).click({ timeout: 60_000 });
    rec = t.getByTestId("pax-member-recomendacoes");
    const meu = t.getByTestId("pax-member-clinicas");
    await expect(meu.getByTestId("resumo")).toBeVisible({ timeout: 40_000 });
    await expect(meu.locator(`[data-testid="minha-linha"][data-empresa-id="${ESTEVES}"]`)).toHaveCount(0);
    await rec.getByTestId("filtro-categoria").selectOption("odontologia");
    await mostrarTodas(rec);
    expect(await idsDe(rec)).toContain(ESTEVES); // antes de aceitar, a clínica é recomendação
    await limpar(rec);
    const totalAntes = (await recs(SINTETICO)).total;
    const pedido2 = t.getByTestId("pax-member-pedidos-clinica").locator(`[data-testid="pedido-clinica"][data-empresa-id="${ESTEVES}"]`);
    await expect(pedido2).toBeVisible({ timeout: 30_000 });
    await expect(pedido2.getByTestId("pedido-clinica-nome")).toHaveText("Odontologia Esteves");
    await pedido2.getByTestId("pedido-aceitar").click();
    // sem recarregar a tela: aparece em "Onde sou cliente", dentro da categoria Odontologia, e some das recomendações
    const minha = meu.locator(`[data-testid="minha-categoria"][data-categoria="odontologia"] [data-testid="minha-linha"][data-empresa-id="${ESTEVES}"]`);
    await expect(minha).toBeVisible({ timeout: 30_000 });
    await expect(minha).toContainText("Odontologia Esteves");
    await expect(rec.getByTestId("recomendacao-contagem")).toContainText(String(totalAntes - 1), { timeout: 30_000 });
    await mostrarTodas(rec);
    expect(await idsDe(rec)).not.toContain(ESTEVES);
    expect((await recs(SINTETICO)).total).toBe(totalAntes - 1);
    await meu.screenshot({ path: `${SAIDA}/minhas-apos-aceite-celular.png` });

    // 4. Avaliar: atendimento e qualidade; a nota pública da clínica muda; nome do avaliador nunca aparece
    await minha.getByTestId("minha-avaliar").click();
    const janela = t.getByTestId("avaliar-clinica");
    await expect(janela).toBeVisible();
    await expect(janela.getByTestId("avaliar-salvar")).toBeDisabled(); // sem nota não salva
    await janela.getByTestId("nota-atendimento-5").click();
    await janela.getByTestId("nota-qualidade-4").click();
    await janela.getByTestId("avaliar-comentario").fill("Avaliação de teste automatizado (cliente sintético).");
    expect(await contrasteBaixo(t, '[data-testid="avaliar-clinica"]', [255, 255, 255]), "contraste da janela de avaliar").toEqual([]);
    await janela.screenshot({ path: `${SAIDA}/avaliar-celular-claro.png` });
    await janela.getByTestId("avaliar-salvar").click();
    await expect(janela.getByTestId("avaliar-mensagem")).not.toHaveText("", { timeout: 20_000 });
    const minhaApi = await chamar<{ podeAvaliar: boolean; minha: { atendimento: number; qualidade: number; comentario: string } | null; nota: Nota }>(SINTETICO, "GET", `/area-paciente/pax-member/clinicas/${ESTEVES}/avaliacao`);
    expect(minhaApi.podeAvaliar).toBe(true);
    expect(minhaApi.minha).toMatchObject({ atendimento: 5, qualidade: 4 });
    const notaDepois = await notaDe(ESTEVES);
    expect(notaDepois.total).toBe(notaAntes.total + 1);
    const vitrine = await chamar<Vit>(DAYANA, "GET", `/area-paciente/pax-member/vitrine/${ESTEVES}`);
    expect(vitrine.avaliacoes.some((a) => a.comentario.includes("teste automatizado"))).toBe(true);
    expect(JSON.stringify(vitrine)).not.toMatch(/TESTE SINTETICO|clientId|client_id/i);
    await janela.getByTestId("avaliar-fechar").click();
    await expect(janela).toHaveCount(0);
    resultado["fluxo"] = { notaAntes, notaDepois };
  } finally {
    // 5. Volta ao estado de partida (nada é apagado): avaliação desativada, vínculo da 2ª clínica revogado, vínculo com o Pádua ativo
    psql(`UPDATE empresa_avaliacoes SET ativa=false WHERE client_id=${SINTETICO} AND ativa`);
    if (ativoEm(ESTEVES)) await chamar(SINTETICO, "POST", "/area-paciente/pax-member/revogar", { alvo: "vinculo", empresaId: ESTEVES });
    if (!ativoEm(PADUA)) {
      try {
        const p = await colab<{ pedidoId: number }>("POST", "/pax-member/recepcao/vinculo-clinica", { cpf, nascimento: nasc, empresaId: PADUA }, [201]);
        await chamar(SINTETICO, "POST", `/area-paciente/pax-member/pedidos-clinica/${p.pedidoId}/decidir`, { decisao: "SIM" });
      } catch (e) { console.error("Não consegui restaurar o vínculo do cliente sintético com o Pádua:", (e as Error).message); }
    }
    await titular?.close();
  }
  expect(ativoEm(PADUA)).toBe(true);
  expect(ativoEm(ESTEVES)).toBe(false);
  expect(pendentes()).toBe(0);
  expect((await notaDe(ESTEVES)).total).toBe(notaAntes.total);
});
