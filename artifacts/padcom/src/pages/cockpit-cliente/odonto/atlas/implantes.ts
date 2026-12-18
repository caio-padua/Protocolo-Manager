// Atlas 4D — implantes, pinos e coroa. Regras puras (sem three): catálogo, encaixe por posição, ajustes e alertas.
// PROCEDÊNCIA: catálogo de tipos e materiais PORTADO sem mudança de valores de src/lib/implants.ts do projeto
// DRESTEVES (autoria Dr. Caio Pádua / DRESTEVES). Posição proposta no atlas é REFERÊNCIA, não medida cirúrgica.
import quadros from "./quadrosDentes.json";

export type FormaImplante = "conico" | "cilindrico" | "basal" | "subperiosteo";
export interface TipoImplante { id: string; rotulo: string; forma: FormaImplante; diametro: number; comprimento: number; inclinacao: number; arcadas: ReadonlyArray<"superior" | "inferior">; posicoes: ReadonlyArray<number>; nota: string }
export interface MaterialImplante { id: string; rotulo: string; cor: string; metal: boolean; pecaUnica: boolean }

const todas = [1, 2, 3, 4, 5, 6, 7, 8];
const ambas: ReadonlyArray<"superior" | "inferior"> = ["superior", "inferior"];
export const TIPOS_IMPLANTE: ReadonlyArray<TipoImplante> = [
  { id: "conico", rotulo: "Cônico · rosca", forma: "conico", diametro: 4.1, comprimento: 11.5, inclinacao: 0, arcadas: ambas, posicoes: todas, nota: "Estabilidade primária · alvéolo pós-extração" },
  { id: "cilindrico", rotulo: "Cilíndrico · rosca paralela", forma: "cilindrico", diametro: 4.1, comprimento: 10, inclinacao: 0, arcadas: ambas, posicoes: todas, nota: "Osso denso · fresagem previsível" },
  { id: "estreito", rotulo: "Estreito", forma: "conico", diametro: 3.3, comprimento: 11.5, inclinacao: 0, arcadas: ambas, posicoes: [1, 2, 3, 4, 5], nota: "Pouco espaço · incisivos" },
  { id: "largo", rotulo: "Largo", forma: "conico", diametro: 5, comprimento: 10, inclinacao: 0, arcadas: ambas, posicoes: [6, 7, 8], nota: "Molares · alvéolo amplo" },
  { id: "curto", rotulo: "Curto", forma: "cilindrico", diametro: 5, comprimento: 6, inclinacao: 0, arcadas: ambas, posicoes: [4, 5, 6, 7, 8], nota: "Pouca altura óssea · evita seio e nervo" },
  { id: "zigomatico", rotulo: "Zigomático", forma: "cilindrico", diametro: 4, comprimento: 40, inclinacao: 40, arcadas: ["superior"], posicoes: [4, 5, 6], nota: "Maxila atrófica · ancora no osso zigomático" },
  { id: "pterigoide", rotulo: "Pterigoide", forma: "conico", diametro: 4, comprimento: 18, inclinacao: 45, arcadas: ["superior"], posicoes: [7, 8], nota: "Túber da maxila · ancora na placa pterigoide" },
  { id: "basal", rotulo: "Basal · discos", forma: "basal", diametro: 7, comprimento: 10, inclinacao: 0, arcadas: ambas, posicoes: todas, nota: "Ancoragem cortical lateral" },
  { id: "subperiosteo", rotulo: "Subperiosteal · ganchos", forma: "subperiosteo", diametro: 4, comprimento: 5, inclinacao: 0, arcadas: ambas, posicoes: todas, nota: "Estrutura sobre o osso · sem rosca" },
];
export const MATERIAIS_IMPLANTE: ReadonlyArray<MaterialImplante> = [
  { id: "ti4", rotulo: "Titânio grau 4", cor: "#9ba1a8", metal: true, pecaUnica: false },
  { id: "ti5", rotulo: "Titânio grau 5", cor: "#868c95", metal: true, pecaUnica: false },
  { id: "tizr", rotulo: "Titânio-zircônio", cor: "#b0b2bd", metal: true, pecaUnica: false },
  { id: "zirconia", rotulo: "Zircônia · cerâmica", cor: "#f3efe6", metal: false, pecaUnica: true },
];
export const MATERIAIS_PINO = [
  { id: "fibra", rotulo: "Fibra de vidro", cor: "#e8e2cf" },
  { id: "titanio", rotulo: "Titânio", cor: "#9ba1a8" },
] as const;

