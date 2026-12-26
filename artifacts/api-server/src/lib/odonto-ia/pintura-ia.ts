// PAX PINTURA DA ARCADA — passo 2: a nossa chamada da IA de imagem (OpenAI gpt-image-2 pelo gateway oficial do ambiente), com livro-caixa da campanha do estudo real.
// Substitui o gateway do Lovable (scan-simulation.functions.ts). A malha do STL NUNCA é alterada: a IA só recolore uma imagem renderizada do STL.
// O texto do pedido é o do Lovable (scanSimulationPrompt, copiado literalmente do espelho DRESTEVES); só a montagem da chamada e o livro-caixa são nossos.
import { createHash } from "node:crypto";
import type { Executor } from "../odonto/odonto-servico";
import { classificarOrigem, integracaoPresente } from "./transportes";
import { devolver, liquidar, reservar } from "./estudo-real-e1";

export const MODELO_IMAGEM = "gpt-image-2";
/** Cores pedidas à IA: precisam ser as que o classificador de pixels espera (gengiva vermelho-rosada saturada; esmalte claro pouco saturado). */
export const CORES_PINTURA = { gumColor: "#D4687A", gumName: "natural healthy pink", toothColor: "#EFE4CF", toothName: "A1" } as const;
/** Pior custo reservado por chamada (US$). Preço do gpt-image-2 NÃO conferido em fonte oficial: reserva alta; a liquidação usa os tokens devolvidos com a tabela do gpt-image-1 (estimativa rotulada). */
export const RESERVA_POR_CHAMADA_USD = 0.8;
const PRECO_ESTIMADO = { textoIn: 5, imagemIn: 10, imagemOut: 40 } as const; // US$ por milhão de tokens (tabela do gpt-image-1; estimativa)

export interface CoresPintura { gumColor: string; gumName: string; toothColor: string; toothName: string }
export interface FotoReferencia { bytes: Buffer; mime: string }
export const TEXTO_REFERENCIA_REAL = " The input images after the second one are REAL clinical photographs of this same patient's mouth, taken from other camera angles and NOT aligned with the render. Use them ONLY as reference for the real enamel tone and translucency and for the real gingival colour and texture of this patient; never copy their framing, fingers, lips, skin or pose, and never add any tooth seen only in them.";
export function promptPintura(vista: string, ausentes = "", cores: CoresPintura = CORES_PINTURA, comReferenciaReal = false): string {
  const c = cores;
  const missing = ausentes === "" ? "Do not remove or add any tooth." : `Teeth FDI ${ausentes} are absent in this render: show each gap as a smooth, fully healed edentulous ridge covered by continuous gingiva, with no holes, broken edges or rough scan artifacts. Do not add any other tooth.`;
  return `Turn this exact 3D intraoral scan render (${vista} view) into a high-end, photorealistic clinical dental photograph, like a professional intraoral photo taken with a macro lens and ring flash. The second input image is an approximate per-tooth map captured from the same STL and camera: each FDI tooth has one distinct flat colour and gingiva is grey. Use it only to identify, count and separate the teeth; it may misplace the gingival margin. Place the real gingival margin where the geometry of the first image visibly changes from the convex crown to the gingiva, even where the map's grey covers part of a crown, and never paint enamel as gingiva or gingiva as enamel. Where a root surface is visibly exposed between enamel and gingiva, paint it a subtle ivory-brown cervical tone; otherwise show no cervical band. Keep exactly the same camera angle, framing, scale, tooth count, tooth positions and every tooth outline: this is a recolouring of the given geometry, not a new drawing. Do not zoom, crop, recentre or redraw any tooth; never invent, enlarge, reshape or duplicate teeth, and teeth hidden behind others stay hidden. Areas of the scan without teeth (flat cut edges of the scan base, palate, vestibule) become gingiva only, never teeth. Any plain dark area around the scan, including side bands, stays plain background. Gingiva: ${c.gumName} tone (${c.gumColor}), healthy, moist, stippled, following the natural scalloped cervical contour around each tooth with interdental papillae, never a straight stripe. Teeth: Vita shade ${c.toothName} (${c.toothColor}), natural enamel with incisal translucency, subtle surface texture, perikymata, specular highlights, smooth closed surfaces and clean margins with no holes, pits or scan noise. ${missing} Plain dark navy background. Recolour enamel and gingiva only. Do not introduce implants, posts, screws, metallic cylinders or prosthetic hardware. No roots, bone, labels, text or watermarks.${comReferenciaReal ? TEXTO_REFERENCIA_REAL : ""}`;
}

