// PAXODONTO · REFERENCIA DAS CONFERENCIAS BARATAS (sem IA): alinhamento da imagem, pureza do retalho, ilha solta, teste da lingua
export interface Mascara { largura: number; altura: number; dentro: Uint8Array }
export interface Alinhamento { iou: number; melhorDx: number; melhorDy: number; iouNoMelhor: number; veredito: "ALINHADA" | "DESLOCADA" | "REJEITADA" }
function iou(a: Mascara, b: Mascara, dx: number, dy: number): number {
  let inter = 0, uniao = 0;
  for (let y = 0; y < a.altura; y++) for (let x = 0; x < a.largura; x++) {
    const va = a.dentro[y * a.largura + x]; const bx = x - dx, by = y - dy;
    const vb = bx >= 0 && by >= 0 && bx < b.largura && by < b.altura ? b.dentro[by * b.largura + bx] : 0;
    if (va && vb) inter++; if (va || vb) uniao++;
  }
  return uniao ? inter / uniao : 0;
}
/** A = silhueta do render (pixel com triangulo). B = silhueta da imagem devolvida (pixel que nao e fundo). Vista rejeitada NAO vota e e contada. */
export function conferirAlinhamento(render: Mascara, devolvida: Mascara, iouMin: number, buscaPx: number): Alinhamento {
  const base = iou(render, devolvida, 0, 0); let melhor = base, mx = 0, my = 0;
  for (let dy = -buscaPx; dy <= buscaPx; dy++) for (let dx = -buscaPx; dx <= buscaPx; dx++) { const v = iou(render, devolvida, dx, dy); if (v > melhor + 1e-9) { melhor = v; mx = dx; my = dy; } }
  const veredito = mx !== 0 || my !== 0 ? "DESLOCADA" : base < iouMin ? "REJEITADA" : "ALINHADA";
  return { iou: base, melhorDx: mx, melhorDy: my, iouNoMelhor: melhor, veredito };
}

export interface PixelVisto { retalho: number; classe: "gengiva" | "dente" | "cervical"; cosAngulo: number }
export interface Pureza { retalho: number; classe: string; pureza: number; peso: number; veredito: "PURO" | "VAZADO" | "SEM_VISTA" }
/** Peso = cosseno do angulo de visao; abaixo de cosMin o pixel se abstem (face rasante ou oclusa). */
export function purezaDosRetalhos(pixels: PixelVisto[], cosMin: number, purezaMin: number, pesoMin: number): Pureza[] {
  const soma = new Map<number, Record<string, number>>();
  for (const p of pixels) { if (p.cosAngulo < cosMin) continue; const s = soma.get(p.retalho) ?? {}; s[p.classe] = (s[p.classe] ?? 0) + p.cosAngulo; soma.set(p.retalho, s); }
  const todos = new Set(pixels.map((p) => p.retalho));
  return [...todos].sort((a, b) => a - b).map((retalho) => {
    const s = soma.get(retalho) ?? {}; const total = Object.values(s).reduce((x, y) => x + y, 0);
    if (total < pesoMin) return { retalho, classe: "", pureza: 0, peso: total, veredito: "SEM_VISTA" as const };
    const [classe, v] = Object.entries(s).sort((a, b) => b[1] - a[1])[0];
    return { retalho, classe, pureza: v / total, peso: total, veredito: v / total >= purezaMin ? ("PURO" as const) : ("VAZADO" as const) };
  });
}

/** Maior regiao ligada por arestas. O resto volta para "sem decisao" e e contado: tira o espinho da MALHA, nao so do numero. */
export function maiorRegiaoLigada(triangulos: [number, number, number][], escolhidos: number[]): { mantidos: number[]; soltos: number[] } {
  const dono = new Map<string, number[]>(); const set = new Set(escolhidos);
  for (const t of escolhidos) { const [a, b, c] = triangulos[t]; for (const [u, v] of [[a, b], [b, c], [c, a]]) { const k = u < v ? `${u}_${v}` : `${v}_${u}`; (dono.get(k) ?? dono.set(k, []).get(k)!).push(t); } }
  const viz = new Map<number, number[]>(); for (const l of dono.values()) for (const x of l) for (const y of l) if (x !== y) (viz.get(x) ?? viz.set(x, []).get(x)!).push(y);
  const visto = new Set<number>(); let maior: number[] = [];
  for (const t of set) { if (visto.has(t)) continue; const pilha = [t]; const grupo: number[] = []; visto.add(t);
    while (pilha.length) { const x = pilha.pop()!; grupo.push(x); for (const y of viz.get(x) ?? []) if (!visto.has(y)) { visto.add(y); pilha.push(y); } }
    if (grupo.length > maior.length) maior = grupo; }
  const m = new Set(maior); return { mantidos: maior.sort((a, b) => a - b), soltos: escolhidos.filter((t) => !m.has(t)) };
}

export interface Salto { xMm: number; quebraMm: number }
/**
 * Teste da lingua em um caminho: uma esfera de raio raioMm rola sobre o perfil (altura por posicao, passo fixo).
 * O centro da esfera segue c(x) = max( h(x') + sqrt(r² - (x-x')²) ). Onde o caminho do centro "quebra"
 * (segunda diferenca acima do limite numa janela), a lingua sente um salto. quebraMm e o tamanho da quebra do caminho,
 * NAO a altura do degrau. Raio, janela e limite sao parametros a calibrar com o gabarito.
 */
export function testeDaLingua(perfilMm: number[], passoMm: number, raioMm: number, janelaMm: number, limiteMm: number): Salto[] {
  const n = perfilMm.length; const alcance = Math.ceil(raioMm / passoMm); const c = new Array<number>(n).fill(-Infinity);
  for (let i = 0; i < n; i++) for (let j = Math.max(0, i - alcance); j <= Math.min(n - 1, i + alcance); j++) {
    const d = (i - j) * passoMm; if (d * d > raioMm * raioMm) continue; const v = perfilMm[j] + Math.sqrt(raioMm * raioMm - d * d); if (v > c[i]) c[i] = v;
  }
  const k = Math.max(1, Math.round(janelaMm / passoMm)); const saltos: Salto[] = []; let ultimo = -Infinity;
  for (let i = k + alcance; i < n - k - alcance; i++) {
    const quebra = Math.abs(c[i + k] - 2 * c[i] + c[i - k]);
    if (quebra > limiteMm) { const x = i * passoMm; if (x - ultimo > 2 * raioMm) saltos.push({ xMm: x, quebraMm: quebra }); else if (quebra > saltos[saltos.length - 1].quebraMm) saltos[saltos.length - 1] = { xMm: saltos[saltos.length - 1].xMm, quebraMm: quebra }; ultimo = x; }
  }
  return saltos;
}