export const FDI_ATLAS: readonly number[] = Object.keys(quadros).map(Number).sort((a, b) => a - b);
export const arcadaDe = (fdi: number): "superior" | "inferior" => (Math.floor(fdi / 10) <= 2 ? "superior" : "inferior");
const posicao = (fdi: number): number => fdi % 10;

export function tipoCabe(tipoId: string, fdi: number): boolean {
  const t = TIPOS_IMPLANTE.find((x) => x.id === tipoId); if (!t) return false;
  return t.arcadas.includes(arcadaDe(fdi)) && t.posicoes.includes(posicao(fdi));
}
export function materialCabe(materialId: string, tipoId: string): boolean {
  const m = MATERIAIS_IMPLANTE.find((x) => x.id === materialId), t = TIPOS_IMPLANTE.find((x) => x.id === tipoId); if (!m || !t) return false;
  return !m.pecaUnica || ((t.forma === "conico" || t.forma === "cilindrico") && t.inclinacao === 0);
}
export function implanteRecomendado(fdi: number): string { const p = posicao(fdi); return p <= 2 ? "estreito" : p <= 5 ? "conico" : "largo"; }
/** Lado da inclinação de peças anguladas: quadrantes 1 e 4 (direita do paciente) inclinam para -1. */
export const ladoInclinacao = (fdi: number): number => { const q = Math.floor(fdi / 10); return q === 1 || q === 4 ? -1 : 1; };

export interface Ajuste { xMm: number; yMm: number; zMm: number; inclXGraus: number; inclYGraus: number }
export const AJUSTE_ZERO: Ajuste = { xMm: 0, yMm: 0, zMm: 0, inclXGraus: 0, inclYGraus: 0 };
/** Peça colocada: tipo e material do catálogo, medidas editáveis, ajustes reversíveis. */
export interface ImplanteColocado {
  tipo: string; material: string; coroa: boolean; diametroMm: number; comprimentoMm: number;
  profundidadeMm: number; assentoMm: number; ajuste: Ajuste;
}
export interface PinoColocado { material: string; diametroMm: number; comprimentoMm: number }
export const PLATAFORMA_ABAIXO_DA_JUNCAO_MM = 2;

export function novoImplante(fdi: number, coroa = true): ImplanteColocado {
  const id = implanteRecomendado(fdi); const t = TIPOS_IMPLANTE.find((x) => x.id === id)!;
  return { tipo: id, material: "ti5", coroa, diametroMm: t.diametro, comprimentoMm: t.comprimento, profundidadeMm: 0, assentoMm: 1.5, ajuste: { ...AJUSTE_ZERO } };
}
export function novoPino(fdi: number): PinoColocado { const ext = (quadros as Record<string, { extract: number }>)[String(fdi)]?.extract ?? 2; return { material: "fibra", diametroMm: 1.4, comprimentoMm: Math.round(ext * 10 * 0.5 * 2) / 2 }; }

