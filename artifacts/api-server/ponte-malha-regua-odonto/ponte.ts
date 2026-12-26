// PAXODONTO · ETAPA 2B · PONTE MALHA -> REGUA (adaptador isolado)
// Recebe MALHAS (dente e lente, em milimetros) + fronteira + parametros explicitos e DERIVA as entradas dos quatro medidores
// a partir da geometria. Nao recebe resultado pronto. Nao altera a malha original nem a face interna. Nao usa banco, IA nem rede.
//
// O que a malha alimenta de verdade:
//   FOLGA   : amostras de area na face interna da lente -> distancia ASSINADA exata ao dente (ponto-triangulo + pseudo-normal).
//   ENTRADA : triangulos do dente cobertos pela face interna (distancia <= coberturaMm) -> normais e areas do dente.
//   BERCO   : triangulos do dente em contato (distancia <= contatoMm) -> pontos, normais e areas.
//   BORDA   : arestas livres da face interna (margem da lente) x fronteira informada, nos dois sentidos, com a origem da fronteira.
// LIMITES (devolvidos em "limitacoes"): ENTRADA e translacao reta com normais locais do dente, sem vizinhos e sem giro;
// BERCO mede a forma do contato, nao atrito nem cimento; nenhum limite aqui e tolerancia clinica (tudo entra por parametro).
import {
  AREA_MINIMA_MM2, Superficie, amostrarSuperficie, aplicarMatriz, aplicarMatrizPonto, distanciaPontoSegmento, quantilPonderado, sha256Malha, validarRigida,
  type Mat16, type V3,
} from "./geometria";
import {
  ceuDeEntradaValidado, medirBercoValidado, medirBordaValidada, medirFolgaValidada, resultadoDaPecaValidado,
  type FaixaFolga, type LaudoBercoV, type LaudoBordaV, type LaudoEntradaV, type LaudoFolgaV, type Origem, type ParamEntrada, type Status, type TrechoBorda,
} from "./regua-validada";

export type { Mat16, V3, Status, Origem };
export interface VersaoMalha { id: string; sha256?: string }
export interface MalhaEntrada { vertices: ArrayLike<number>; triangulos: ArrayLike<number>; unidade: string; versao: VersaoMalha; transformacao?: Mat16 }
export interface LenteEntrada extends MalhaEntrada { /** indices dos triangulos da FACE INTERNA dentro de "triangulos" (obrigatorio; o adaptador nao adivinha) */ faceInterna: ArrayLike<number> }
export interface FronteiraEntrada { pontos: V3[]; fechada: boolean; origem: Origem | Origem[]; revisao?: { revisada: boolean; por?: string } }
export interface ParametrosPonte {
  regua: { folga: FaixaFolga; entrada: ParamEntrada; bercoLimiteRelativo: number; bercoLivresTolerados: number; bordaDesvioMaxMm: number };
  malha: {
    incertezaBaseMm: number; subdivisoes: number; passoAmostraMaxMm: number; coberturaMm: number; contatoMm: number; alinhamentoMaxMm: number;
    escalaMinMm: number; escalaMaxMm: number; passoBordaMm: number; permitirDenteAberto: boolean; toleranciaRigida: number; amostrasMax: number; paresMax: number;
  };
}
export interface EntradaPonte { dente: MalhaEntrada; lente: LenteEntrada; fronteira?: FronteiraEntrada | null; parametros: ParametrosPonte }

