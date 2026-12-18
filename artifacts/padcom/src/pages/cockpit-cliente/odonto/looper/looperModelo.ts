// PAXTER LOOPER — controle visual de iluminação das vistas 3D odontológicas. Regras puras (sem three).
// Luz e fundo só mudam a APRESENTAÇÃO: medidas, texturas originais, cores registradas e exportação geométrica não são tocadas.
export type PresetId = "branco_clinico" | "branco_suave" | "estudio_escuro" | "fotoforo" | "contraluz" | "cinematico" | "inspecao";
export type LuzId = "frontal" | "lateral" | "superior" | "posterior";
export interface LuzIndividual { ligada: boolean; intensidade: number; direcao: number; suavidade: number }
export interface Orbita { ativa: boolean; pausada: boolean; angulo: number; velocidade: number }
export interface LuzParams {
  preset: PresetId; fundo: string; degrade: boolean; fotoforo: boolean; contraluz: boolean;
  luzes: Record<LuzId, LuzIndividual>; temperatura: number; exposicao: number; contraste: number; sombraContato: number; brilhoGengiva: number; translucidezEsmalte: number; orbita: Orbita;
}
export interface PresetDef { id: PresetId; nome: string; icone: string; resumo: string }
export const PRESETS: ReadonlyArray<PresetDef> = [
  { id: "branco_clinico", nome: "Branco clínico", icone: "◯", resumo: "Fundo branco puro, luz neutra e uniforme" },
  { id: "branco_suave", nome: "Branco suave", icone: "◐", resumo: "Branco com degradê leve" },
  { id: "estudio_escuro", nome: "Estúdio escuro", icone: "●", resumo: "Grafite com penumbra" },
  { id: "fotoforo", nome: "Fotóforo", icone: "✦", resumo: "Luz frontal presa à câmera" },
  { id: "contraluz", nome: "Contraluz", icone: "☼", resumo: "Luz posterior com recorte de silhueta" },
  { id: "cinematico", nome: "Cinemático", icone: "◈", resumo: "Luz principal e preenchimento" },
  { id: "inspecao", nome: "Inspeção", icone: "▤", resumo: "Cinza neutro com luz rasante" },
];
export const LUZES: ReadonlyArray<{ id: LuzId; nome: string }> = [{ id: "frontal", nome: "Frontal" }, { id: "lateral", nome: "Lateral" }, { id: "superior", nome: "Superior" }, { id: "posterior", nome: "Posterior" }];

const L = (ligada: boolean, intensidade: number, direcao: number, suavidade = 0.5): LuzIndividual => ({ ligada, intensidade, direcao, suavidade });
const base = (): Omit<LuzParams, "preset" | "fundo" | "degrade" | "fotoforo" | "contraluz" | "luzes"> => ({ temperatura: 5600, exposicao: 0, contraste: 0.5, sombraContato: 0.35, brilhoGengiva: 0.5, translucidezEsmalte: 0.5, orbita: { ativa: false, pausada: false, angulo: 0, velocidade: 30 } });