/** Limites das medidas editáveis (mm e graus). Valor fora da faixa é corrigido, nunca aceito. */
export const LIMITES = { diametro: [2.5, 8] as const, comprimento: [4, 40] as const, profundidade: [-2, 3] as const, assento: [0.5, 4] as const, deslocamento: [-2, 2] as const, inclinacao: [-45, 45] as const };
export const limitar = (v: number, [a, b]: readonly [number, number]): number => (Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : a);
export function normalizarImplante(i: ImplanteColocado): ImplanteColocado {
  return {
    ...i, diametroMm: limitar(i.diametroMm, LIMITES.diametro), comprimentoMm: limitar(i.comprimentoMm, LIMITES.comprimento), profundidadeMm: limitar(i.profundidadeMm, LIMITES.profundidade), assentoMm: limitar(i.assentoMm, LIMITES.assento),
    ajuste: { xMm: limitar(i.ajuste.xMm, LIMITES.deslocamento), yMm: limitar(i.ajuste.yMm, LIMITES.deslocamento), zMm: limitar(i.ajuste.zMm, LIMITES.deslocamento), inclXGraus: limitar(i.ajuste.inclXGraus, LIMITES.inclinacao), inclYGraus: limitar(i.ajuste.inclYGraus, LIMITES.inclinacao) },
  };
}

// ---------- geometria do quadro do dente (unidade do atlas = 10 mm) ----------
export type V3 = [number, number, number];
export interface QuadroDente { origem: V3; eixo: V3; mesial: V3; vestibular: V3; apice: V3; raizCm: number }
export const UNIDADE_MM = 0.1; // 1 mm = 0,1 unidade do atlas
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function quadroDe(fdi: number): QuadroDente | null {
  const q = (quadros as unknown as Record<string, { origin: V3; axis: V3; mesial: V3; buccal: V3; apex: V3; extract: number }>)[String(fdi)]; if (!q) return null;
  const eixo = norm(q.axis); const mesial = norm(sub(q.mesial, [eixo[0] * dot(q.mesial, eixo), eixo[1] * dot(q.mesial, eixo), eixo[2] * dot(q.mesial, eixo)]));
  return { origem: q.origin, eixo, mesial, vestibular: norm(q.buccal), apice: q.apex, raizCm: q.extract };
}
/** Base ortonormal direita (x mesial, y eixo da coroa, z = x × y) usada para orientar peças. */
export function baseDoQuadro(q: QuadroDente): { x: V3; y: V3; z: V3 } { const z = norm(cross(q.mesial, q.eixo)); return { x: q.mesial, y: q.eixo, z }; }

/** Eixo efetivo do implante: eixo do dente girado pelos ajustes (graus) e pela inclinação do tipo. */
export function eixoDoImplante(fdi: number, i: ImplanteColocado): V3 | null {
  const q = quadroDe(fdi); if (!q) return null; const b = baseDoQuadro(q); const t = TIPOS_IMPLANTE.find((x) => x.id === i.tipo);
  const gx = ((i.ajuste.inclXGraus) * Math.PI) / 180, gy = ((i.ajuste.inclYGraus + (t ? t.inclinacao * ladoInclinacao(fdi) : 0)) * Math.PI) / 180;
  // inclinação X gira em torno de z (mesio-distal); inclinação Y gira em torno de x (vestíbulo-lingual)
  let v: V3 = [0, 1, 0];
  v = [v[0] * Math.cos(gx) - v[1] * Math.sin(gx), v[0] * Math.sin(gx) + v[1] * Math.cos(gx), v[2]];
  v = [v[0], v[1] * Math.cos(gy) - v[2] * Math.sin(gy), v[1] * Math.sin(gy) + v[2] * Math.cos(gy)];
  return norm([b.x[0] * v[0] + b.y[0] * v[1] + b.z[0] * v[2], b.x[1] * v[0] + b.y[1] * v[1] + b.z[1] * v[2], b.x[2] * v[0] + b.y[2] * v[1] + b.z[2] * v[2]]);
}
/** Centro da plataforma (unidades do atlas): 2 mm abaixo da junção, com profundidade e deslocamentos. */
export function plataformaDe(fdi: number, i: ImplanteColocado): V3 | null {
  const q = quadroDe(fdi); if (!q) return null; const b = baseDoQuadro(q);
  let p = add(q.origem, q.eixo, -(PLATAFORMA_ABAIXO_DA_JUNCAO_MM + i.profundidadeMm + i.ajuste.yMm) * UNIDADE_MM);
  p = add(p, b.x, i.ajuste.xMm * UNIDADE_MM); p = add(p, b.z, i.ajuste.zMm * UNIDADE_MM); return p;
}
export function pontaDe(fdi: number, i: ImplanteColocado): V3 | null {
  const p = plataformaDe(fdi, i), e = eixoDoImplante(fdi, i); if (!p || !e) return null; return add(p, e, -i.comprimentoMm * UNIDADE_MM);
}

