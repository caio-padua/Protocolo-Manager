// "Print" da vistoria: vista de cima das duas arcadas reais, cada dente numa cor, número FDI no centro e linha média. Saída PRIVADA (fora do Git).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../lib/odonto/odonto-servico";
import { lerStlBinario } from "../lib/odonto/segmentacao-arcada";
import { separarArcadaMotor } from "../lib/odonto-ia/separador-motor-dresteves";
const D: Record<string, string[]> = { "0": ["111", "101", "101", "101", "111"], "1": ["010", "110", "010", "010", "111"], "2": ["111", "001", "111", "100", "111"], "3": ["111", "001", "111", "001", "111"], "4": ["101", "101", "111", "001", "001"], "5": ["111", "100", "111", "001", "111"], "6": ["111", "100", "111", "101", "111"], "7": ["111", "001", "010", "010", "010"], "8": ["111", "101", "111", "101", "111"], "9": ["111", "101", "111", "001", "111"] };
const exec = (q: any) => (db as any).execute(q);
const PAL: Array<[number, number, number]> = [[230, 90, 90], [240, 160, 60], [220, 200, 60], [120, 200, 90], [70, 190, 170], [70, 150, 230], [130, 110, 230], [210, 100, 200]];
const ESC = 7, MM = 0.2; // pixels por mm = 1/MM
const L = 1000, A = 1000;
const png = new PNG({ width: L * 2, height: A + 60 }); png.data.fill(255);
const px = (x: number, y: number, c: [number, number, number]) => { if (x < 0 || y < 0 || x >= png.width || y >= png.height) return; const i = (y * png.width + x) * 4; png.data[i] = c[0]; png.data[i + 1] = c[1]; png.data[i + 2] = c[2]; png.data[i + 3] = 255; };
const dig = (t: string, x: number, y: number, c: [number, number, number]) => { for (let k = 0; k < t.length; k++) { const g = D[t[k]!]!; for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r]![q] === "1") for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) px(x + (k * 4 + q) * 3 + a, y + r * 3 + b, c); } };
for (const [k, exame, arcada] of [[0, 5, "superior"], [1, 6, "inferior"]] as const) {
  const f = await lerArquivoExame(exec, armazenamentoPadrao(), 5, exame), mal = lerStlBinario(f.bytes), m = separarArcadaMotor(mal, arcada), p = mal.pos;
  let sx = 0, sy = 0; for (let i = 0; i < mal.n; i++) { sx += p[i * 9]!; sy += p[i * 9 + 1]!; } sx /= mal.n; sy /= mal.n;
  const X = (x: number) => Math.round(k * L + L / 2 + (x - sx) / MM), Y = (y: number) => Math.round(A / 2 + 30 - (y - sy) / MM * (arcada === "superior" ? 1 : 1));
  const cor = new Map(m.dentes.map((d, i) => [i + 1, PAL[(d.fdiProvisorio % 10) % PAL.length]!] as const));
  for (let i = 0; i < mal.n; i++) { const t = m.dentePorTriangulo[i]!; const c: [number, number, number] = t ? cor.get(t)! : [215, 215, 215]; for (let v = 0; v < 3; v++) { const x = X(p[i * 9 + v * 3]!), y = Y(p[i * 9 + v * 3 + 1]!); px(x, y, c); px(x + 1, y, c); } }
  const sim = m.conferencias.simetria; const lm = X(sim.linhaMediaXmm ?? 0);
  for (let y = 40; y < A; y += 2) px(lm, y, [0, 0, 0]);
  const sitios = new Map<number, [number, number]>(); for (const d of m.dentes) { const ids = d.indicesTriangulos; let cx = 0, cy = 0; for (const i of ids) { cx += (p[i * 9]! + p[i * 9 + 3]! + p[i * 9 + 6]!) / 3; cy += (p[i * 9 + 1]! + p[i * 9 + 4]! + p[i * 9 + 7]!) / 3; } sitios.set(d.fdiProvisorio, [cx / ids.length, cy / ids.length]); }
  for (const [fdi, [cx, cy]] of sitios) dig(String(fdi), X(cx) - 12, Y(cy) - 7, [0, 0, 0]);
  dig(arcada === "superior" ? "1" : "2", k * L + 20, 8, [0, 0, 0]);
  void ESC;
}
const out = path.resolve(process.cwd(), "../../generated-artifacts/odonto-motor/print-vistoria-513c887.png"); mkdirSync(path.dirname(out), { recursive: true }); writeFileSync(out, PNG.sync.write(png)); console.log("OK", out); process.exit(0);