export function paramsDoPreset(id: PresetId): LuzParams {
  const b = base();
  switch (id) {
    case "branco_clinico": return { ...b, preset: id, fundo: "#ffffff", degrade: false, fotoforo: false, contraluz: false, luzes: { frontal: L(true, 0.9, 0, 0.8), lateral: L(true, 0.45, 60, 0.8), superior: L(true, 0.6, 0, 0.7), posterior: L(false, 0.3, 0, 0.5) }, sombraContato: 0.3 };
    case "branco_suave": return { ...b, preset: id, fundo: "#ffffff", degrade: true, fotoforo: false, contraluz: false, luzes: { frontal: L(true, 0.8, -15, 0.9), lateral: L(true, 0.5, 70, 0.9), superior: L(true, 0.55, 0, 0.8), posterior: L(false, 0.3, 0, 0.5) }, temperatura: 5200, sombraContato: 0.4 };
    case "estudio_escuro": return { ...b, preset: id, fundo: "#23272e", degrade: true, fotoforo: false, contraluz: false, luzes: { frontal: L(true, 0.8, 20, 0.5), lateral: L(true, 0.6, -70, 0.5), superior: L(true, 0.5, 0, 0.5), posterior: L(false, 0.3, 0, 0.5) }, temperatura: 5000, contraste: 0.65, sombraContato: 0.5 };
    case "fotoforo": return { ...b, preset: id, fundo: "#ffffff", degrade: false, fotoforo: true, contraluz: false, luzes: { frontal: L(true, 1.1, 0, 0.6), lateral: L(false, 0.3, 60, 0.6), superior: L(false, 0.3, 0, 0.6), posterior: L(false, 0.3, 0, 0.5) }, sombraContato: 0.2 };
    case "contraluz": return { ...b, preset: id, fundo: "#cfd5de", degrade: true, fotoforo: false, contraluz: true, luzes: { frontal: L(true, 0.35, 0, 0.9), lateral: L(false, 0.3, 60, 0.6), superior: L(true, 0.3, 0, 0.8), posterior: L(true, 1.7, 0, 0.25) }, contraste: 0.7, temperatura: 6200 };
    case "cinematico": return { ...b, preset: id, fundo: "#2b303a", degrade: true, fotoforo: false, contraluz: false, luzes: { frontal: L(true, 0.35, -10, 0.8), lateral: L(true, 1.4, 55, 0.3), superior: L(true, 0.3, 0, 0.7), posterior: L(true, 0.6, 20, 0.4) }, temperatura: 4600, contraste: 0.75, sombraContato: 0.55 };
    case "inspecao": return { ...b, preset: id, fundo: "#8c9096", degrade: false, fotoforo: false, contraluz: false, luzes: { frontal: L(false, 0.3, 0, 0.5), lateral: L(true, 1.5, 82, 0.1), superior: L(true, 0.35, 0, 0.6), posterior: L(false, 0.3, 0, 0.5) }, contraste: 0.8, temperatura: 5600, sombraContato: 0.15 };
  }
}
export const PARAMS_PADRAO: LuzParams = paramsDoPreset("branco_clinico");

const lim = (v: unknown, a: number, b: number, pad: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : pad);
const hex = (v: unknown, pad: string): string => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : pad);
/** Valida e corrige um arquivo de luz (favorito, modelo salvo): valor fora da faixa é corrigido, nunca aceito. */
export function normalizarLuz(o: unknown): LuzParams {
  const r = (o ?? {}) as Partial<LuzParams>; const id = PRESETS.some((p) => p.id === r.preset) ? (r.preset as PresetId) : "branco_clinico"; const b = paramsDoPreset(id);
  const luz = (k: LuzId): LuzIndividual => { const x = (r.luzes?.[k] ?? {}) as Partial<LuzIndividual>; const d = b.luzes[k]; return { ligada: typeof x.ligada === "boolean" ? x.ligada : d.ligada, intensidade: lim(x.intensidade, 0, 2, d.intensidade), direcao: lim(x.direcao, -180, 180, d.direcao), suavidade: lim(x.suavidade, 0, 1, d.suavidade) }; };
  const ob = (r.orbita ?? {}) as Partial<Orbita>;
  return {
    preset: id, fundo: hex(r.fundo, b.fundo), degrade: typeof r.degrade === "boolean" ? r.degrade : b.degrade, fotoforo: typeof r.fotoforo === "boolean" ? r.fotoforo : b.fotoforo, contraluz: typeof r.contraluz === "boolean" ? r.contraluz : b.contraluz,
    luzes: { frontal: luz("frontal"), lateral: luz("lateral"), superior: luz("superior"), posterior: luz("posterior") },
    temperatura: lim(r.temperatura, 2500, 9000, b.temperatura), exposicao: lim(r.exposicao, -2, 2, 0), contraste: lim(r.contraste, 0, 1, b.contraste), sombraContato: lim(r.sombraContato, 0, 1, b.sombraContato), brilhoGengiva: lim(r.brilhoGengiva, 0, 1, 0.5), translucidezEsmalte: lim(r.translucidezEsmalte, 0, 1, 0.5),
    orbita: { ativa: ob.ativa === true, pausada: ob.pausada === true, angulo: lim(ob.angulo, -180, 180, 0), velocidade: lim(ob.velocidade, 5, 180, 30) },
  };
}

