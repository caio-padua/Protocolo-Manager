// CONFERÊNCIAS DO SERVIDOR SOBRE O RESULTADO DO MOTOR DO DRESTEVES. Não alteram o motor nem os rótulos: só MEDEM e dizem o que mediram.
// 1) Prova de simetria: a numeração é conferida contra o espelho do próprio escaneamento (linha média, 11/21, 12/22...). Teria acusado o 21 deslocado da primeira rodada.
// 2) Espaço sem dono entre vizinhos posteriores: mede o vão real entre as coroas e diz se a superfície do vão é baixa (tecido) ou se pode haver dente sem separar.
// 3) Altura da coroa e queda do topo contra os vizinhos e contra o dente espelho (caso do 35). Achado de forma; a causa é clínica e nunca é afirmada aqui.
// Limiares são medidas de um único escaneamento real e valem como INFORMAÇÃO, nunca como bloqueio silencioso: todo número usado aparece no resultado.
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";
import type { MalhaLida } from "../odonto/segmentacao-arcada";

export interface SitioLeve { tooth: number; position: [number, number, number]; width: number }
export interface ParteLeve { label: number; faces: ArrayLike<number> }
export interface InspecaoLeve { margin?: Array<[number, number, number]> }

/** Espelho de um dente no outro lado da mesma arcada (11 <-> 21, 12 <-> 22, 31 <-> 41...). */
export const espelhoDe = (fdi: number): number => { const q = Math.floor(fdi / 10); return (q % 2 === 1 ? q + 1 : q - 1) * 10 + (fdi % 10); };

// ---------------------------------------------------------------- 1) simetria
export interface ParEspelho { dente: number; espelho: number; erroXmm: number; erroTotalMm: number; confere: boolean }
export interface ProvaSimetria {
  linhaMediaXmm: number | null; pares: ParEspelho[]; limiteAnteriorMm: number;
  /** true só se todos os pares 1 a 3 existem e espelham dentro do limite. Prova a POSIÇÃO relativa; NÃO prova direita/esquerda do paciente. */
  numeracaoProvadaPorSimetria: boolean; observacao: string;
}
const LIMITE_ESPELHO_ANTERIOR_MM = 1.5;
export function provaDeSimetria(sitios: ReadonlyArray<SitioLeve>, arcada: "superior" | "inferior"): ProvaSimetria {
  const por = new Map(sitios.map((s) => [s.tooth, s] as const)), q = arcada === "superior" ? [1, 2] : [4, 3];
  const a = por.get(q[0]! * 10 + 1), b = por.get(q[1]! * 10 + 1);
  const obs = "A simetria prova a posição relativa dos dentes (um é o espelho do outro). Direita e esquerda do paciente só se confirmam fora do arquivo.";
  if (!a || !b) return { linhaMediaXmm: null, pares: [], limiteAnteriorMm: LIMITE_ESPELHO_ANTERIOR_MM, numeracaoProvadaPorSimetria: false, observacao: `Incisivos centrais ausentes: linha média não medida. ${obs}` };
  const m = (a.position[0] + b.position[0]) / 2, pares: ParEspelho[] = [];
  for (let p = 1; p <= 8; p++) {
    const da = por.get(q[0]! * 10 + p), db = por.get(q[1]! * 10 + p); if (!da || !db) continue;
    const ex = Math.abs(2 * m - da.position[0] - db.position[0]), et = Math.hypot(2 * m - da.position[0] - db.position[0], da.position[1] - db.position[1]);
    pares.push({ dente: da.tooth, espelho: db.tooth, erroXmm: r2(ex), erroTotalMm: r2(et), confere: et <= LIMITE_ESPELHO_ANTERIOR_MM });
  }
  const ant = pares.filter((x) => x.dente % 10 <= 3);
  return { linhaMediaXmm: r2(m), pares, limiteAnteriorMm: LIMITE_ESPELHO_ANTERIOR_MM, numeracaoProvadaPorSimetria: ant.length === 3 && ant.every((x) => x.confere), observacao: obs };
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r1 = (x: number) => Math.round(x * 10) / 10;
const quantil = (v: number[], f: number): number => { const s = v.toSorted((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))] ?? 0; };
const mediana = (v: number[]): number => quantil(v, 0.5);

