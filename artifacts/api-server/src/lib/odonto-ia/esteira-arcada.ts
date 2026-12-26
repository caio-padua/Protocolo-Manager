// ESTEIRA DOS 5 STL + 5 GLB (ordem e dependências do arch-pipeline.ts do DRESTEVES, ids stl1..stl5 e glb1..glb5).
// Gera SÓ o que a matéria-prima real permite, sem custo (nenhuma IA paga). O que depende de decisão clínica fica "bloqueado" com o motivo escrito: nunca é inventado.
// STL leva medida e fabricação; GLB leva só apresentação. Tudo sai fora do Git (generated-artifacts/).
import { compileScan } from "@/motor-dresteves/lib/arch-compiler";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Tri } from "../odonto-4d/malha";
import type { MalhaLida } from "../odonto/segmentacao-arcada";
import { glbEmCamadas, type CamadaCor } from "./glb-camadas";
import { stlBinario } from "./lente-real";

export type IdEsteira = "stl1" | "glb1" | "glb2" | "stl2" | "glb3" | "stl3" | "stl4" | "stl5" | "glb4" | "glb5";
export type Situacao = "gerado" | "gerado_parcial" | "bloqueado";
export interface ArquivoGerado { nome: string; bytes: number; sha256: string; triangulos: number }
export interface ItemEsteira { id: IdEsteira; tipo: "STL" | "GLB"; titulo: string; situacao: Situacao; arquivos: ArquivoGerado[]; observacao: string }
export interface Material { fotosDentesGengiva: number; fotosRostoSorriso: number; receitasDeLente: number }

/** Ordem e dependências, iguais às do arch-pipeline.ts do DRESTEVES. */
export const ESTEIRA: ReadonlyArray<{ id: IdEsteira; tipo: "STL" | "GLB"; titulo: string; depende: IdEsteira[] }> = [
  { id: "stl1", tipo: "STL", titulo: "Arcada original", depende: [] }, { id: "glb1", tipo: "GLB", titulo: "Arcada para girar", depende: ["stl1"] },
  { id: "glb2", tipo: "GLB", titulo: "Arcada colorida", depende: ["glb1"] }, { id: "stl2", tipo: "STL", titulo: "Dentes separados", depende: ["glb2"] },
  { id: "glb3", tipo: "GLB", titulo: "Dentes clicáveis", depende: ["stl2"] }, { id: "stl3", tipo: "STL", titulo: "Margem por dente", depende: ["stl2"] },
  { id: "stl4", tipo: "STL", titulo: "Lente ou coroa", depende: ["stl3"] }, { id: "stl5", tipo: "STL", titulo: "Raiz e implante", depende: ["stl2"] },
  { id: "glb4", tipo: "GLB", titulo: "Projeto sobre a arcada", depende: ["stl4"] }, { id: "glb5", tipo: "GLB", titulo: "Antes e depois", depende: ["glb4"] },
];

const COR_DENTE: [number, number, number, number] = [0.94, 0.92, 0.86, 1], COR_GENGIVA: [number, number, number, number] = [0.84, 0.42, 0.45, 1], COR_SEM_DONO: [number, number, number, number] = [0.7, 0.7, 0.72, 1];
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

