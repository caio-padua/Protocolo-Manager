// SEPARADOR DA ARCADA PELO MOTOR DO DRESTEVES (Lovable). Adaptador FINO: roda o compileScan da cópia literal em padcom/src/motor-dresteves, sem reescrever o motor.
// Ordem do motor (lida do código, docs/TRANSFERENCIA-MOTOR.md): limpar -> classificar gengiva e coroa -> identificar cada dente -> preencher cada dente até fechar -> repartir -> assentar.
// Este arquivo NÃO é outro separador: só converte o resultado do motor para o formato que a pintura do servidor já usa (um número de dente por triângulo, na ordem do arquivo STL).
// Honestidade: o FDI (numeração dentária internacional) do motor assume o lado pela orientação do arquivo; a lateralidade NÃO é confirmada. Raiz é inferida pela anatomia, não medida.
// Sem retorno silencioso: qualquer falha do motor ou conta que não fecha LANÇA erro. O separador próprio antigo (arcada-real.ts) continua existindo só como comparação explícita.
import { compileScan } from "@/motor-dresteves/lib/arch-compiler";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";
import { signedVolume } from "@/motor-dresteves/lib/tooth-reconstruction";
import type { SolidMesh } from "@/motor-dresteves/lib/tooth-reconstruction";
import type { MalhaLida } from "../odonto/segmentacao-arcada";
import { montarRegiaoAuto } from "./arcada-real";
import { conferirAlturas, conferirEspacosPosteriores, provaDeSimetria, type ConferenciaAlturas, type EspacoPosterior, type AuditoriaServidor, type ProvaSimetria } from "./conferencias-motor-dresteves";
import type { Regiao } from "./lente-real";

/** Revisão do DRESTEVES (ramo main) da qual a cópia do projeto foi conferida; as 5 assinaturas de arquivo estão no teste odonto-separador-motor. */
export const MOTOR_REVISAO_REFERENCIA = "513c88782130c30611a815b53b8a5e8109409087";
export const MOTOR_VERSAO_SEPARACAO = "motor-dresteves";
/** Linha de gengiva padrão do motor (a mesma de JawContent/scanParaLente no navegador). */
export const MOTOR_LINHA_GENGIVA_PADRAO = 0.45;
/** Id de dente separado pelo motor: "M" + FDI provisório (ex.: M13). Nunca colide com "11"/"21" (corte manual humano) nem com "A<n>"/"B<n>" (separador antigo, por contagem). */
export const ID_DENTE_MOTOR = /^M[1-4][1-8]$/;
/** Todos os ids que as rotas da pintura aceitam: corte manual (11, 21), separador antigo (A<n>) e motor (M<fdi>). */
export const ID_DENTE_PINTURA = /^(11|21|A\d{1,2}|M[1-4][1-8])$/;

export type ArcadaMotor = "superior" | "inferior";
export interface DenteMotor {
  id: string; fdiProvisorio: number; fdiConfirmado: false;
  /** Como o número nasceu: o motor assume o lado pela orientação do arquivo. Nunca é confirmação clínica. */
  origemFdi: "motor-dresteves: lado assumido pela orientação do arquivo (não confirmado)";
  triangulos: number; indicesTriangulos: number[];
  solidoFechado: boolean; bordasAbertas: number; volumeMm3: number | null; raizMm: number | null; raizMedida: false; assentoImplante: boolean;
}
export interface SeparacaoMotor {
  motor: { versao: typeof MOTOR_VERSAO_SEPARACAO; revisaoReferencia: string };
  arcada: ArcadaMotor; totalTriangulos: number; descartados: number; gengiva: number; semIdentificacao: number; emDentes: number;
  dentes: DenteMotor[]; ausentesFdi: number[];
  auditoria: { nota: number; aprovada: boolean; pendencias: string[] };
  /** Conferências do SERVIDOR sobre o resultado do motor (não alteram rótulos nem a nota do motor): simetria, espaços posteriores, alturas e achados de ponta de canino. */
  conferencias: { simetria: ProvaSimetria; espacosPosteriores: EspacoPosterior[]; auditoriaServidor: AuditoriaServidor; alturas: ConferenciaAlturas; pontasDeCanino: Array<{ fdi: number; espelho: number | null; arestaPlanaMm: number; areaPontaMm2: number; salienciaMm: number; alturaCoroaMm: number; maisPlanaQueOEspelho: boolean; achados: string[] }> };
  /** 0 = gengiva, sem identificação ou nenhum dente; 1..N = posição do dente em `idPorIndice` (N = dentes separados). Um byte por triângulo, na ordem do arquivo STL. */
  dentePorTriangulo: Uint8Array; idPorIndice: string[];
  avisos: string[]; lateralidade: "nao_confirmada"; segundos: number;
}