// ---------------------------------------------------------------- 3) alturas
export interface AlturaDente { fdi: number; margemMedidaPontos: number; topoOclusalMm: number | null; margemOclusalMm: number | null; alturaCoroaMm: number | null; quedaContraVizinhosMm: number | null; fragmentosSoltos: number | null }
export interface AchadoAltura { fdi: number; quedaMm: number; quedaDoEspelhoMm: number | null; repeteNoEspelho: boolean | null; alturaCoroaMm: number | null; alturaEspelhoMm: number | null; fragmentosSoltos: number | null; leitura: string }
export interface ConferenciaAlturas { dentes: AlturaDente[]; achados: AchadoAltura[]; limiteQuedaMm: number; /** +1 se o lado oclusal da arcada é z crescente, -1 se decrescente (decidido pela maioria dos dentes). */ sinalZ: 1 | -1 }
const LIMITE_QUEDA_TOPO_MM = 1.5;

function componentes(malha: MalhaLida, faces: ArrayLike<number>): number[] {
  const pai = new Map<number, number>(), p = malha.pos, key = (o: number) => `${Math.round(p[o]! * 50)},${Math.round(p[o + 1]! * 50)},${Math.round(p[o + 2]! * 50)}`;
  const raiz = (x: number): number => { let r = x; while (pai.get(r) !== r) r = pai.get(r)!; let c = x; while (pai.get(c) !== c) { const n = pai.get(c)!; pai.set(c, r); c = n; } return r; };
  const idV = new Map<string, number>(); let nv = 0; const tam = new Map<number, number>();
  for (let i = 0; i < faces.length; i++) for (let k = 0; k < 3; k++) { const kk = key(faces[i]! * 9 + k * 3); if (!idV.has(kk)) { idV.set(kk, nv); pai.set(nv, nv); nv++; } }
  for (let i = 0; i < faces.length; i++) { const v = [0, 1, 2].map((k) => idV.get(key(faces[i]! * 9 + k * 3))!); for (let k = 1; k < 3; k++) { const a = raiz(v[0]!), b = raiz(v[k]!); if (a !== b) pai.set(a, b); } }
  for (let i = 0; i < faces.length; i++) { const r = raiz(idV.get(key(faces[i]! * 9))!); tam.set(r, (tam.get(r) ?? 0) + 1); }
  return [...tam.values()].sort((a, b) => b - a);
}