/** Triângulos (posição no arquivo) para o formato Tri. */
export function triangulosDaMalha(m: { pos: Float32Array }, faces?: ArrayLike<number>): Tri[] {
  const p = m.pos, out: Tri[] = [], n = faces ? faces.length : p.length / 9;
  for (let k = 0; k < n; k++) { const o = (faces ? faces[k]! : k) * 9; out.push([[p[o]!, p[o + 1]!, p[o + 2]!], [p[o + 3]!, p[o + 4]!, p[o + 5]!], [p[o + 6]!, p[o + 7]!, p[o + 8]!]]); }
  return out;
}
/** Sólido indexado do motor para triângulos. */
export function triangulosDoSolido(s: { positions: Float32Array; index: Uint32Array }): Tri[] {
  const out: Tri[] = [], P = s.positions, v = (i: number): [number, number, number] => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!];
  for (let i = 0; i < s.index.length; i += 3) out.push([v(s.index[i]!), v(s.index[i + 1]!), v(s.index[i + 2]!)]);
  return out;
}
/** Tubo fino (prisma de 4 lados) ao longo da linha de margem; cada laço termina onde o motor marcou a quebra. Não cruza quebras. */
export function tuboDaMargem(margem: ReadonlyArray<[number, number, number]>, quebras: ReadonlyArray<number> = [], raioMm = 0.08): Tri[] {
  const out: Tri[] = [], corte = new Set(quebras);
  const anel = (c: [number, number, number], d: [number, number, number]): Array<[number, number, number]> => {
    const l = Math.hypot(d[0], d[1], d[2]) || 1, t: [number, number, number] = [d[0] / l, d[1] / l, d[2] / l], ref: [number, number, number] = Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u: [number, number, number] = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]]; const lu = Math.hypot(...u) || 1; u = [u[0] / lu, u[1] / lu, u[2] / lu];
    const w: [number, number, number] = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    return [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => [c[0] + raioMm * (a! * u[0] + b! * w[0]), c[1] + raioMm * (a! * u[1] + b! * w[1]), c[2] + raioMm * (a! * u[2] + b! * w[2])] as [number, number, number]);
  };
  for (let i = 0; i + 1 < margem.length; i++) {
    if (corte.has(i + 1)) continue; const a = margem[i]!, b = margem[i + 1]!, d: [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    if (Math.hypot(...d) < 1e-6) continue; const A = anel(a, d), B = anel(b, d);
    for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; out.push([A[k]!, B[k]!, B[k2]!], [A[k]!, B[k2]!, A[k2]!]); }
  }
  return out;
}

export interface ResultadoEsteira { itens: ItemEsteira[]; pasta: string; resumoPorArcada: Record<string, { dentes: number; solidosFechados: number; margemMedida: number[]; margemNaoMedida: number[] }> }
/** Escreve um arquivo e devolve o recibo. */
function gravar(pasta: string, nome: string, bytes: Buffer, triangulos: number): ArquivoGerado { mkdirSync(path.dirname(path.join(pasta, nome)), { recursive: true }); writeFileSync(path.join(pasta, nome), bytes); return { nome, bytes: bytes.length, sha256: sha(bytes), triangulos }; }
function normais(pos: Float32Array): Float32Array {
  const out = new Float32Array(pos.length);
  for (let o = 0; o < pos.length; o += 9) { const ux = pos[o + 3]! - pos[o]!, uy = pos[o + 4]! - pos[o + 1]!, uz = pos[o + 5]! - pos[o + 2]!, vx = pos[o + 6]! - pos[o]!, vy = pos[o + 7]! - pos[o + 1]!, vz = pos[o + 8]! - pos[o + 2]!; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; for (let k = 0; k < 3; k++) { out[o + k * 3] = nx; out[o + k * 3 + 1] = ny; out[o + k * 3 + 2] = nz; } }
  return out;
}
/** Sólido fechado = toda aresta é compartilhada por exatamente dois triângulos. */
function bordasAbertas(s: { positions: Float32Array; index: Uint32Array }): number {
  const usos = new Map<number, number>(), nv = s.positions.length / 3;
  for (let i = 0; i < s.index.length; i += 3) for (let k = 0; k < 3; k++) { const a = s.index[i + k]!, b = s.index[i + ((k + 1) % 3)]!, c = Math.min(a, b) * nv + Math.max(a, b); usos.set(c, (usos.get(c) ?? 0) + 1); }
  let n = 0; for (const v of usos.values()) if (v !== 2) n++; return n;
}

