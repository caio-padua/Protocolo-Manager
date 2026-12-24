/**
 * Marcação dos dentes 11 e 21 na arcada superior REAL do Dr. Caio (ficha 1924, empresa 5, DEV), 24/12/2026.
 * O separador automático (segmentacao-arcada.ts) juntou os 6 dentes anteriores num bloco só; aqui os cortes dos incisivos centrais
 * foram lidos NA VISTA LABIAL (embrasuras visíveis) e a margem gengival é APROXIMADA por uma curva. Não é medida clínica.
 * Lateralidade: deduzida da orientação do STL (frente = -y, vista de frente com x crescendo para a direita = lado direito do paciente à esquerda da imagem).
 * Isso supõe que o arquivo do scanner NÃO está espelhado; não confirmado por foto. Só INSERE um registro novo (PNG) na ficha; nunca altera o ZIP/STL.
 */
import { db, pool } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { registrarExame } from "../lib/odonto/odonto-servico";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { PNG } from "pngjs";
import { lerStlBinario, segmentarArcada } from "../lib/odonto/segmentacao-arcada";
const Z = "/home/runner/workspace/attached_assets/19555_1795810357523_CAIO_HENRIQUE_FERNANDES_STL_(1)_(2)_1798149606566.zip";
const b = execFileSync("unzip", ["-p", Z, "upper.stl"], { maxBuffer: 64 * 1024 * 1024 });
const m = lerStlBinario(b); const r = segmentarArcada(m, "superior");
const CUT = { esq: -8.2, meio: 0.3, dir: 8.5 };
const rot = new Int8Array(m.n); // 0 nada, 11 / 21
const ext: Record<number, { x0: number; x1: number; z0: number; z1: number; n: number }> = { 11: { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, n: 0 }, 21: { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, n: 0 } };
for (let i = 0; i < m.n; i++) {
  const p = m.pos, o = i * 9;
  const x = (p[o]! + p[o + 3]! + p[o + 6]!) / 3, z = (p[o + 2]! + p[o + 5]! + p[o + 8]!) / 3;
  const id = x >= CUT.esq && x < CUT.meio ? 11 : x >= CUT.meio && x < CUT.dir ? 21 : 0; if (!id) continue;
  const xc = id === 11 ? (CUT.esq + CUT.meio) / 2 : (CUT.meio + CUT.dir) / 2, hw = id === 11 ? (CUT.meio - CUT.esq) / 2 : (CUT.dir - CUT.meio) / 2;
  const cap = 9.3 + (12.7 - 9.3) * (1 - ((x - xc) / hw) ** 2); if (z > cap) continue; rot[i] = id;
  const e = ext[id]!; e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x); e.z0 = Math.min(e.z0, z); e.z1 = Math.max(e.z1, z); e.n++;
}
console.log(JSON.stringify(ext));
// render frontal com sobreposicao
const PX = 22, X0 = -24, X1 = 24, Z0 = -2, Z1 = 14, Y0 = -30, Y1 = -8; const W = (X1 - X0) * PX, H = (Z1 - Z0) * PX;
const zb = new Float32Array(W * H).fill(1e9), sh = new Float32Array(W * H), lb = new Int8Array(W * H);
for (let i = 0; i < m.n; i++) {
  const p = m.pos, o = i * 9; const ax = p[o]!, ay = p[o+1]!, az = p[o+2]!, bx = p[o+3]!, by = p[o+4]!, bz = p[o+5]!, cx = p[o+6]!, cy = p[o+7]!, cz = p[o+8]!;
  const ux = bx-ax, uy = by-ay, uz = bz-az, vx = cx-ax, vy = cy-ay, vz = cz-az; let nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx; const l = Math.hypot(nx,ny,nz)||1; ny/=l; nz/=l;
  const y = (ay+by+cy)/3; if (y > Y1 || y < Y0) continue; const lam = Math.abs(ny) * 0.7 + 0.3 * Math.abs(nz);
  const minx = Math.min(ax,bx,cx), maxx = Math.max(ax,bx,cx), minz = Math.min(az,bz,cz), maxz = Math.max(az,bz,cz);
  for (let px = Math.floor((minx - X0) * PX); px <= Math.ceil((maxx - X0) * PX); px++) for (let pz = Math.floor((minz - Z0) * PX); pz <= Math.ceil((maxz - Z0) * PX); pz++) {
    if (px < 0 || px >= W || pz < 0 || pz >= H) continue; const q = (H - 1 - pz) * W + px; if (y < zb[q]!) { zb[q] = y; sh[q] = lam; lb[q] = rot[i]!; }
  }
}
const png = new PNG({ width: W, height: H + 60 });
const put = (x: number, y: number, c: number[]) => { const q = (y * W + x) * 4; png.data[q] = c[0]!; png.data[q+1] = c[1]!; png.data[q+2] = c[2]!; png.data[q+3] = 255; };
for (let y = 0; y < H + 60; y++) for (let x = 0; x < W; x++) put(x, y, [255, 255, 255]);
for (let q = 0; q < W * H; q++) { if (zb[q]! > 1e8) continue; const v = 60 + 190 * sh[q]!; const t = lb[q] === 11 ? [0.35, 0.6, 1] : lb[q] === 21 ? [1, 0.6, 0.3] : [1, 1, 1]; put(q % W, Math.floor(q / W), t.map((k) => Math.round(v * k))); }
// digitos 5x7
const G: Record<string, string[]> = { "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."], "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"] };
const txt = (s: string, x0: number, y0: number, k: number, c: number[]) => { [...s].forEach((ch, n) => G[ch]!.forEach((row, ry) => [...row].forEach((v, rx) => { if (v === "#") for (let a = 0; a < k; a++) for (let d = 0; d < k; d++) put(x0 + n * 6 * k + rx * k + a, y0 + ry * k + d, c); }))); };
txt("11", Math.round((-4.1 - X0) * PX) - 20, H + 12, 6, [30, 80, 200]); txt("21", Math.round((4.4 - X0) * PX) - 20, H + 12, 6, [200, 90, 20]);
writeFileSync("/tmp/upper-11-21.png", PNG.sync.write(png)); console.log(W, H + 60);

try {
  const e11 = ext[11]!, e21 = ext[21]!;
  const notas = `Marcação dos incisivos centrais superiores (11 azul, 21 laranja) sobre o STL upper.stl (exame 5), vista labial. Largura 11: ${(e11.x1 - e11.x0).toFixed(1)} mm; largura 21: ${(e21.x1 - e21.x0).toFixed(1)} mm; altura da coroa visível aprox. ${(e11.z1 - e11.z0).toFixed(1)} mm (margem gengival APROXIMADA). Linha média em x=0,3 mm do arquivo. Lateralidade deduzida da orientação do arquivo (supõe STL não espelhado), NÃO confirmada por foto. Estimativa de engenharia, não é diagnóstico.`;
  const r = await registrarExame((q: any) => db.execute(q) as any, armazenamentoPadrao(), 5, { clientId: 1924, nomeArquivo: "marcacao-11-21-arcada-superior.png", categoria: "report", bytes: readFileSync("/tmp/upper-11-21.png"), nomeOrigem: "segmentar-11-21-ficha-1924.ts", grupoImportacao: "real-1924-2026-12-24", dataExame: "2026-12-24", notas });
  console.log(JSON.stringify(r), notas);
} finally { await pool.end(); }