export interface ReciboPintura {
  vista: string; estado: "concluida" | "falhou" | "incerta"; motivo?: string; modelo: string; reciboId: string | null; latenciaMs: number;
  tokensEntrada: number | null; tokensSaida: number | null; custoUsd: number; reservadoUsd: number; custoEstado: "estimado_por_tokens" | "reserva_mantida" | "nada_cobrado";
  entradaSha256: string; saidaSha256: string | null;
}
export interface RespostaImagem { png: Buffer | null; recibo: ReciboPintura }

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
/** Chama a edição de imagem (foto-render + mapa por dente -> imagem pintada). Reserva no livro-caixa ANTES, liquida/devolve DEPOIS. Resposta perdida = reserva permanece (incerta), nunca reenvia sozinho. */
export async function pintarVista(exec: Executor, campanhaId: number, vista: { id: string; rotulo: string }, fotoPng: Buffer, mapaPng: Buffer, opts: { tempoMs?: number; transporte?: typeof fetch; cores?: CoresPintura; referencias?: FotoReferencia[] } = {}): Promise<RespostaImagem> {
  const entradaSha256 = sha(Buffer.concat([fotoPng, mapaPng, ...(opts.referencias ?? []).map((x) => x.bytes)]));
  const base: ReciboPintura = { vista: vista.id, estado: "falhou", modelo: MODELO_IMAGEM, reciboId: null, latenciaMs: 0, tokensEntrada: null, tokensSaida: null, custoUsd: 0, reservadoUsd: 0, custoEstado: "nada_cobrado", entradaSha256, saidaSha256: null };
  if (!integracaoPresente("openai")) return { png: null, recibo: { ...base, motivo: "integração OpenAI ausente neste ambiente: nada foi enviado" } };
  const o = classificarOrigem("openai"); if (o.tipo !== "oficial") return { png: null, recibo: { ...base, motivo: `destino ${o.destino ?? "desconhecido"} não é origem oficial: nada foi enviado` } };
  if (!(await reservar(exec, campanhaId, RESERVA_POR_CHAMADA_USD))) return { png: null, recibo: { ...base, motivo: "teto, cota de chamadas ou campanha desligada: nada foi enviado" } };
  const f = opts.transporte ?? fetch, t0 = Date.now(), ac = new AbortController(), timer = setTimeout(() => ac.abort(), opts.tempoMs ?? 300_000);
  let r: Response;
  try {
    const fd = new FormData();
    fd.append("model", MODELO_IMAGEM); fd.append("prompt", promptPintura(vista.rotulo, "", opts.cores ?? CORES_PINTURA, (opts.referencias?.length ?? 0) > 0)); fd.append("size", "1536x1024"); fd.append("quality", "high"); fd.append("output_format", "png");
    fd.append("image[]", new Blob([new Uint8Array(fotoPng)], { type: "image/png" }), "foto-render.png");
    fd.append("image[]", new Blob([new Uint8Array(mapaPng)], { type: "image/png" }), "mapa-por-dente.png");
    (opts.referencias ?? []).forEach((ref, k) => fd.append("image[]", new Blob([new Uint8Array(ref.bytes)], { type: ref.mime }), `foto-real-${k + 1}.${ref.mime === "image/png" ? "png" : "jpg"}`));
    r = await f(`${String(process.env.AI_INTEGRATIONS_OPENAI_BASE_URL).replace(/\/+$/, "")}/images/edits`, { method: "POST", headers: { authorization: `Bearer ${process.env.AI_INTEGRATIONS_OPENAI_API_KEY}` }, body: fd, signal: ac.signal });
  } catch (e) {
    clearTimeout(timer);
    return { png: null, recibo: { ...base, estado: "incerta", latenciaMs: Date.now() - t0, reservadoUsd: RESERVA_POR_CHAMADA_USD, custoEstado: "reserva_mantida", motivo: `envio sem resposta confirmada (${String((e as Error)?.message ?? e).slice(0, 160)}); a reserva PERMANECE e nada será reenviado` } };
  }
  clearTimeout(timer); const lat = Date.now() - t0, corpo = await r.text().catch(() => "");
  if (!r.ok) { // recusa definitiva do serviço: nada cobrado
    if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) { await devolver(exec, campanhaId, RESERVA_POR_CHAMADA_USD); return { png: null, recibo: { ...base, latenciaMs: lat, motivo: `serviço recusou (HTTP ${r.status}; nada cobrado): ${corpo.slice(0, 240)}` } }; }
    return { png: null, recibo: { ...base, estado: "incerta", latenciaMs: lat, reservadoUsd: RESERVA_POR_CHAMADA_USD, custoEstado: "reserva_mantida", motivo: `HTTP ${r.status}; a reserva PERMANECE: ${corpo.slice(0, 200)}` } };
  }
  let j: any; try { j = JSON.parse(corpo); } catch { return { png: null, recibo: { ...base, estado: "incerta", latenciaMs: lat, reservadoUsd: RESERVA_POR_CHAMADA_USD, custoEstado: "reserva_mantida", motivo: "resposta ilegível; a reserva PERMANECE" } }; }
  const b64: string | undefined = j?.data?.[0]?.b64_json, uso = j?.usage;
  const tin: number | null = uso?.input_tokens ?? null, tout: number | null = uso?.output_tokens ?? null;
  let custo = RESERVA_POR_CHAMADA_USD, estado: ReciboPintura["custoEstado"] = "reserva_mantida";
  if (typeof tin === "number" && typeof tout === "number") {
    const txt = Number(uso?.input_tokens_details?.text_tokens ?? 0), img = Number(uso?.input_tokens_details?.image_tokens ?? Math.max(0, tin - txt));
    custo = Math.min(RESERVA_POR_CHAMADA_USD, Math.ceil(((txt * PRECO_ESTIMADO.textoIn + img * PRECO_ESTIMADO.imagemIn + tout * PRECO_ESTIMADO.imagemOut) / 1e6) * 1.1 * 1e6) / 1e6); estado = "estimado_por_tokens";
  }
  await liquidar(exec, campanhaId, RESERVA_POR_CHAMADA_USD, custo);
  const rec = { ...base, modelo: String(j?.model ?? MODELO_IMAGEM), reciboId: j?.id ?? r.headers.get("x-request-id") ?? null, latenciaMs: lat, tokensEntrada: tin, tokensSaida: tout, custoUsd: custo, custoEstado: estado };
  if (!b64) return { png: null, recibo: { ...rec, estado: "falhou", motivo: "o serviço respondeu sem imagem (custo mantido)" } };
  const png = Buffer.from(b64, "base64");
  return { png, recibo: { ...rec, estado: "concluida", saidaSha256: sha(png) } };
}
