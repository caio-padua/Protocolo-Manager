/**
 * Lógica canônica de seleção de cadernos jurídicos.
 * Fonte única de verdade usada por:
 *   - GET  /api/cadernos-juridicos/resolver/:protocolId
 *   - POST /api/ras-fap/entregar-protocolo   (despacho automático)
 *
 * Mantendo aqui, qualquer mudança nas regras de seleção propaga para
 * ambos os fluxos automaticamente, evitando drift entre as duas listas.
 */

export interface SubstanciaParaResolver {
  /** Nome da substância (usado para detecção por regex). */
  nome: string;
  /** Tipo de procedimento: "iv" | "im" | "implant" | "sc" | etc. */
  procedureType?: string | null;
  /** Descrição textual da via (ex.: "Endovenosa", "Intramuscular"). */
  via?: string | null;
  /** Categoria: "formula" | "manipulado" | etc. */
  categoryType?: string | null;
  /** Via de uso do cadastro da substância (ex.: "SC", "IV", "Intramuscular"). */
  viaCadastro?: string | null;
}

/** Substância cuja via não pôde ser determinada com segurança: exige revisão humana. */
export interface RevisaoCaderno {
  nome: string;
  motivo: "via_nao_identificada" | "via_divergente";
}

export interface ResolucaoCadernos {
  codigos: Set<string>;
  hasIV: boolean;
  hasIM: boolean;
  hasImplant: boolean;
  hasSC: boolean;
  isGLP1: boolean;
  isPeptide: boolean;
  isLipo: boolean;
  isFormula: boolean;
  /** Dados ambíguos: nenhum consentimento é presumido; um humano confere. */
  revisao: RevisaoCaderno[];
}

const _n = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Dado um array de substâncias, retorna o conjunto canônico de códigos de
 * cadernos jurídicos que devem ser emitidos, mais os flags de detecção.
 */
export function resolverCodigosCadernos(
  substancias: SubstanciaParaResolver[],
): ResolucaoCadernos {
  const allNames = substancias.map((s) => _n(s.nome)).join(" ");

  // Via explícita (tipo cadastrado, via enviada ou via do cadastro). Siglas só
  // valem como palavra inteira ("iv", "im", "sc"), nunca como pedaço de outra.
  const vias = substancias.map((s) => {
    const tipo = _n(s.procedureType ?? "").trim();
    const textos = [s.via, s.viaCadastro].map((v) => _n(v ?? ""));
    const palavras = textos.flatMap((t) => t.split(/[^a-z0-9]+/).filter(Boolean));
    const junto = textos.join(" ");
    const nome = _n(s.nome);
    const tIv = palavras.some((w) => w === "iv" || w === "ev") || /endovenos|intravenos/.test(junto);
    const tIm = palavras.includes("im") || /intramuscular/.test(junto);
    const tSc = palavras.some((w) => w === "sc" || w === "sq") || /subcutane/.test(junto);
    // "pellet"/"implante" no próprio nome identifica a forma implantável.
    const tImplant = /implant|pellet/.test(junto) || /\b(pellets?|implantes?)\b/.test(nome);
    const iv = tipo === "iv" || tIv;
    const im = tipo === "im" || tIm;
    const sc = tipo === "sc" || tSc;
    const implant = tipo === "implant" || tImplant;
    const textual = [tIv && "iv", tIm && "im", tSc && "sc", tImplant && "implant"].filter(Boolean) as string[];
    return { nome: s.nome, tipo, iv, im, sc, implant, textual };
  });

  const hasIV      = vias.some((v) => v.iv);
  const hasIM      = vias.some((v) => v.im);
  const hasImplant = vias.some((v) => v.implant);
  const hasSC      = vias.some((v) => v.sc);

  // Revisão humana: sem nenhuma via identificável, ou tipo cadastrado em
  // conflito com a via textual. Nada disso gera consentimento por suposição.
  const revisao: RevisaoCaderno[] = [];
  for (const v of vias) {
    if (!(v.iv || v.im || v.sc || v.implant)) { revisao.push({ nome: v.nome, motivo: "via_nao_identificada" }); continue; }
    if (!["iv", "im", "sc", "implant"].includes(v.tipo) || v.textual.length === 0) continue;
    // Implante é aplicado por via subcutânea: tipo e texto podem coexistir.
    const compativel = v.textual.includes(v.tipo) ||
      (v.tipo === "implant" && v.textual.includes("sc")) || (v.tipo === "sc" && v.textual.includes("implant"));
    if (!compativel) revisao.push({ nome: v.nome, motivo: "via_divergente" });
  }

  const isGLP1    = /semaglutida|tirzepatida|liraglutida|glp.?1|incretina|ozempic|wegovy|mounjaro/.test(allNames);
  const isPeptide = /bpc.?157|tb.?500|ipamorelin|cjc.?1295|sermorelin|peptid|ghk|fragment|ghrp|mk.?677|ibutamoren/.test(allNames);
  const isLipo    = /fosfatidilcolina|pcdc|deoxicol|lipolit|melting/.test(allNames);
  const isFormula = substancias.some(
    (s) =>
      _n(s.categoryType ?? "").includes("formula") ||
      _n(s.categoryType ?? "").includes("manipulado") ||
      hasSC,
  );

  // Base obrigatória (igual para todos os protocolos)
  const codigos = new Set<string>([
    "CGLO", "TCLE", "CTCLE_G",
    "CLGPD", "CPRIV", "CDIG",
    "CFIN", "CGAR", "CIMG",
    "RAS-JUR",
  ]);

  // Condicionais por tipo de via / substância
  if (hasIV)                         codigos.add("CEND");
  if (hasIM)                         codigos.add("CIMU");
  if (hasImplant)                    codigos.add("CIMP");
  if (isFormula)                     codigos.add("CFOR");
  if (isGLP1)                        codigos.add("CINC");
  if (isPeptide)                     codigos.add("CPEP");
  if (isLipo)                        codigos.add("CLIP");
  if (isGLP1 || isPeptide || isLipo) codigos.add("CSUB");

  return { codigos, hasIV, hasIM, hasImplant, hasSC, isGLP1, isPeptide, isLipo, isFormula, revisao };
}
