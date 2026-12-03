/**
 * Lei do Contraste Escuro (skill-layout-paxter): em TODAS as abas do PaxCare no tema escuro,
 * nenhum texto visivel pode ficar com contraste menor que 3:1 sobre o fundo real.
 * API simulada com dados SINTETICOS; sites embutidos (iframe) nao sao medidos.
 */
import { test, expect, type Page } from "@playwright/test";

const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const URL_AREA = "/area";
const ABAS = [
  "INÍCIO", "PROTOCOLOS", "AGENDA", "DOCUMENTOS", "UPLOAD EXAMES", "EVOLUÇÃO", "MEU PULSO", "MINHAS FOTOS",
  "MINHA CATEGORIA", "GRUPO VIP", "COMUNICAÇÃO", "PAXCARE", "PAXSTORE", "PAXHOME", "PAXPRICE", "PREMIUM", "MEU PLANO / CONTA",
];

async function contrasteBaixo(page: Page) {
  return page.evaluate(() => {
    const parse = (c: string): [number, number, number, number] | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const fundoDe = (el: Element): number[] => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        const img = cs.backgroundImage;
        if (img && img !== "none" && img.includes("gradient")) {
          const cores = (img.match(/rgba?\([^)]+\)/g) ?? []).map(parse).filter((x): x is [number, number, number, number] => !!x && x[3] > 0.5);
          if (cores.length) {
            const t = cores.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]);
            return t.map((v) => v / cores.length);
          }
        }
        const bg = parse(cs.backgroundColor);
        if (bg && bg[3] > 0.5) return bg.slice(0, 3);
      }
      return [11, 30, 58];
    };
    const ruins: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const txt = (n.textContent ?? "").trim();
      const el = n.parentElement;
      if (!txt || !el || el.closest("script,style,iframe,svg,option")) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
      const fg = parse(cs.color);
      if (!fg) continue;
      const b = fundoDe(el);
      const l1 = lum(fg), l2 = lum(b);
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      if (ratio < 3) ruins.push(`${ratio.toFixed(2)} | "${txt.slice(0, 40)}" | <${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 70)}">`);
    }
    return Array.from(new Set(ruins)).slice(0, 15);
  });
}

test.use({ viewport: { width: 1280, height: 800 } });

test("PaxCare escuro: nenhuma aba tem texto ilegivel", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("paxter.theme", "dark");
    window.localStorage.setItem("paxcare.area.sessao.v1", "cookie");
  });
  await page.route("**/api/area-paciente/**", (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u.endsWith("/resumo")) return r.fulfill(json({ client: { name: "Maria Sintética" }, protocolsCount: 0, activeProtocolsCount: 0, totalSessions: 0, completedSessions: 0, nextSession: null }));
    if (u.endsWith("/documentos")) return r.fulfill(json({ ras: [], protocols: [], receitas: [], exames: [], laudos: [], outros: [], documents: [], files: [] }));
    if (u.endsWith("/financeiro")) return r.fulfill(json({ totalPago: 0, totalPendente: 0, payments: [] }));
    if (u.includes("/exames") || u.includes("evolucao")) return r.fulfill(json({ analytes: [], columns: [], exams: [], labs: [], items: [] }));
    return r.fulfill(json([]));
  });
  await page.route("**/api/area-paciente/sessao/renovar", (r) => r.fulfill(json({ id: 10, name: "Maria Sintética", cpf: null, token: "fake" })));
  await page.route("**/api/area-paciente/pre-cadastro", (r) => r.fulfill(json({ exigido: false, completo: true, pendentes: [], valores: {} })));
  await page.route("**/api/paxcare/vitrine/formulas", (r) => r.fulfill(json({ formulas: [{ id: 1, name: "FÓRMULA TESTE", ativos: "Ativo A 10mg", posologia: "1 por dia", via: "Oral", categoria: null, usos: 0 }] })));
  const falhas: string[] = [];
  const quebradas: string[] = [];
  for (const aba of ABAS) {
    const erros: string[] = [];
    const ouvir = (e: Error) => erros.push(e.message.slice(0, 100));
    page.on("pageerror", ouvir);
    await page.goto(URL_AREA);
    await expect(page.locator("nav").getByRole("button", { name: /PAXCARE/ })).toBeVisible({ timeout: 20000 });
    await page.evaluate((nome) => {
      const b = Array.from(document.querySelectorAll("nav button")).find((x) => (x.textContent ?? "").trim().toUpperCase().includes(nome));
      (b as HTMLButtonElement | undefined)?.click();
    }, aba);
    await page.waitForTimeout(900);
    page.off("pageerror", ouvir);
    if (erros.length) quebradas.push(`${aba}: ${erros[0]}`);
    const r = await contrasteBaixo(page);
    if (r.length) falhas.push(`ABA ${aba}:\n  ${r.join("\n  ")}`);
  }
  test.info().annotations.push({ type: "abas com erro de dados simulados (nao e contraste)", description: quebradas.join(" | ") });
  expect(falhas, falhas.join("\n")).toEqual([]);
});
