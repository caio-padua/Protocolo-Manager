// Gera as artes de marca por categoria a partir de artifacts/padcom/src/lib/marca-categoria-config.json.
// Uso (na raiz do workspace, com o preview do padcom rodando na porta 80):
//   CHROMIUM_PATH=<caminho do chromium> node scripts/marca-categoria/gerar.mjs [slug ...]
// Renderiza no proprio gerador Fonte Pax (mesma regra do P, mesmo acabamento) e compoe com compor.py.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const cfg = JSON.parse(readFileSync("artifacts/padcom/src/lib/marca-categoria-config.json", "utf8"));
const alvo = process.argv.slice(2);
const base = process.env.BASE_URL ?? "http://localhost:80";
const tmp = "/tmp/marca-categoria";
mkdirSync(tmp, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });

async function canvasPng(prefixo, complemento, arquivo) {
  const q = new URLSearchParams({ modo: "composta", prefixo, complemento, acabamento: cfg.padrao.acabamento, fundo: "transparente", altura: String(cfg.padrao.alturaGerador) });
  await page.goto(`${base}/font-packs?${q}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(4500);
  const url = await page.evaluate(() => document.querySelector("main canvas")?.toDataURL("image/png") ?? "");
  if (!url) throw new Error("canvas nao encontrado");
  writeFileSync(arquivo, Buffer.from(url.split(",")[1], "base64"));
}

for (const [slug, c] of Object.entries(cfg.categorias)) {
  if (!c.complemento) continue;
  if (alvo.length && !alvo.includes(slug)) continue;
  await canvasPng(cfg.padrao.prefixo, c.complemento, `${tmp}/${slug}-comb.png`);
  await canvasPng(cfg.padrao.prefixo, "", `${tmp}/${slug}-pax.png`);
  execFileSync("python3", ["scripts/marca-categoria/compor.py", slug, `${tmp}/${slug}-comb.png`, `${tmp}/${slug}-pax.png`], { stdio: "inherit" });
}
await browser.close();