export function conferirAlturas(malha: MalhaLida, partes: ReadonlyArray<ParteLeve>, inspecoes: ReadonlyMap<number, InspecaoLeve>): ConferenciaAlturas {
  const p = malha.pos, dentes = new Map<number, AlturaDente>(), faces = new Map<number, ArrayLike<number>>();
  for (const parte of partes) if (parte.label !== GINGIVA && parte.label !== 0) faces.set(parte.label, parte.faces);
  // sentido oclusal: o extremo de z mais longe da margem da coroa; maioria entre os dentes
  const sinais: number[] = [];
  const margem = (t: number) => (inspecoes.get(t)?.margin ?? []).map((q) => q[2]);
  for (const [t, f] of faces) { const mz = margem(t); if (!mz.length) continue; const med = mediana(mz); const zs: number[] = []; for (let i = 0; i < f.length; i++) zs.push(p[f[i]! * 9 + 2]!, p[f[i]! * 9 + 5]!, p[f[i]! * 9 + 8]!); sinais.push(quantil(zs, 0.98) - med >= med - quantil(zs, 0.02) ? 1 : -1); }
  const sentido = sinais.filter((s) => s > 0).length >= sinais.length / 2 ? 1 : -1;
  for (const [t, f] of faces) {
    const mz = margem(t), os: number[] = []; for (let i = 0; i < f.length; i++) os.push(sentido * p[f[i]! * 9 + 2]!, sentido * p[f[i]! * 9 + 5]!, sentido * p[f[i]! * 9 + 8]!);
    const topo = quantil(os, 0.98), mg = mz.length ? sentido * mediana(mz) : null, comp = componentes(malha, f);
    dentes.set(t, { fdi: t, margemMedidaPontos: mz.length, topoOclusalMm: r2(topo), margemOclusalMm: mg === null ? null : r2(mg), alturaCoroaMm: mg === null ? null : r1(topo - mg), quedaContraVizinhosMm: null, fragmentosSoltos: comp.slice(1).filter((n) => n >= 100).length });
  }
  for (const d of dentes.values()) {
    const a = dentes.get(d.fdi - 1), b = dentes.get(d.fdi + 1), pos = d.fdi % 10;
    if (a && b && pos >= 2 && pos <= 7 && a.topoOclusalMm !== null && b.topoOclusalMm !== null && d.topoOclusalMm !== null) d.quedaContraVizinhosMm = r1((a.topoOclusalMm + b.topoOclusalMm) / 2 - d.topoOclusalMm);
  }
  const achados: AchadoAltura[] = [];
  for (const d of dentes.values()) {
    if (d.quedaContraVizinhosMm === null || d.quedaContraVizinhosMm < LIMITE_QUEDA_TOPO_MM) continue;
    const e = dentes.get(espelhoDe(d.fdi)), qe = e?.quedaContraVizinhosMm ?? null, repete = qe === null ? null : qe >= LIMITE_QUEDA_TOPO_MM;
    const base = `Topo ${d.quedaContraVizinhosMm} mm abaixo da média dos vizinhos${d.alturaCoroaMm !== null ? `, coroa de ${d.alturaCoroaMm} mm` : ""}${e?.alturaCoroaMm != null ? ` (espelho ${espelhoDe(d.fdi)}: ${e.alturaCoroaMm} mm, queda ${qe ?? "não medida"} mm)` : ""}`;
    const frag = (d.fragmentosSoltos ?? 0) > 0 ? `; ${d.fragmentosSoltos} fragmento(s) de 100 ou mais triângulos solto(s) rotulado(s) com este número` : "";
    achados.push({ fdi: d.fdi, quedaMm: d.quedaContraVizinhosMm, quedaDoEspelhoMm: qe, repeteNoEspelho: repete, alturaCoroaMm: d.alturaCoroaMm, alturaEspelhoMm: e?.alturaCoroaMm ?? null, fragmentosSoltos: d.fragmentosSoltos,
      leitura: `${base}${frag}. Medida de forma: ${repete === false ? `o lado oposto tem queda menor (${qe} mm), diferença de ${r1(d.quedaContraVizinhosMm - (qe ?? 0))} mm entre os lados` : repete === true ? "o lado oposto repete" : "sem espelho para comparar"}. Causa (mais baixo, fraturado, erupção incompleta ou captação incompleta) é clínica e não é afirmada.` });
  }
  return { dentes: [...dentes.values()].sort((x, y) => x.fdi - y.fdi), achados, limiteQuedaMm: LIMITE_QUEDA_TOPO_MM, sinalZ: sentido };
}

// ---------------------------------------------------------------- 2) espaço posterior
export interface EspacoPosterior {
  par: [number, number]; apontadoPeloMotor: boolean; distanciaCentrosMm: number; larguraMediaCoroasMm: number; vaoLivreMm: number;
  facesNoVao: { semDono: number; gengiva: number; dosVizinhos: number; deOutroDente: number }; semDonoGrudadasNosVizinhos: number | null;
  caixaSemDonoMm: [number, number, number] | null; alturaMaxVaoMm: number | null; alturaVizinhosMm: number | null; razaoAltura: number | null;
  veredito: "vao_real_medido" | "pode_haver_dente_sem_separar" | "nao_medido"; leitura: string;
}
export interface AuditoriaServidor { notaMotor: number; aprovadaMotor: boolean; pendenciasMotor: string[]; espacosResolvidos: string[]; pendenciasRestantes: string[]; aprovadaComMedidas: boolean; notaSemCustoDosEspacosResolvidos: number; observacao: string }
const CUSTO_ESPACO_NA_NOTA = 10, RAZAO_ALTURA_VAO = 0.5, GRUDADA_MM = 1.5, GRUDADA_MIN = 0.8, VAO_MIN_MM = 1.0, LARGURA_CORREDOR_MM = 6;