export type NomeMedidor = "FOLGA" | "ENTRADA" | "BERCO" | "BORDA";
export interface Medicao<L> { status: Status; motivo: string; alimentadoPelaMalha: boolean; laudo: L | null; limitacoes: string[] }
export interface ResultadoPonte {
  status: Status; motivoGeral: string | null;
  medidores: { FOLGA: Medicao<LaudoFolgaV>; ENTRADA: Medicao<LaudoEntradaV>; BERCO: Medicao<LaudoBercoV>; BORDA: Medicao<LaudoBordaV> };
  incerteza: { baseMm: number | null; passoAmostraMm: number | null };
  cobertura: {
    triangulosFaceInterna: number | null; amostrasFolga: number | null; areaFaceInternaMm2: number | null; passoAmostraMm: number | null;
    trianglesDenteCobertos: number | null; areaDenteCobertaMm2: number | null; areaDenteTotalMm2: number | null; fracaoDenteCobertaPct: number | null;
    trianglesDenteEmContato: number | null; areaDenteEmContatoMm2: number | null; trechosBorda: number | null;
  };
  alinhamento: { medianaAbsMm: number | null; maximoMm: number | null; limiteMm: number | null; ok: boolean | null };
  identidade: { dente: { id: string | null; sha256Calculado: string | null }; lente: { id: string | null; sha256Calculado: string | null; faceInternaSha256: string | null } };
  avisos: string[];
}

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const LIM = {
  FOLGA: ["Distancia assinada medida do ponto da face interna ao triangulo mais proximo do dente; sinal por pseudo-normal (exato em malha fechada orientada para fora)."],
  ENTRADA: ["Considera so translacao reta; nao mede insercao com giro.", "Usa a normal local dos triangulos do dente cobertos; nao enxerga dentes vizinhos nem gengiva (medidor VIZINHOS ainda nao existe).", "Cobertura e decidida por distancia (coberturaMm), nao por visibilidade."],
  BERCO: ["Mede a forma do contato (triangulos do dente dentro de contatoMm), nao o atrito nem o cimento.", "Simetria de revolucao deixa 1 direcao livre por construcao: quem decide se tolera e o parametro livresTolerados."],
  BORDA: ["A margem da lente e a fronteira livre da face interna; a fronteira e informada e NAO e descoberta pelo adaptador.", "Confianca herdada da origem da fronteira: HUMANO/ACORDO podem dar ENCAIXA; COLORACAO/GEOMETRIA no maximo AJUSTA; INCERTO/LEGADO ou sem revisao = NAO_MEDIDO."],
} as const;

const med = <L>(status: Status, motivo: string, alimentado: boolean, laudo: L | null, lim: readonly string[]): Medicao<L> => ({ status, motivo, alimentadoPelaMalha: alimentado, laudo, limitacoes: [...lim] });
const naoMedido = <L>(motivo: string, lim: readonly string[]): Medicao<L> => med<L>("NAO_MEDIDO", motivo, false, null, lim);

function resultadoVazio(motivo: string): ResultadoPonte {
  return {
    status: "NAO_MEDIDO", motivoGeral: motivo,
    medidores: { FOLGA: naoMedido(motivo, LIM.FOLGA), ENTRADA: naoMedido(motivo, LIM.ENTRADA), BERCO: naoMedido(motivo, LIM.BERCO), BORDA: naoMedido(motivo, LIM.BORDA) },
    incerteza: { baseMm: null, passoAmostraMm: null },
    cobertura: { triangulosFaceInterna: null, amostrasFolga: null, areaFaceInternaMm2: null, passoAmostraMm: null, trianglesDenteCobertos: null, areaDenteCobertaMm2: null, areaDenteTotalMm2: null, fracaoDenteCobertaPct: null, trianglesDenteEmContato: null, areaDenteEmContatoMm2: null, trechosBorda: null },
    alinhamento: { medianaAbsMm: null, maximoMm: null, limiteMm: null, ok: null },
    identidade: { dente: { id: null, sha256Calculado: null }, lente: { id: null, sha256Calculado: null, faceInternaSha256: null } },
    avisos: [],
  };
}