/** Temperatura de cor (kelvin) para RGB 0-1 (aproximação de Tanner Helland). */
export function kelvinParaRgb(k: number): [number, number, number] {
  const t = Math.min(9000, Math.max(2500, k)) / 100; let r: number, g: number, b: number;
  r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (v: number): number => Math.min(1, Math.max(0, v / 255)); return [c(r), c(g), c(b)];
}

export interface LuzDesc { id: LuzId; tipo: "direcional"; anexaCamera: boolean; posicao: [number, number, number]; intensidade: number; suavidade: number; cor: [number, number, number] }
/**
 * Descrição das luzes. As posições são unitárias: se anexaCamera, no espaço da câmera (z negativo = diante da câmera, olhando para o objeto);
 * senão, no espaço da arcada (frontal = +z do atlas). O anguloOrbita gira só as luzes do mundo em torno da peça parada, nunca a peça.
 * Teto de intensidade evita estouro dos reflexos no branco; exposição aplica-se como fator.
 */
export function luzesDe(p: LuzParams): LuzDesc[] {
  const cor = kelvinParaRgb(p.temperatura), fator = Math.pow(2, p.exposicao) * (0.75 + p.contraste * 0.5), out: LuzDesc[] = [];
  const rad = (g: number): number => (g * Math.PI) / 180, orb = p.orbita.ativa ? p.orbita.angulo : 0;
  const mundo = (az: number, el: number): [number, number, number] => [Math.sin(rad(az + orb)) * Math.cos(rad(el)), Math.sin(rad(el)), Math.cos(rad(az + orb)) * Math.cos(rad(el))];
  for (const id of ["frontal", "lateral", "superior", "posterior"] as LuzId[]) {
    const l = p.luzes[id]; if (!l.ligada || l.intensidade <= 0) continue;
    const intensidade = Math.min(3.2, l.intensidade * fator * 1.6);
    if (id === "frontal") out.push({ id, tipo: "direcional", anexaCamera: p.fotoforo, posicao: p.fotoforo ? [Math.sin(rad(l.direcao)) * 0.3, 0.45, 1] : mundo(l.direcao, 15), intensidade, suavidade: l.suavidade, cor });
    else if (id === "lateral") out.push({ id, tipo: "direcional", anexaCamera: false, posicao: mundo(l.direcao || 60, 10), intensidade, suavidade: l.suavidade, cor });
    else if (id === "superior") out.push({ id, tipo: "direcional", anexaCamera: false, posicao: [Math.sin(rad(l.direcao + orb)) * 0.25, 1, Math.cos(rad(l.direcao + orb)) * 0.25], intensidade, suavidade: l.suavidade, cor });
    else out.push({ id, tipo: "direcional", anexaCamera: p.contraluz, posicao: p.contraluz ? [Math.sin(rad(l.direcao)) * 0.2, 0.35, -1] : mundo(180 + l.direcao, 20), intensidade, suavidade: l.suavidade, cor });
  }
  return out;
}

/** Cada luz individual pode ser alterada sem tocar nas demais. */
export function ajustarLuz(p: LuzParams, id: LuzId, x: Partial<LuzIndividual>): LuzParams { return normalizarLuz({ ...p, luzes: { ...p.luzes, [id]: { ...p.luzes[id], ...x } } }); }
export const trocarPreset = (id: PresetId): LuzParams => paramsDoPreset(id);
/** Avança a órbita: gira só as luzes; pausada ou inativa não muda nada. */
export function avancarOrbita(o: Orbita, dt: number): Orbita { if (!o.ativa || o.pausada) return o; let a = o.angulo + o.velocidade * dt; while (a > 180) a -= 360; return { ...o, angulo: a }; }
/** Navegação circular contínua pelos sete modos (clique, toque, teclado ou deslize). */
export function proximoPreset(atual: PresetId, passo: number): PresetId { const i = PRESETS.findIndex((p) => p.id === atual); return PRESETS[(i + passo + PRESETS.length * 10) % PRESETS.length]!.id; }
/** Os seis modos da prancha comparativa; o sétimo (Inspeção) fica acessível à parte. */
export const PRANCHA_SEIS: ReadonlyArray<PresetId> = ["branco_clinico", "branco_suave", "estudio_escuro", "fotoforo", "contraluz", "cinematico"];
export const SETIMO_MODO: PresetId = "inspecao";