/** Gera a esteira a partir dos dois STL reais. Lança erro se uma conta não fechar; nada é gravado fora de `pasta`. */
export function gerarEsteira(entrada: { superior: { bytes: Buffer; malha: MalhaLida }; inferior: { bytes: Buffer; malha: MalhaLida } }, material: Material, pasta: string): ResultadoEsteira {
  const arcadas = [["superior", entrada.superior, "upper"], ["inferior", entrada.inferior, "lower"]] as const;
  const arq: Record<IdEsteira, ArquivoGerado[]> = { stl1: [], glb1: [], glb2: [], stl2: [], glb3: [], stl3: [], stl4: [], stl5: [], glb4: [], glb5: [] };
  const resumo: ResultadoEsteira["resumoPorArcada"] = {}; const notas: Partial<Record<IdEsteira, string[]>> = {};
  const nota = (id: IdEsteira, t: string) => { (notas[id] ??= []).push(t); };
  for (const [nomeArcada, x, jaw] of arcadas) {
    const m = x.malha, pos = m.pos.subarray(0, m.n * 9), tris = triangulosDaMalha({ pos });
    // stl1: o arquivo ORIGINAL, byte a byte (nunca alterado)
    arq.stl1.push(gravar(pasta, `stl1-arcada-original/${nomeArcada}.stl`, x.bytes, m.n));
    // glb1: cópia fiel para girar (sem redução de triângulos)
    arq.glb1.push(gravar(pasta, `glb1-arcada-para-girar/${nomeArcada}.glb`, glbEmCamadas([{ nome: `arcada-${nomeArcada}`, cor: [0.88, 0.86, 0.82, 1], tris }], `arcada ${nomeArcada}`), m.n));
    const c = compileScan({ positions: pos, normals: normais(pos), jaw, gumLine: 0.45 });
    if (c.seg.faceTooth.length !== m.n) throw new Error(`Esteira: rótulos (${c.seg.faceTooth.length}) diferentes do arquivo (${m.n}).`);
    const gengiva: number[] = [], semDono: number[] = [], dentes = new Map<number, number[]>();
    for (const parte of c.parts) { if (parte.label === GINGIVA) gengiva.push(...parte.faces); else if (parte.label === 0) semDono.push(...parte.faces); else dentes.set(parte.label, [...parte.faces]); }
    if (gengiva.length + semDono.length + [...dentes.values()].reduce((s, v) => s + v.length, 0) + c.discarded !== m.n) throw new Error("Esteira: as partes não somam os triângulos do arquivo.");
    // glb2: cor padrão (pérola e gengiva úmida). A cor das FOTOS não é medida aqui.
    const camadas: CamadaCor[] = [{ nome: "gengiva", cor: COR_GENGIVA, tris: triangulosDaMalha({ pos }, gengiva) }, { nome: "dentes", cor: COR_DENTE, tris: triangulosDaMalha({ pos }, [...dentes.values()].flat()) }, { nome: "sem-dono", cor: COR_SEM_DONO, tris: triangulosDaMalha({ pos }, semDono) }];
    arq.glb2.push(gravar(pasta, `glb2-arcada-colorida/${nomeArcada}.glb`, glbEmCamadas(camadas, `arcada colorida ${nomeArcada}`), m.n));
    // stl2: um sólido fechado por dente, com o número no nome e no cabeçalho
    let fechados = 0; const clicaveis: CamadaCor[] = [];
    for (const [fdi, s] of [...c.solids].sort((a, b) => a[0] - b[0])) {
      const abertas = bordasAbertas(s.full), t = triangulosDoSolido(s.full); if (abertas === 0) fechados++;
      arq.stl2.push(gravar(pasta, `stl2-dentes-separados/${nomeArcada}/dente-${fdi}.stl`, stlBinario(t, `PAX dente ${fdi} ${nomeArcada} FDI provisorio nao confirmado`), t.length));
      clicaveis.push({ nome: `M${fdi}`, cor: COR_DENTE, tris: t });
    }
    arq.glb3.push(gravar(pasta, `glb3-dentes-clicaveis/${nomeArcada}.glb`, glbEmCamadas(clicaveis, `dentes ${nomeArcada}`), clicaveis.reduce((s, k) => s + k.tris.length, 0)));
    // stl3: margem (linha da gengiva e cervical) só onde o motor MEDIU pontos
    const medida: number[] = [], naoMedida: number[] = [];
    for (const fdi of [...dentes.keys()].sort((a, b) => a - b)) {
      const ins = c.inspections.get(fdi), mg = ins?.margin ?? [];
      if (mg.length < 3) { naoMedida.push(fdi); continue; }
      const t = tuboDaMargem(mg, ins?.marginBreaks ?? []); if (!t.length) { naoMedida.push(fdi); continue; }
      medida.push(fdi); arq.stl3.push(gravar(pasta, `stl3-margem-por-dente/${nomeArcada}/margem-${fdi}.stl`, stlBinario(t, `PAX margem ${fdi} ${nomeArcada}`), t.length));
    }
    resumo[nomeArcada] = { dentes: dentes.size, solidosFechados: fechados, margemMedida: medida, margemNaoMedida: naoMedida };
    if (fechados !== c.solids.size) nota("stl2", `${nomeArcada}: ${c.solids.size - fechados} sólido(s) com borda aberta.`);
  }
  const itens: ItemEsteira[] = ESTEIRA.map((e) => {
    const g = arq[e.id];
    const base: Record<IdEsteira, { situacao: Situacao; observacao: string }> = {
      stl1: { situacao: "gerado", observacao: "Os dois arquivos do escâner, byte a byte, com o resumo de verificação (SHA-256) gravado." },
      glb1: { situacao: "gerado", observacao: "Cópia fiel para girar, sem redução de triângulos (não é versão simplificada)." },
      glb2: { situacao: "gerado_parcial", observacao: `Cor padrão de dente pérola e gengiva úmida. A cor das fotos NÃO foi medida (${material.fotosDentesGengiva} foto(s) de dentes e gengiva existem, mas nenhuma amostragem de cor foi feita). Faces sem dono em cinza.` },
      stl2: { situacao: "gerado", observacao: `Um sólido por dente com o número provisório no nome (lateralidade não confirmada). ${(notas.stl2 ?? []).join(" ") || "Todos os sólidos fechados."} A raiz dentro de cada peça é inferida pelo atlas, não medida.` },
      glb3: { situacao: "gerado", observacao: "Um objeto nomeado por dente (M<número>) para tocar e girar. Os acidentes anatômicos ficam no mapa de pontos do motor, que ainda não foi exportado para o GLB." },
      stl3: { situacao: "gerado_parcial", observacao: `Linha de margem como tubo fino de 0,16 mm, só nos dentes em que o motor mediu pontos de margem. Sem margem medida: ${Object.entries(resumo).map(([k, v]) => `${k} ${v.margemNaoMedida.join(", ") || "nenhum"}`).join("; ")}.` },
      stl4: { situacao: "bloqueado", observacao: material.receitasDeLente > 0 ? "Há receita, mas a peça por dente exige a margem de TODOS os dentes escolhidos; não gerada nesta rodada." : "Não gerada: lente e coroa nascem da receita de espessura do Dr. Caio por dente, e não há receita gravada. O servidor não inventa espessura." },
      stl5: { situacao: "bloqueado", observacao: "Não gerada: o implante exige o dente e o diâmetro escolhidos pelo dentista. A raiz inferida já está dentro de cada peça do stl2; raiz medida só com tomografia, que não existe aqui." },
      glb4: { situacao: "bloqueado", observacao: "Depende do stl4, que não foi gerado." },
      glb5: { situacao: "bloqueado", observacao: `Depende do glb4 e de plano de sorriso aprovado. Há ${material.fotosRostoSorriso} foto(s) de rosto ou sorriso, mas sem projeto não há "depois".` },
    };
    return { id: e.id, tipo: e.tipo, titulo: e.titulo, situacao: g.length ? base[e.id].situacao : "bloqueado", arquivos: g, observacao: base[e.id].observacao };
  });
  const manifesto = { geradoPor: "esteira-arcada.ts", aviso: "PRIVADO: fora do Git; sem nome nem documento do cliente", itens, resumoPorArcada: resumo };
  writeFileSync(path.join(pasta, "manifesto.json"), JSON.stringify(manifesto, null, 2));
  return { itens, pasta, resumoPorArcada: resumo };
}