/** Distância de um ponto a um segmento (mesma unidade dos argumentos). */
export function distanciaPontoSegmento(p: V3, a: V3, b: V3): number {
  const ab = sub(b, a), t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / (dot(ab, ab) || 1))); return Math.hypot(...sub(p, add(a, ab, t)));
}
export type CaixaSeio = { min: V3; max: V3 };
export interface Alerta { id: string; gravidade: "atencao" | "impeditivo"; texto: string }
const vizinhosDe = (fdi: number): number[] => {
  const q = Math.floor(fdi / 10), p = fdi % 10, r: number[] = [];
  if (p > 1) r.push(q * 10 + p - 1); if (p < 8) r.push(q * 10 + p + 1);
  if (p === 1) r.push(({ 1: 2, 2: 1, 3: 4, 4: 3 } as Record<number, number>)[q]! * 10 + 1);
  return r;
};
export const DISTANCIA_MINIMA_VIZINHO_MM = 1.5;
/** Alertas de interferência. Medidas do atlas são de referência; nenhum alerta substitui planejamento por imagem do cliente. */
export function alertasDoImplante(fdi: number, i: ImplanteColocado, seios: CaixaSeio[], outros: Record<number, ImplanteColocado> = {}): Alerta[] {
  const out: Alerta[] = []; const p = plataformaDe(fdi, i), tip = pontaDe(fdi, i); if (!p || !tip) return [{ id: "sem-quadro", gravidade: "impeditivo", texto: "Dente sem quadro de referência no atlas." }];
  if (!tipoCabe(i.tipo, fdi)) out.push({ id: "tipo-posicao", gravidade: "impeditivo", texto: "Este tipo de implante não é usado nesta posição." });
  if (!materialCabe(i.material, i.tipo)) out.push({ id: "material-tipo", gravidade: "impeditivo", texto: "Zircônia só existe em peça única cônica ou cilíndrica sem inclinação." });
  for (const n of vizinhosDe(fdi)) {
    const f = quadroDe(n); if (!f) continue;
    const dMm = (Math.min(distanciaPontoSegmento(p, f.origem, f.apice), distanciaPontoSegmento(tip, f.origem, f.apice), distanciaPontoSegmento([(p[0] + tip[0]) / 2, (p[1] + tip[1]) / 2, (p[2] + tip[2]) / 2], f.origem, f.apice))) / UNIDADE_MM - i.diametroMm / 2;
    if (dMm < DISTANCIA_MINIMA_VIZINHO_MM) out.push({ id: `raiz-${n}`, gravidade: dMm < 0.5 ? "impeditivo" : "atencao", texto: `Raiz do dente ${n} a ${dMm.toFixed(1).replace(".", ",")} mm da parede do implante (mínimo de referência ${String(DISTANCIA_MINIMA_VIZINHO_MM).replace(".", ",")} mm).` });
    if (outros[n]) out.push({ id: `implante-${n}`, gravidade: "atencao", texto: `Há implante proposto vizinho no dente ${n}.` });
  }
  if (arcadaDe(fdi) === "superior") for (const s of seios) {
    const dentro = tip.every((v, k) => v >= s.min[k]! && v <= s.max[k]!);
    if (dentro) out.push({ id: "seio", gravidade: "atencao", texto: "A ponta do implante entra na caixa do seio maxilar do atlas: conferir altura óssea em tomografia." });
  } else out.push({ id: "canal", gravidade: "atencao", texto: "Canal mandibular não está modelado no atlas: conferir distância em tomografia." });
  const t = TIPOS_IMPLANTE.find((x) => x.id === i.tipo);
  if (t && t.inclinacao === 0 && Math.hypot(i.ajuste.inclXGraus, i.ajuste.inclYGraus) > 25) out.push({ id: "inclinacao", gravidade: "atencao", texto: "Inclinação acima de 25 graus em peça reta." });
  return out;
}
export function alertasDoPino(fdi: number, p: PinoColocado): Alerta[] {
  const q = quadroDe(fdi); if (!q) return [{ id: "sem-quadro", gravidade: "impeditivo", texto: "Dente sem quadro de referência." }];
  const out: Alerta[] = []; const raizMm = q.raizCm * 10;
  if (p.comprimentoMm > raizMm * (2 / 3)) out.push({ id: "pino-longo", gravidade: "atencao", texto: `Pino acima de dois terços da raiz (${(raizMm * 2 / 3).toFixed(1).replace(".", ",")} mm): risco de fratura e de perfuração.` });
  if (p.diametroMm > 2) out.push({ id: "pino-largo", gravidade: "atencao", texto: "Pino com mais de 2 mm de diâmetro enfraquece a raiz." });
  return out;
}