// ---- favoritos persistentes por profissional e clínica ----
export const chaveFavoritos = (clinica: string | number, profissional: string | number): string => `paxter-looper-fav:${clinica}:${profissional}`;
export interface Favorito { nome: string; params: LuzParams }
export function lerFavoritos(txt: string | null): Favorito[] {
  if (!txt) return []; try { const a = JSON.parse(txt) as unknown; if (!Array.isArray(a)) return []; return a.filter((f) => f && typeof f.nome === "string").slice(0, 12).map((f) => ({ nome: String(f.nome).slice(0, 40), params: normalizarLuz(f.params) })); } catch { return []; }
}
export function acrescentarFavorito(lista: Favorito[], nome: string, params: LuzParams): Favorito[] {
  const n = nome.trim().slice(0, 40) || "Favorito"; return [...lista.filter((f) => f.nome !== n), { nome: n, params: normalizarLuz(params) }].slice(-12);
}

// ---- comandos em linguagem natural (pt-BR) ----
export type Comando =
  | { acao: "preset"; preset: PresetId; girarArcada: false }
  | { acao: "luz"; luz: LuzId }
  | { acao: "lente"; fdi: number; modo: "sem" | "com" | "comparar"; apagarProjeto: false }
  | { acao: "ambiguo"; pergunta: string; opcoes: string[] }
  | { acao: "nenhum" };
const semAcento = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function interpretarComando(texto: string): Comando {
  const t = semAcento(texto).trim(); if (!t) return { acao: "nenhum" };
  const fdi = /\b([1-4][1-8])\b/.exec(t);
  if (/lente|faceta/.test(t) && fdi) {
    const modo = /\bsem\b|tira|remove|esconde|desliga/.test(t) ? "sem" : /compar|lado a lado|antes e depois/.test(t) ? "comparar" : "com";
    return { acao: "lente", fdi: Number(fdi[1]), modo, apagarProjeto: false };
  }
  if (/lente|faceta/.test(t)) return { acao: "ambiguo", pergunta: "Qual dente? Diga o número do dente, por exemplo 11.", opcoes: ["11", "21", "outro dente"] };
  if (/testa|cabeca|capacete|fotoforo|olhar|onde eu olho|acompanha/.test(t)) return { acao: "preset", preset: "fotoforo", girarArcada: false };
  if (/tras|atras|contraluz|contra luz|silhueta|de costas/.test(t)) return { acao: "preset", preset: "contraluz", girarArcada: false };
  if (/rasante|inspec|relevo|textura/.test(t)) return { acao: "preset", preset: "inspecao", girarArcada: false };
  if (/cinema|dramatic/.test(t)) return { acao: "preset", preset: "cinematico", girarArcada: false };
  if (/escuro|grafite|penumbra/.test(t)) return { acao: "preset", preset: "estudio_escuro", girarArcada: false };
  if (/degrade|suave/.test(t)) return { acao: "preset", preset: "branco_suave", girarArcada: false };
  if (/branco|clinic/.test(t)) return { acao: "preset", preset: "branco_clinico", girarArcada: false };
  if (/cima|superior|teto/.test(t) && /luz|ilumin/.test(t)) return { acao: "luz", luz: "superior" };
  if (/lado|lateral/.test(t) && /luz|ilumin/.test(t)) return { acao: "luz", luz: "lateral" };
  if (/frente|frontal/.test(t) && /luz|ilumin/.test(t)) return { acao: "luz", luz: "frontal" };
  if (/luz|ilumin|claro|escur/.test(t)) return { acao: "ambiguo", pergunta: "De onde vem a luz?", opcoes: ["pela frente", "por trás", "pelo lado", "por cima", "na minha testa"] };
  return { acao: "nenhum" };
}