export function conferirEspacosPosteriores(malha: MalhaLida, partes: ReadonlyArray<ParteLeve>, sitios: ReadonlyArray<SitioLeve>, alturas: ConferenciaAlturas, issuesMotor: ReadonlyArray<string>, auditoriaMotor: { score: number; approved: boolean }): { espacos: EspacoPosterior[]; auditoria: AuditoriaServidor } {
  const p = malha.pos, por = new Map(sitios.map((s) => [s.tooth, s] as const)), alt = new Map(alturas.dentes.map((d) => [d.fdi, d] as const));
  const linha = issuesMotor.find((x) => /^Espaço sem dono entre vizinhos posteriores/.test(x)) ?? "";
  const apontados = new Set(linha ? (linha.split("·").slice(2).map((x) => x.trim()).filter((x) => /^\d{2}\/\d{2}$/.test(x))) : []);
  const dono = new Uint8Array(malha.n); // 0 sem dono (coroa), 1 gengiva, 2 dente
  const dentePorFace = new Int16Array(malha.n).fill(-1);
  for (const parte of partes) for (let i = 0; i < parte.faces.length; i++) { const f = parte.faces[i]!; if (parte.label === GINGIVA) dono[f] = 1; else if (parte.label === 0) dono[f] = 0; else { dono[f] = 2; dentePorFace[f] = parte.label; } }
  const cx = (f: number) => (p[f * 9]! + p[f * 9 + 3]! + p[f * 9 + 6]!) / 3, cy = (f: number) => (p[f * 9 + 1]! + p[f * 9 + 4]! + p[f * 9 + 7]!) / 3, cz = (f: number) => (p[f * 9 + 2]! + p[f * 9 + 5]! + p[f * 9 + 8]!) / 3;
  const espacos: EspacoPosterior[] = [];
  for (const a of sitios.toSorted((x, y) => x.tooth - y.tooth)) {
    const b = por.get(a.tooth + 1); if (!b || a.tooth % 10 < 3 || a.tooth % 10 > 7) continue;
    const ax = a.position[0], ay = a.position[1], dx = b.position[0] - ax, dy = b.position[1] - ay, dist = Math.hypot(dx, dy), larg = (a.width + b.width) / 2, vao = dist - larg;
    const par: [number, number] = [a.tooth, b.tooth], chave = `${a.tooth}/${b.tooth}`, apontado = apontados.has(chave);
    if (!apontado && vao < 3) continue; // só mede pares sem suspeita quando há vão claro
    const fa = a.width / 2 / dist, fb = b.width / 2 / dist, cont = { semDono: 0, gengiva: 0, dosVizinhos: 0, deOutroDente: 0 }; const noVao: number[] = [];
    for (let f = 0; f < malha.n; f++) {
      const px = cx(f) - ax, py = cy(f) - ay, t = (px * dx + py * dy) / (dist * dist), perp = Math.abs(px * dy - py * dx) / dist;
      if (t < fa || t > 1 - fb || perp > LARGURA_CORREDOR_MM) continue;
      noVao.push(f); const d = dono[f]!;
      if (d === 0) cont.semDono++; else if (d === 1) cont.gengiva++; else if (dentePorFace[f] === a.tooth || dentePorFace[f] === b.tooth) cont.dosVizinhos++; else cont.deOutroDente++;
    }
    // sentido oclusal e margem de referência dos vizinhos
    const da = alt.get(a.tooth), db = alt.get(b.tooth);
    const refs = [da?.margemOclusalMm, db?.margemOclusalMm].filter((x): x is number => typeof x === "number");
    if (!da || !db || da.topoOclusalMm === null || db.topoOclusalMm === null || !refs.length || vao <= 0 || !noVao.length) {
      espacos.push({ par, apontadoPeloMotor: apontado, distanciaCentrosMm: r1(dist), larguraMediaCoroasMm: r1(larg), vaoLivreMm: r1(vao), facesNoVao: cont, semDonoGrudadasNosVizinhos: null, caixaSemDonoMm: null, alturaMaxVaoMm: null, alturaVizinhosMm: null, razaoAltura: null, veredito: "nao_medido", leitura: `Par ${chave}: faltou margem, altura ou vão positivo para medir. Não medido.` });
      continue;
    }
    const sz = alturas.sinalZ, margemRef = refs.reduce((x, y) => x + y, 0) / refs.length, topoViz = (da.topoOclusalMm + db.topoOclusalMm) / 2;
    const oc: number[] = []; for (const f of noVao) if (dono[f] === 0) oc.push(sz * (p[f * 9 + 2]! + p[f * 9 + 5]! + p[f * 9 + 8]!) / 3);
    const eixo = (g: (f: number) => number): number => { const v: number[] = []; for (const f of noVao) if (dono[f] === 0) v.push(g(f)); return v.length ? r1(quantil(v, 0.95) - quantil(v, 0.05)) : 0; };
    const caixa: [number, number, number] = [eixo(cx), eixo(cy), eixo(cz)]; // largura que 90% das faces sem dono ocupam em x, y, z
    const maxO = oc.length ? quantil(oc, 0.95) : -Infinity; // 95% da altura só das faces SEM DONO do vão (a gengiva do corredor não conta)
    const alturaVao = maxO - margemRef, alturaViz = topoViz - margemRef, razao = alturaViz > 0 ? alturaVao / alturaViz : null;
    // faces sem dono grudadas nos vizinhos: centroide a até 1,5 mm de uma face de a ou b (grade de 1,5 mm)
    const grade = new Map<string, number>(), k = (x: number, y: number, z: number) => `${Math.floor(x / GRUDADA_MM)},${Math.floor(y / GRUDADA_MM)},${Math.floor(z / GRUDADA_MM)}`;
    for (let f = 0; f < malha.n; f++) if (dentePorFace[f] === a.tooth || dentePorFace[f] === b.tooth) grade.set(k(cx(f), cy(f), cz(f)), 1);
    let grud = 0, tot = 0; for (const f of noVao) { if (dono[f] !== 0) continue; tot++; const x = cx(f), y = cy(f), z = cz(f); let achou = false; for (let i = -1; i <= 1 && !achou; i++) for (let j = -1; j <= 1 && !achou; j++) for (let l = -1; l <= 1 && !achou; l++) if (grade.has(k(x + i * GRUDADA_MM, y + j * GRUDADA_MM, z + l * GRUDADA_MM))) achou = true; if (achou) grud++; }
    const frac = tot ? grud / tot : null, baixo = razao !== null && razao <= RAZAO_ALTURA_VAO, grudado = frac === null || frac >= GRUDADA_MIN;
    const veredito = vao >= VAO_MIN_MM && baixo ? "vao_real_medido" : "pode_haver_dente_sem_separar";
    espacos.push({ par, apontadoPeloMotor: apontado, distanciaCentrosMm: r1(dist), larguraMediaCoroasMm: r1(larg), vaoLivreMm: r1(vao), facesNoVao: cont, semDonoGrudadasNosVizinhos: frac === null ? null : r2(frac), caixaSemDonoMm: caixa, alturaMaxVaoMm: r1(alturaVao), alturaVizinhosMm: r1(alturaViz), razaoAltura: razao === null ? null : r2(razao), veredito,
      leitura: veredito === "vao_real_medido" ? `Par ${chave}: vão livre de ${r1(vao)} mm entre as coroas; o percentil 95 das faces sem dono do vão está a ${r1(alturaVao)} mm da margem contra ${r1(alturaViz)} mm dos vizinhos (${Math.round((razao ?? 0) * 100)}%): superfície baixa, sem volume de dente. ${tot} faces sem dono no vão, ${frac === null ? "sem" : Math.round(frac * 100) + "%"} grudadas nos vizinhos${grudado ? " (paredes proximais das coroas)" : " (atenção: parte delas está longe dos vizinhos)"}.`
        : `Par ${chave}: vão de ${r1(vao)} mm com superfície alta (${razao === null ? "?" : Math.round(razao * 100)}% da altura dos vizinhos): pode haver dente sem separar. Mantido como alerta.` });
  }
  const resolvidos = espacos.filter((e) => e.apontadoPeloMotor && e.veredito === "vao_real_medido").map((e) => `${e.par[0]}/${e.par[1]}`);
  const restantes = issuesMotor.filter((x) => !/^Espaço sem dono entre vizinhos posteriores/.test(x));
  const naoResolvidos = [...apontados].filter((x) => !resolvidos.includes(x)).map((x) => `Espaço sem dono · ${x}`);
  const pend = [...restantes, ...naoResolvidos];
  return { espacos, auditoria: { notaMotor: auditoriaMotor.score, aprovadaMotor: auditoriaMotor.approved, pendenciasMotor: [...issuesMotor], espacosResolvidos: resolvidos, pendenciasRestantes: pend,
    aprovadaComMedidas: auditoriaMotor.approved || (pend.length === 0 && auditoriaMotor.score + resolvidos.length * CUSTO_ESPACO_NA_NOTA >= 70),
    notaSemCustoDosEspacosResolvidos: auditoriaMotor.score + resolvidos.length * CUSTO_ESPACO_NA_NOTA,
    observacao: "A aprovação do motor continua registrada como veio. 'aprovadaComMedidas' só vale quando todo espaço apontado foi MEDIDO como vão baixo e não restou outra pendência; a nota somada é estimativa (custo de 10 por espaço, constante do motor)." } };
}
