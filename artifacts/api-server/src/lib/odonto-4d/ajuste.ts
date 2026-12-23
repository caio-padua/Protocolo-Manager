// PAX-MASTER-05, frente D: pedido de ajuste do laboratório -> campo da peça. Regras puras, sem banco, sem IA.
// A medida proposta é SEMPRE o valor novo do campo (não um acréscimo) e é digitada por uma pessoa: o texto livre nunca vira medida.
// Região sem campo correspondente no modelo da peça é recusada em palavras; nenhuma medida é inventada.
export interface CampoAjustavel { campo: string; rotulo: string; minMm: number; maxMm: number }

/** Plausibilidade física do parâmetro (não é o limite da máquina: esse continua na conferência de fabricação). */
export const CAMPO_POR_REGIAO: Readonly<Record<string, CampoAjustavel | null>> = {
  distal: { campo: "margemDistalMm", rotulo: "margem distal", minMm: 0, maxMm: 1.5 },
  incisal: { campo: "espessuraIncisalMm", rotulo: "espessura incisal", minMm: 0.05, maxMm: 3 },
  cervical: { campo: "espessuraCervicalMm", rotulo: "espessura cervical", minMm: 0.05, maxMm: 3 },
  // Decisão de modelagem a validar com o protético: na lente a face vestibular é a espessura do meio da peça.
  vestibular: { campo: "espessuraMeioMm", rotulo: "espessura no meio da face vestibular", minMm: 0.05, maxMm: 3 },
  // O modelo da peça ainda não tem estes campos. Recusar é mais honesto do que mapear para o campo errado.
  mesial: null, palatina: null, lingual: null,
};

export type ResultadoProposta =
  | { ok: true; semProposta: true }
  | { ok: true; semProposta: false; regiao: string; campo: string; rotulo: string; valorMm: number }
  | { ok: false; status: 422; mensagem: string };

const fmt = (n: number) => n.toFixed(2).replace(".", ",");
const numero = (v: unknown): number | null | "invalido" => {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isFinite(v) ? v : "invalido";
};

/**
 * Valida a proposta do laboratório. `regiao` vem do pedido ou da interpretação do texto.
 * `propostaMargemDistalMm` é o campo antigo (sempre distal) e continua valendo; `propostaMm` é o campo geral e exige região.
 */
export function resolverProposta(b: { regiao?: string | null; propostaMm?: unknown; propostaMargemDistalMm?: unknown }): ResultadoProposta {
  const geral = numero(b.propostaMm), antiga = numero(b.propostaMargemDistalMm);
  if (geral === "invalido" || antiga === "invalido") return { ok: false, status: 422, mensagem: "A medida proposta precisa ser um número em milímetros." };
  if (geral === null && antiga === null) return { ok: true, semProposta: true };
  if (geral !== null && antiga !== null && geral !== antiga) return { ok: false, status: 422, mensagem: "Duas medidas diferentes foram enviadas; envie só a medida proposta em milímetros." };
  const regiao = (b.regiao ?? "").toLowerCase().trim() || (geral === null ? "distal" : "");
  if (!regiao) return { ok: false, status: 422, mensagem: "Informe a região do dente (mesial, distal, incisal, cervical ou vestibular) junto com a medida proposta." };
  if (antiga !== null && regiao !== "distal") return { ok: false, status: 422, mensagem: `A medida enviada como margem distal não combina com a região "${regiao}". Envie a medida proposta para essa região.` };
  const def = CAMPO_POR_REGIAO[regiao];
  if (def === undefined) return { ok: false, status: 422, mensagem: `Região "${regiao}" desconhecida. Use mesial, distal, incisal, cervical ou vestibular.` };
  if (def === null) return { ok: false, status: 422, mensagem: `A região "${regiao}" ainda não tem campo no modelo da peça; o ajuste não pode ser aplicado automaticamente. Peça esclarecimento ao laboratório ou edite a peça à mão.` };
  const valorMm = (geral ?? antiga)!;
  if (valorMm < def.minMm || valorMm > def.maxMm) return { ok: false, status: 422, mensagem: `Medida de ${fmt(valorMm)} mm fora do intervalo aceito para ${def.rotulo}: de ${fmt(def.minMm)} a ${fmt(def.maxMm)} mm.` };
  return { ok: true, semProposta: false, regiao, campo: def.campo, rotulo: def.rotulo, valorMm };
}
