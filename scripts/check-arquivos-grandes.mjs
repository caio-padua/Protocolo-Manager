#!/usr/bin/env node
// Pre-commit: rejeita arquivo adicionado/modificado > 500 KB que nao esteja em
// scripts/arquivos-grandes-permitidos.txt. Detalhes: docs/PROPOSTA-ENCOLHER-HISTORICO-GIT.md
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const LIMITE = 500 * 1024;
const root = execFileSync("git", ["rev-parse", "--show-toplevel"]).toString().trim();
const lista = `${root}/scripts/arquivos-grandes-permitidos.txt`;
const permitidos = new Set(
  existsSync(lista)
    ? readFileSync(lista, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    : [],
);

const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=AM", "-z"], { cwd: root })
  .toString().split("\0").filter(Boolean);

const grandes = [];
for (const f of staged) {
  if (permitidos.has(f)) continue;
  try {
    const tam = Number(execFileSync("git", ["cat-file", "-s", `:${f}`], { cwd: root }).toString());
    if (tam > LIMITE) grandes.push([f, tam]);
  } catch { /* submodulo ou removido */ }
}

if (grandes.length) {
  console.error("\nCOMMIT BLOQUEADO: arquivo(s) acima de 500 KB:");
  for (const [f, t] of grandes) console.error(`  - ${f} (${(t / 1024).toFixed(0)} KB)`);
  console.error("\nSe for realmente necessario, adicione o caminho em scripts/arquivos-grandes-permitidos.txt");
  console.error("(uma linha por arquivo) e faca o commit de novo. Caso contrario: git reset HEAD <arquivo>.\n");
  process.exit(1);
}