function validarParametros(p: unknown): string | null {
  const x = p as ParametrosPonte | undefined; if (!x || !x.regua || !x.malha) return "parametro_invalido:parametros";
  const m = x.malha, r = x.regua;
  const pos = (v: unknown): boolean => fin(v) && v > 0;
  const checks: [string, boolean][] = [
    ["malha.incertezaBaseMm", fin(m.incertezaBaseMm) && m.incertezaBaseMm >= 0], ["malha.subdivisoes", Number.isInteger(m.subdivisoes) && m.subdivisoes >= 1 && m.subdivisoes <= 16],
    ["malha.passoAmostraMaxMm", pos(m.passoAmostraMaxMm)], ["malha.coberturaMm", pos(m.coberturaMm)], ["malha.contatoMm", pos(m.contatoMm) && m.contatoMm <= m.coberturaMm],
    ["malha.alinhamentoMaxMm", pos(m.alinhamentoMaxMm)], ["malha.escalaMinMm", pos(m.escalaMinMm) && fin(m.escalaMaxMm) && m.escalaMaxMm > m.escalaMinMm], ["malha.passoBordaMm", pos(m.passoBordaMm)],
    ["malha.permitirDenteAberto", typeof m.permitirDenteAberto === "boolean"], ["malha.toleranciaRigida", pos(m.toleranciaRigida)],
    ["malha.amostrasMax", Number.isInteger(m.amostrasMax) && m.amostrasMax >= 6 && m.amostrasMax <= 100_000], ["malha.paresMax", pos(m.paresMax)],
    ["regua.folga", !!r.folga && fin(r.folga.minMm) && fin(r.folga.maxMm) && r.folga.maxMm > r.folga.minMm && fin(r.folga.areaForaToleradaPct)], ["regua.entrada", !!r.entrada && fin(r.entrada.coneMinGraus) && fin(r.entrada.areaRetentivaToleradaPct)],
    ["regua.bercoLimiteRelativo", pos(r.bercoLimiteRelativo) && r.bercoLimiteRelativo < 1], ["regua.bercoLivresTolerados", Number.isInteger(r.bercoLivresTolerados) && r.bercoLivresTolerados >= 0 && r.bercoLivresTolerados <= 6], ["regua.bordaDesvioMaxMm", pos(r.bordaDesvioMaxMm)],
  ];
  const ruim = checks.find((c) => !c[1]); return ruim ? `parametro_invalido:${ruim[0]}` : null;
}

interface Preparada { s: Superficie; sha: string; avisos: string[] }
function preparar(m: MalhaEntrada, nome: string, p: ParametrosPonte): Preparada | string {
  if (!m || typeof m !== "object") return `malha_${nome}_ausente`;
  if (m.unidade !== "mm") return `unidade_invalida:${nome}`;
  if (!m.versao || typeof m.versao.id !== "string" || m.versao.id.trim() === "") return `versao_sem_identidade:${nome}`;
  const v = m.vertices, t = m.triangulos;
  if (!v || !t || typeof v.length !== "number" || typeof t.length !== "number" || v.length < 9 || v.length % 3 !== 0 || t.length < 3 || t.length % 3 !== 0) return `malha_invalida:${nome}:formato`;
  for (let i = 0; i < v.length; i++) if (!fin(v[i])) return `malha_invalida:${nome}:vertice_nao_finito`;
  const nV = v.length / 3; for (let i = 0; i < t.length; i++) if (!Number.isInteger(t[i]) || t[i] < 0 || t[i] >= nV) return `malha_invalida:${nome}:indice_fora_da_faixa`;
  const sha = sha256Malha(v, t);
  if (m.versao.sha256 !== undefined && m.versao.sha256 !== sha) return `versao_divergente:${nome}`;
  const rig = validarRigida(m.transformacao, p.malha.toleranciaRigida); if (!rig.ok) return `${rig.motivo}:${nome}`;
  const s = new Superficie(aplicarMatriz(m.transformacao, v), t, false);
  if (s.triangulosValidos < 1) return `malha_invalida:${nome}:so_triangulos_degenerados`;
  if (s.estatistica.maiorExtensaoMm < p.malha.escalaMinMm || s.estatistica.maiorExtensaoMm > p.malha.escalaMaxMm) return `escala_implausivel:${nome}`;
  return { s, sha, avisos: [] };
}

function origemDoSegmento(origem: Origem | Origem[], i: number): Origem { return Array.isArray(origem) ? origem[i] : origem; }

