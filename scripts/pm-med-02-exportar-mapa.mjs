// Exporta a fonte canônica do Mapa PAX para docs/arquitetura/pax-mapa.v1.json (uso: node scripts/pm-med-02-exportar-mapa.mjs [--verificar]).
import { execFileSync } from "node:child_process"; import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
const cod = `import { MAPA_PAX, validarMapa } from "./src/lib/pax-mapa/fonte.ts"; const e = validarMapa(MAPA_PAX); if (e.length) { console.error(e.join("\\n")); process.exit(2); } console.log(JSON.stringify(MAPA_PAX, null, 2));`;
const json = execFileSync("pnpm", ["exec", "tsx", "-e", cod], { encoding: "utf8", cwd: "artifacts/api-server" }).trim();
const alvo = "docs/arquitetura/pax-mapa.v1.json";
if (process.argv.includes("--verificar")) { const atual = readFileSync(alvo, "utf8").trim(); if (atual !== json) { console.error("pax-mapa.v1.json fora de sincronia com a fonte"); process.exit(1); } console.log("sincronizado"); }
else { mkdirSync("docs/arquitetura", { recursive: true }); writeFileSync(alvo, json + "\n"); console.log("exportado", alvo); }