/** Arcada pelo nome do arquivo do exame (upper/lower, superior/inferior). null = não dá para saber pelo nome. */
export function arcadaDoNomeDoArquivo(nome: string): ArcadaMotor | null {
  const n = nome.toLowerCase();
  const sup = /(^|[^a-z])(upper|superior)([^a-z]|$)/.test(n), inf = /(^|[^a-z])(lower|inferior)([^a-z]|$)/.test(n);
  return sup && !inf ? "superior" : inf && !sup ? "inferior" : null;
}

/** Arestas que não são compartilhadas por exatamente dois triângulos. Zero = sólido fechado. */
export function arestasAbertas(mesh: SolidMesh): number {
  const usos = new Map<number, number>(), nv = mesh.positions.length / 3;
  for (let i = 0; i < mesh.index.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = mesh.index[i + k] ?? 0, b = mesh.index[i + ((k + 1) % 3)] ?? 0, chave = Math.min(a, b) * nv + Math.max(a, b);
    usos.set(chave, (usos.get(chave) ?? 0) + 1);
  }
  let abertas = 0; for (const n of usos.values()) if (n !== 2) abertas++;
  return abertas;
}

/** Normal por triângulo (3 cópias, 9 números por triângulo), como o STLLoader do navegador entrega. */
function normaisPorTriangulo(pos: Float32Array): Float32Array {
  const out = new Float32Array(pos.length);
  for (let o = 0; o < pos.length; o += 9) {
    const ux = pos[o + 3]! - pos[o]!, uy = pos[o + 4]! - pos[o + 1]!, uz = pos[o + 5]! - pos[o + 2]!, vx = pos[o + 6]! - pos[o]!, vy = pos[o + 7]! - pos[o + 1]!, vz = pos[o + 8]! - pos[o + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (let k = 0; k < 3; k++) { out[o + k * 3] = nx; out[o + k * 3 + 1] = ny; out[o + k * 3 + 2] = nz; }
  }
  return out;
}

/** Roda o motor do DRESTEVES na malha do STL e confere as contas (encanamento, fiação, energia). Lança erro se algo não fechar. */
export function separarArcadaMotor(malha: MalhaLida, arcada: ArcadaMotor, avisosIniciais: string[] = []): SeparacaoMotor {
  const inicio = performance.now(), positions = malha.pos.subarray(0, malha.n * 9), total = malha.n;
  const c = compileScan({ positions, normals: normaisPorTriangulo(positions), jaw: arcada === "superior" ? "upper" : "lower", gumLine: MOTOR_LINHA_GENGIVA_PADRAO });
  if (c.seg.faceTooth.length !== total) throw new Error(`Motor: os rótulos têm ${c.seg.faceTooth.length} triângulos e o arquivo tem ${total} (índice não aponta para o arquivo original).`);
  const vistos = new Uint8Array(total); let gengiva = 0, semId = 0; const dentes: DenteMotor[] = [];
  for (const parte of c.parts) {
    for (const f of parte.faces) { if (vistos[f]) throw new Error(`Motor: o triângulo ${f} caiu em duas partes.`); vistos[f] = 1; }
    if (parte.label === GINGIVA) { gengiva += parte.faces.length; continue; }
    if (parte.label === 0) { semId += parte.faces.length; continue; }
    const s = c.solids.get(parte.label), abertas = s ? arestasAbertas(s.full) : -1;
    dentes.push({
      id: `M${parte.label}`, fdiProvisorio: parte.label, fdiConfirmado: false, origemFdi: "motor-dresteves: lado assumido pela orientação do arquivo (não confirmado)",
      triangulos: parte.faces.length, indicesTriangulos: Array.from(parte.faces),
      solidoFechado: s !== undefined && abertas === 0, bordasAbertas: abertas, volumeMm3: s ? Math.round(signedVolume(s.full) * 10) / 10 : null,
      raizMm: s ? Math.round(s.rootLength * 10) / 10 : null, raizMedida: false, assentoImplante: c.seats.has(parte.label),
    });
  }
  dentes.sort((a, b) => a.fdiProvisorio - b.fdiProvisorio);
  const emDentes = dentes.reduce((s, d) => s + d.triangulos, 0);
  if (gengiva + semId + emDentes + c.discarded !== total) throw new Error(`Motor: as partes somam ${gengiva + semId + emDentes + c.discarded} e o arquivo tem ${total} triângulos.`);
  if (dentes.length > 255) throw new Error("Motor: dentes demais para o mapa de um byte.");
  const idx = new Map(dentes.map((d, i) => [d.fdiProvisorio, i + 1] as const)), dentePorTriangulo = new Uint8Array(total);
  for (const d of dentes) for (const f of d.indicesTriangulos) dentePorTriangulo[f] = idx.get(d.fdiProvisorio)!;
  const avisos = [...avisosIniciais, "Lateralidade (direita ou esquerda) não vem do STL: o número do dente assume o lado pela orientação do arquivo e não é confirmado.", "Raiz inferida pela anatomia do atlas; não é raiz medida do cliente. Sólido fechado não prova anatomia correta nem peça fabricável."];
  if (c.seg.audit.issues.length) avisos.push(...c.seg.audit.issues.map((x) => `Auditoria do motor: ${x}`));
  const sitios = c.seg.sites.map((x) => ({ tooth: x.tooth, position: x.position, width: x.width }));
  const alturas = conferirAlturas(malha, c.parts, c.inspections);
  const { espacos, auditoria: auditoriaServidor } = conferirEspacosPosteriores(malha, c.parts, sitios, alturas, c.seg.audit.issues, { score: c.seg.audit.score, approved: c.seg.audit.approved });
  const pontasDeCanino = [...c.inspections].flatMap(([fdi, e]) => (e.wear ? [{ fdi, espelho: e.wear.mirror, arestaPlanaMm: Math.round(e.wear.tip.flat * 10) / 10, areaPontaMm2: Math.round(e.wear.tip.area * 10) / 10, salienciaMm: Math.round(e.wear.tip.drop * 10) / 10, alturaCoroaMm: Math.round(e.wear.tip.height * 10) / 10, maisPlanaQueOEspelho: e.wear.flatter, achados: [...e.wear.notes] }] : [])).sort((a, b) => a.fdi - b.fdi);
  const conferencias = { simetria: provaDeSimetria(sitios, arcada), espacosPosteriores: espacos, auditoriaServidor, alturas, pontasDeCanino };
  return {
    motor: { versao: MOTOR_VERSAO_SEPARACAO, revisaoReferencia: MOTOR_REVISAO_REFERENCIA }, arcada, totalTriangulos: total, descartados: c.discarded, gengiva, semIdentificacao: semId, emDentes, dentes, ausentesFdi: [...c.seg.missing],
    auditoria: { nota: c.seg.audit.score, aprovada: c.seg.audit.approved, pendencias: [...c.seg.audit.issues] }, conferencias, dentePorTriangulo, idPorIndice: dentes.map((d) => d.id), avisos, lateralidade: "nao_confirmada",
    segundos: Math.round(((performance.now() - inicio) / 1000) * 10) / 10,
  };
}

/** Resumo gravável de um dente do motor: o que a pintura enxergou nos triângulos dele (0 sem voto, 1 gengiva, 2 esmalte, 3 cervical). Sem os índices (eles ficam no mapa gravado). */
export interface DenteMotorResumo { id: string; fdiProvisorio: number; fdiConfirmado: false; origemFdi: DenteMotor["origemFdi"]; triangulos: number; solidoFechado: boolean; volumeMm3: number | null; raizMm: number | null; raizMedida: false; pintados: { gengiva: number; esmalte: number; cervical: number; semVoto: number }; lente: { montada: false; motivo: string } }
export function resumirDenteMotor(d: DenteMotor, tecido: Uint8Array): DenteMotorResumo {
  const p = { gengiva: 0, esmalte: 0, cervical: 0, semVoto: 0 };
  for (const i of d.indicesTriangulos) { const t = tecido[i]!; if (t === 1) p.gengiva++; else if (t === 2) p.esmalte++; else if (t === 3) p.cervical++; else p.semVoto++; }
  return { id: d.id, fdiProvisorio: d.fdiProvisorio, fdiConfirmado: false, origemFdi: d.origemFdi, triangulos: d.triangulos, solidoFechado: d.solidoFechado, volumeMm3: d.volumeMm3, raizMm: d.raizMm, raizMedida: false, pintados: p, lente: { montada: false, motivo: "não existe receita de espessura gravada para este dente; a lente só nasce de receita do Dr. Caio" } };
}
/** Triângulos (posição no arquivo) de um dente do motor, lidos do mapa gravado na pintura. */
export function indicesDoDenteNoMapa(mapa: Uint8Array, idPorIndice: string[], id: string): number[] | null {
  const k = idPorIndice.indexOf(id) + 1; if (k <= 0) return null;
  const out: number[] = []; for (let i = 0; i < mapa.length; i++) if (mapa[i] === k) out.push(i);
  return out;
}
/** Região (triângulos + face labial) de um dente do motor, montada do mapa gravado na pintura. O centro da arcada é a média dos centros de todos os triângulos de dente do mapa. */
export function regiaoDoDenteMotor(malha: MalhaLida, mapa: Uint8Array, idPorIndice: string[], id: string): Regiao | null {
  if (mapa.length !== malha.n) throw new Error(`Mapa de dentes gravado (${mapa.length}) não é do STL lido (${malha.n} triângulos).`);
  const idx = indicesDoDenteNoMapa(mapa, idPorIndice, id); if (!idx || !idx.length) return null;
  let sx = 0, sy = 0, sn = 0; const p = malha.pos;
  for (let i = 0; i < mapa.length; i++) if (mapa[i]! > 0) { const o = i * 9; sx += (p[o]! + p[o + 3]! + p[o + 6]!) / 3; sy += (p[o + 1]! + p[o + 4]! + p[o + 7]!) / 3; sn++; }
  return montarRegiaoAuto(malha, idx, [sx / sn, sy / sn], Number(id.slice(1)));
}