export function medirEncaixe(e: EntradaPonte): ResultadoPonte {
  const bad = validarParametros(e?.parametros); if (bad) return resultadoVazio(bad);
  const P = e.parametros, M = P.malha, R = P.regua; const avisos: string[] = [];
  const dente = preparar(e.dente, "dente", P); if (typeof dente === "string") return resultadoVazio(dente);
  const lente = preparar(e.lente, "lente", P); if (typeof lente === "string") return resultadoVazio(lente);
  const base = resultadoVazio("pendente");
  base.identidade = { dente: { id: e.dente.versao.id, sha256Calculado: dente.sha }, lente: { id: e.lente.versao.id, sha256Calculado: lente.sha, faceInternaSha256: null } };
  const falha = (motivo: string, extra?: Partial<ResultadoPonte>): ResultadoPonte => ({ ...resultadoVazio(motivo), identidade: base.identidade, avisos, ...extra });

  // condicoes da malha do dente
  let dS = dente.s; const est = dS.estatistica;
  if (est.arestasNaoVariedade > 0) return falha("dente_malha_nao_variedade");
  const fechado = est.arestasAbertas === 0;
  if (!fechado && !M.permitirDenteAberto) return falha("dente_malha_aberta");
  if (!fechado) avisos.push("dente_aberto: sinal da distancia depende da orientacao informada (nao verificavel)");
  else if (est.volumeAssinadoMm3 < 0) { dS = dS.invertida(); avisos.push("dente_invertido: orientacao corrigida SOMENTE na copia interna"); }
  else if (est.volumeAssinadoMm3 === 0) return falha("dente_volume_nulo");
  if (est.triangulosDegenerados > 0) avisos.push(`dente_com_${est.triangulosDegenerados}_triangulos_degenerados_ignorados`);

  // face interna (informada, nunca adivinhada)
  const fi = e.lente.faceInterna;
  if (!fi || typeof fi.length !== "number" || fi.length < 1) return falha("face_interna_nao_informada");
  const vistos = new Set<number>(); for (let i = 0; i < fi.length; i++) { const f = fi[i]; if (!Number.isInteger(f) || f < 0 || f >= lente.s.nT || vistos.has(f)) return falha("face_interna_invalida"); vistos.add(f); }
  const faceS = lente.s.subconjunto(Array.from(fi)); const areaFace = Array.from({ length: faceS.nT }, (_, i) => faceS.area[i]).reduce((a, b) => a + b, 0);
  if (faceS.triangulosValidos < 1 || areaFace <= AREA_MINIMA_MM2) return falha("face_interna_sem_area");
  // impressao digital da face interna ORIGINAL (antes da transformacao): prova de que ela nao foi alterada
  const triOrig = new Uint32Array(fi.length * 3); for (let k = 0; k < fi.length; k++) for (let c = 0; c < 3; c++) triOrig[3 * k + c] = e.lente.triangulos[3 * fi[k] + c];
  base.identidade.lente.faceInternaSha256 = sha256Malha(e.lente.vertices, triOrig);

  // amostragem
  const amo = amostrarSuperficie(faceS, M.subdivisoes);
  const passo = Math.sqrt(areaFace / amo.pontos.length);
  const cobBase = { triangulosFaceInterna: faceS.triangulosValidos, amostrasFolga: amo.pontos.length, areaFaceInternaMm2: areaFace, passoAmostraMm: passo };
  if (amo.pontos.length > M.amostrasMax) return falha("amostras_demais", { cobertura: { ...base.cobertura, ...cobBase } });
  if (amo.pontos.length * dS.triangulosValidos > M.paresMax) return falha("malha_grande_demais_para_o_adaptador", { cobertura: { ...base.cobertura, ...cobBase } });
  if (passo > M.passoAmostraMaxMm) return falha("amostragem_grossa", { cobertura: { ...base.cobertura, ...cobBase }, incerteza: { baseMm: M.incertezaBaseMm, passoAmostraMm: passo } });

  // distancias assinadas (a unica fonte da FOLGA) + alinhamento
  const dist = amo.pontos.map((p) => dS.distanciaAssinada(p));
  if (!dist.every(fin)) return falha("distancia_nao_calculada");
  const abs = dist.map(Math.abs); const mediana = quantilPonderado(abs, amo.areas, 0.5); const maximo = Math.max(...abs);
  const cx = [0, 1, 2].every((k) => faceS.estatistica.caixa.min[k] <= dS.estatistica.caixa.max[k] + M.alinhamentoMaxMm && faceS.estatistica.caixa.max[k] >= dS.estatistica.caixa.min[k] - M.alinhamentoMaxMm);
  const alinhado = cx && mediana !== null && mediana <= M.alinhamentoMaxMm;
  const alinhamento = { medianaAbsMm: mediana, maximoMm: maximo, limiteMm: M.alinhamentoMaxMm, ok: alinhado };
  const cobertura0 = { ...base.cobertura, ...cobBase };
  const incerteza = { baseMm: M.incertezaBaseMm, passoAmostraMm: passo };
  if (!alinhado) return falha(cx ? "alinhamento_invalido:lente_longe_do_dente" : "alinhamento_invalido:caixas_disjuntas", { cobertura: cobertura0, alinhamento, incerteza });

  // FOLGA
  const lf = medirFolgaValidada(dist, amo.areas, R.folga, M.incertezaBaseMm);
  const FOLGA = med<LaudoFolgaV>(lf.status, lf.motivo, true, lf, LIM.FOLGA);

  // cobertura do dente pela face interna (para ENTRADA e BERCO)
  const cobertos: number[] = [], contato: number[] = []; let areaCob = 0, areaCont = 0;
  for (let f = 0; f < dS.nT; f++) {
    if (dS.area[f] <= AREA_MINIMA_MM2) continue;
    const d = faceS.distanciaSemSinal(dS.centroide(f));
    if (d <= M.coberturaMm) { cobertos.push(f); areaCob += dS.area[f]; }
    if (d <= M.contatoMm) { contato.push(f); areaCont += dS.area[f]; }
  }
  const cobertura = { ...cobertura0, trianglesDenteCobertos: cobertos.length, areaDenteCobertaMm2: areaCob, areaDenteTotalMm2: est.areaTotalMm2, fracaoDenteCobertaPct: (100 * areaCob) / est.areaTotalMm2, trianglesDenteEmContato: contato.length, areaDenteEmContatoMm2: areaCont };

  let ENTRADA: Medicao<LaudoEntradaV>;
  if (cobertos.length === 0) ENTRADA = med<LaudoEntradaV>("NAO_MEDIDO", "sem_cobertura_do_dente", true, null, LIM.ENTRADA);
  else { const l = ceuDeEntradaValidado(cobertos.map((f) => dS.normal(f)), cobertos.map((f) => dS.area[f]), R.entrada); ENTRADA = med(l.status, l.motivo, true, l, LIM.ENTRADA); }

  let BERCO: Medicao<LaudoBercoV>;
  if (contato.length < 6) BERCO = med<LaudoBercoV>("NAO_MEDIDO", "sem_contato_suficiente_dentro_do_limiar", true, null, LIM.BERCO);
  else { const l = medirBercoValidado(contato.map((f) => dS.centroide(f)), contato.map((f) => dS.normal(f)), contato.map((f) => dS.area[f]), R.bercoLimiteRelativo, R.bercoLivresTolerados); BERCO = med(l.status, l.motivo, true, l, LIM.BERCO); }

  // BORDA
  const BORDA = medirBordaDaMalha(e, faceS, dS, M, R, avisos);
  const trechos = BORDA.trechos;
  const status = resultadoDaPecaValidado([FOLGA.status, ENTRADA.status, BERCO.status, BORDA.medicao.status]);
  return {
    status, motivoGeral: null, medidores: { FOLGA, ENTRADA, BERCO, BORDA: BORDA.medicao }, incerteza, alinhamento, avisos,
    cobertura: { ...cobertura, trechosBorda: trechos }, identidade: base.identidade,
  };
}