// ---------- projeto, histórico e conflito pino x implante ----------
export interface LenteParams {
  modo: "sem" | "com" | "comparar"; margemMm: number; curvaMargem: number; espCervicalMm: number; espMediaMm: number; espIncisalMm: number;
  translucidez: number; mapa: boolean; contorno: boolean;
}
export const LENTE_PADRAO: LenteParams = { modo: "com", margemMm: 0.6, curvaMargem: 0.5, espCervicalMm: 0.3, espMediaMm: 0.5, espIncisalMm: 0.7, translucidez: 0.35, mapa: false, contorno: true };
export const LIMITES_LENTE = { margem: [0, 3] as const, curva: [0, 1] as const, esp: [0.2, 1.2] as const, transl: [0, 1] as const };
export function normalizarLente(l: LenteParams): LenteParams {
  const modo = l.modo === "sem" || l.modo === "comparar" ? l.modo : "com";
  return { ...l, modo, margemMm: limitar(l.margemMm, LIMITES_LENTE.margem), curvaMargem: limitar(l.curvaMargem, LIMITES_LENTE.curva), espCervicalMm: limitar(l.espCervicalMm, LIMITES_LENTE.esp), espMediaMm: limitar(l.espMediaMm, LIMITES_LENTE.esp), espIncisalMm: limitar(l.espIncisalMm, LIMITES_LENTE.esp), translucidez: limitar(l.translucidez, LIMITES_LENTE.transl), mapa: l.mapa === true, contorno: l.contorno !== false };
}
export interface ProjetoAtlas {
  implantes: Record<number, ImplanteColocado>; pinos: Record<number, PinoColocado>; lentes: Record<number, LenteParams>;
  cortarNoImplante: boolean;
}
export const PROJETO_VAZIO: ProjetoAtlas = { implantes: {}, pinos: {}, lentes: {}, cortarNoImplante: false };
export const clonarProjeto = (p: ProjetoAtlas): ProjetoAtlas => JSON.parse(JSON.stringify(p)) as ProjetoAtlas;