function medirBordaDaMalha(e: EntradaPonte, faceS: Superficie, dS: Superficie, M: ParametrosPonte["malha"], R: ParametrosPonte["regua"], avisos: string[]): { medicao: Medicao<LaudoBordaV>; trechos: number | null } {
  const sem = (motivo: string): { medicao: Medicao<LaudoBordaV>; trechos: number | null } => ({ medicao: med<LaudoBordaV>("NAO_MEDIDO", motivo, false, null, LIM.BORDA), trechos: null });
  const fr = e.fronteira;
  if (!fr) return sem("fronteira_ausente");
  if (!Array.isArray(fr.pontos) || fr.pontos.length < 3 || !fr.pontos.every((p) => Array.isArray(p) && p.length === 3 && p.every(fin))) return sem("fronteira_invalida:pontos");
  if (typeof fr.fechada !== "boolean") return sem("fronteira_invalida:fechada");
  const nSeg = fr.fechada ? fr.pontos.length : fr.pontos.length - 1;
  if (Array.isArray(fr.origem) ? fr.origem.length !== nSeg || fr.origem.some((o) => !["HUMANO", "ACORDO", "COLORACAO", "GEOMETRIA", "LEGADO", "INCERTO"].includes(o)) : !["HUMANO", "ACORDO", "COLORACAO", "GEOMETRIA", "LEGADO", "INCERTO"].includes(fr.origem as string)) return sem("fronteira_invalida:origem");
  if (!fr.revisao || fr.revisao.revisada !== true) return sem("fronteira_sem_revisao");
  // a fronteira pertence ao dente: ela anda com a transformacao do dente
  const pts = fr.pontos.map((p) => aplicarMatrizPonto(e.dente.transformacao, p));
  const seg: [V3, V3, Origem][] = []; for (let i = 0; i < nSeg; i++) seg.push([pts[i], pts[(i + 1) % pts.length], origemDoSegmento(fr.origem, i)]);
  const naSuperficie = pts.map((p) => Math.abs(dS.distanciaAssinada(p)));
  if (!naSuperficie.every(fin)) return sem("fronteira_invalida:distancia");
  const medianaFr = quantilPonderado(naSuperficie, naSuperficie.map(() => 1), 0.5);
  if (medianaFr === null || medianaFr > M.alinhamentoMaxMm) return sem("fronteira_fora_do_dente");
  // margem da lente = arestas livres da face interna
  const cont = new Map<number, number>(); const nV = faceS.nV; const ch = (i: number, j: number): number => (i < j ? i * nV + j : j * nV + i);
  for (let f = 0; f < faceS.nT; f++) { const a = faceS.t[3 * f], b = faceS.t[3 * f + 1], c = faceS.t[3 * f + 2]; for (const [i, j] of [[a, b], [b, c], [c, a]] as const) cont.set(ch(i, j), (cont.get(ch(i, j)) ?? 0) + 1); }
  const livres: [V3, V3][] = []; for (const [k, c] of cont) if (c === 1) { const i = Math.floor(k / nV), j = k % nV; livres.push([faceS.ponto(i), faceS.ponto(j)]); }
  if (livres.length === 0) return sem("margem_da_lente_indefinida");
  const trechos: TrechoBorda[] = [];
  const amostrarSegmento = (a: V3, b: V3): { p: V3; w: number }[] => { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const n = Math.max(1, Math.ceil(L / M.passoBordaMm)); const out: { p: V3; w: number }[] = []; for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; out.push({ p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])], w: L / n }); } return out; };
  for (const [a, b] of livres) for (const { p, w } of amostrarSegmento(a, b)) {
    let melhor = Infinity, o: Origem = "INCERTO"; for (const [s0, s1, org] of seg) { const d = distanciaPontoSegmento(p, s0, s1).d; if (d < melhor) { melhor = d; o = org; } }
    if (w > 0) trechos.push({ comprimentoMm: w, desvioMm: melhor, origem: o });
  }
  for (const [s0, s1, org] of seg) for (const { p, w } of amostrarSegmento(s0, s1)) {
    let melhor = Infinity; for (const [a, b] of livres) melhor = Math.min(melhor, distanciaPontoSegmento(p, a, b).d);
    if (w > 0) trechos.push({ comprimentoMm: w, desvioMm: melhor, origem: org });
  }
  void avisos;
  const l = medirBordaValidada(trechos, R.bordaDesvioMaxMm, M.incertezaBaseMm);
  return { medicao: med(l.status, l.motivo, true, l, LIM.BORDA), trechos: trechos.length };
}