/** Um dente não pode ter pino intrarradicular e implante: raiz intacta nunca recebe implante. */
export function conflitoPinoImplante(p: ProjetoAtlas, fdi: number): string | null {
  if (p.pinos[fdi] && p.implantes[fdi]) return `Dente ${fdi}: pino intrarradicular (raiz presente) e implante (raiz substituída) não coexistem.`;
  return null;
}
export function colocarImplante(p: ProjetoAtlas, fdi: number, i: ImplanteColocado): ProjetoAtlas {
  if (!quadroDe(fdi)) return p; const n = clonarProjeto(p); n.implantes[fdi] = normalizarImplante(i); delete n.pinos[fdi]; return n; // implante substitui a raiz: o pino sai
}
export function colocarPino(p: ProjetoAtlas, fdi: number, pino: PinoColocado): ProjetoAtlas {
  if (!quadroDe(fdi)) return p; const n = clonarProjeto(p); n.pinos[fdi] = { ...pino, diametroMm: limitar(pino.diametroMm, [0.8, 3]), comprimentoMm: limitar(pino.comprimentoMm, [3, 20]) }; delete n.implantes[fdi]; return n;
}
export function retirarPeca(p: ProjetoAtlas, fdi: number): ProjetoAtlas { const n = clonarProjeto(p); delete n.implantes[fdi]; delete n.pinos[fdi]; return n; }
export function definirLente(p: ProjetoAtlas, fdi: number, l: LenteParams): ProjetoAtlas {
  if (!quadroDe(fdi)) return p; const n = clonarProjeto(p); n.lentes[fdi] = normalizarLente(l); return n; // modo "sem" mantém os parâmetros: nunca apaga o projeto
}
export function lerProjeto(o: unknown): ProjetoAtlas {
  const r = (o ?? {}) as Partial<ProjetoAtlas>; const p = clonarProjeto(PROJETO_VAZIO); p.cortarNoImplante = r.cortarNoImplante === true;
  for (const [k, v] of Object.entries(r.implantes ?? {})) if (quadroDe(Number(k)) && v) p.implantes[Number(k)] = normalizarImplante({ ...novoImplante(Number(k)), ...(v as ImplanteColocado), ajuste: { ...AJUSTE_ZERO, ...((v as ImplanteColocado).ajuste ?? {}) } });
  for (const [k, v] of Object.entries(r.pinos ?? {})) if (quadroDe(Number(k)) && v && !p.implantes[Number(k)]) p.pinos[Number(k)] = { ...novoPino(Number(k)), ...(v as PinoColocado) };
  for (const [k, v] of Object.entries(r.lentes ?? {})) if (quadroDe(Number(k)) && v) p.lentes[Number(k)] = normalizarLente({ ...LENTE_PADRAO, ...(v as LenteParams) });
  return p;
}
/** Histórico para desfazer e refazer; cada alteração gera um estado novo. */
export interface Historico { passado: ProjetoAtlas[]; atual: ProjetoAtlas; futuro: ProjetoAtlas[] }
export const iniciarHistorico = (p: ProjetoAtlas = PROJETO_VAZIO): Historico => ({ passado: [], atual: p, futuro: [] });
export function aplicarHistorico(h: Historico, novo: ProjetoAtlas): Historico { return novo === h.atual ? h : { passado: [...h.passado.slice(-49), h.atual], atual: novo, futuro: [] }; }
export function desfazer(h: Historico): Historico { const a = h.passado.at(-1); return a ? { passado: h.passado.slice(0, -1), atual: a, futuro: [h.atual, ...h.futuro] } : h; }
export function refazer(h: Historico): Historico { const [f, ...r] = h.futuro; return f ? { passado: [...h.passado, h.atual], atual: f, futuro: r } : h; }

/** Exemplo anatômico independente de paciente: lente no 11 e proposta de implante com coroa no 16. */
export function exemploImplanteELente(): ProjetoAtlas {
  let p = colocarImplante(PROJETO_VAZIO, 16, novoImplante(16, true));
  p = definirLente(p, 11, { ...LENTE_PADRAO, modo: "com" }); p.cortarNoImplante = true; return p;
}
