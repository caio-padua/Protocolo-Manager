// Confere a justificativa ESTRUTURADA da IA 2 contra a receita e as medidas gravadas pelo servidor.
// Puro: sem rede, banco, relógio ou dependência. Não altera a entrada e nunca pede nova chamada à IA.
// "coerente" quer dizer que números e critérios batem com os dados. NÃO é mérito clínico nem liberação para fabricar.

export const VERSAO_JUSTIFICATIVA = 1;
export const REGIOES = ["cervical", "meio", "incisal"] as const;
export type Regiao = (typeof REGIOES)[number];
export const CRITERIOS = ["dentro_dos_limites", "espessura_uniforme", "aumenta_para_incisal", "diminui_para_incisal"] as const;
export type Criterio = (typeof CRITERIOS)[number];

export interface ReceitaMm { espessuraCervicalMm: number; espessuraMeioMm: number; espessuraIncisalMm: number }
/** Medida gravada pelo servidor. `id` precisa ser único no caso. `regiao` é null quando vale para o dente todo. */
export interface MedidaPersistida { id: string; fdi: number; grandeza: string; regiao: Regiao | null; valorMm: number }
export interface ContextoJustificativa {
  fdi: number;
  receita: ReceitaMm;
  /** Medidas de TODOS os dentes do caso: é o que permite separar "referência inventada" de "referência de outro dente". */
  medidas: readonly MedidaPersistida[];
  limitesMm: { min: number; max: number };
}

export type CodigoProblema =
  | "contexto_invalido" | "formato_invalido" | "campo_desconhecido" | "texto_no_lugar_da_estrutura" | "referencia_inventada" | "referencia_ambigua"
  | "referencia_repetida" | "fdi_cruzado" | "regiao_divergente" | "numero_invalido" | "valor_divergente" | "regiao_sem_citacao"
  | "medida_sem_citacao" | "sem_medida_persistida" | "criterio_invalido" | "criterio_falso";
export interface Problema { codigo: CodigoProblema; onde: string; detalhe: string }
export interface CitacaoVerificada { ref: string; fdi: number; regiao: Regiao | null; grandeza: string; valorMm: number }

export type EstadoJustificativa = "coerente" | "incoerente" | "nao_verificavel" | "contexto_invalido";
export interface ResultadoJustificativa {
  versao: number;
  estado: EstadoJustificativa;
  problemas: Problema[];
  citacoes: CitacaoVerificada[];
  criterios: Criterio[];
  /** Só existe quando o estado é "coerente"; montado apenas com valores do SERVIDOR. */
  textoVerificado: string | null;
  /** Texto livre da IA (ou registro antigo). Guardar e rotular; nunca exibir como prova. */
  textoNaoVerificado: string | null;
}

type Obj = Record<string, unknown>;
const CAMPO: Record<Regiao, keyof ReceitaMm> = { cervical: "espessuraCervicalMm", meio: "espessuraMeioMm", incisal: "espessuraIncisalMm" };
const obj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const positivo = (v: unknown): v is number => num(v) && v > 0;
const ehRegiao = (v: unknown): v is Regiao => (REGIOES as readonly unknown[]).includes(v);
const ehCriterio = (v: unknown): v is Criterio => (CRITERIOS as readonly unknown[]).includes(v);
const fdiValido = (v: unknown): v is number => num(v) && Number.isInteger(v) && ((v >= 11 && v <= 48 && v % 10 >= 1 && v % 10 <= 8) || (v >= 51 && v <= 85 && v % 10 >= 1 && v % 10 <= 5));
/** 1e-9 só absorve ruído binário; não é tolerância clínica. A IA deve COPIAR o valor que recebeu. */
const igual = (a: number, b: number) => Math.abs(a - b) <= 1e-9;
/** Medidas vão para a IA e são conferidas com 3 casas (0,001 mm): evita reprovar a cópia de um número longo. A receita é comparada como veio. */
const canonica = (n: number) => Math.round(n * 1000) / 1000;
const mm = (n: number) => String(n).replace(".", ",");
const mostrar = (v: unknown) => (typeof v === "string" ? JSON.stringify(v.slice(0, 80)) : typeof v === "number" ? String(v) : v === null ? "null" : typeof v);
const refReceita = (fdi: number, r: Regiao) => `receita:${fdi}:${r}`;
const refMedida = (id: string) => `medida:${id}`;

function problemasDoContexto(c: ContextoJustificativa): string[] {
  const p: string[] = [];
  if (!obj(c)) return ["contexto ausente"];
  if (!fdiValido(c.fdi)) p.push("fdi do contexto inválido");
  if (!obj(c.receita)) p.push("receita ausente"); else for (const r of REGIOES) if (!positivo(c.receita[CAMPO[r]])) p.push(`receita.${CAMPO[r]} não é número positivo e finito`);
  if (!obj(c.limitesMm) || !positivo(c.limitesMm.min) || !positivo(c.limitesMm.max) || c.limitesMm.min > c.limitesMm.max) p.push("limitesMm inválidos");
  if (!Array.isArray(c.medidas)) return [...p, "medidas ausentes"];
  c.medidas.forEach((m: unknown, i) => {
    if (!obj(m) || typeof m.id !== "string" || !m.id.trim() || !fdiValido(m.fdi) || typeof m.grandeza !== "string" || !m.grandeza.trim() || !(m.regiao === null || ehRegiao(m.regiao)) || !positivo(m.valorMm)) p.push(`medidas[${i}] inválida`);
  });
  return p;
}

/** Referências que a IA 2 pode copiar. Colocar no pedido ANTES da chamada: não gera chamada extra. */
export function referenciasParaIA(fdi: number, medidas: readonly MedidaPersistida[]) {
  return {
    receita: REGIOES.map((regiao) => ({ ref: refReceita(fdi, regiao), fdi, regiao })),
    medidas: medidas.filter((m) => m.fdi === fdi).map((m) => ({ ref: refMedida(m.id), fdi, regiao: m.regiao, grandeza: m.grandeza, valorMm: canonica(m.valorMm) })),
  };
}

function criterioVerdadeiro(c: Criterio, r: ReceitaMm, lim: { min: number; max: number }): boolean {
  const a = r.espessuraCervicalMm, b = r.espessuraMeioMm, d = r.espessuraIncisalMm;
  if (c === "dentro_dos_limites") return [a, b, d].every((v) => v >= lim.min - 1e-9 && v <= lim.max + 1e-9);
  if (c === "espessura_uniforme") return igual(a, b) && igual(b, d);
  const sobe = c === "aumenta_para_incisal";
  return !igual(a, d) && (sobe ? a <= b + 1e-9 && b <= d + 1e-9 : a >= b - 1e-9 && b >= d - 1e-9);
}
const FRASE: Record<Criterio, string> = {
  dentro_dos_limites: "as três espessuras estão dentro dos limites configurados", espessura_uniforme: "a espessura é igual nas três regiões",
  aumenta_para_incisal: "a espessura aumenta da cervical para a incisal", diminui_para_incisal: "a espessura diminui da cervical para a incisal",
};

/**
 * Valida UMA justificativa. `origem`: "nova" exige a estrutura; "registro_antigo" aceita texto, sempre como não verificável.
 * Texto não é interpretado: nem número escrito em algarismo nem por extenso vira prova.
 */
export function validarJustificativa(justificativa: unknown, ctx: ContextoJustificativa, origem: "nova" | "registro_antigo" = "nova"): ResultadoJustificativa {
  const problemas: Problema[] = [], citacoes: CitacaoVerificada[] = [], criterios: Criterio[] = [];
  let livre: string | null = null;
  const add = (codigo: CodigoProblema, onde: string, detalhe: string) => { problemas.push({ codigo, onde, detalhe }); };
  const fim = (estado: EstadoJustificativa, textoVerificado: string | null = null): ResultadoJustificativa =>
    ({ versao: VERSAO_JUSTIFICATIVA, estado, problemas, citacoes: estado === "coerente" ? citacoes : [], criterios: estado === "coerente" ? criterios : [], textoVerificado, textoNaoVerificado: livre });

  if (typeof justificativa === "string") {
    livre = justificativa;
    if (origem === "registro_antigo") return fim("nao_verificavel");
    add("texto_no_lugar_da_estrutura", "justificativa", "a versão nova exige objeto; texto não é prova");
    return fim("incoerente");
  }
  const doContexto = problemasDoContexto(ctx);
  if (doContexto.length) { for (const d of doContexto) add("contexto_invalido", "contexto", d); return fim("contexto_invalido"); }
  if (!obj(justificativa)) { add("formato_invalido", "justificativa", "precisa ser um objeto"); return fim("incoerente"); }
  const j = justificativa;
  for (const k of Object.keys(j)) if (!["versao", "citacoes", "criterios", "comentario"].includes(k)) add("campo_desconhecido", "justificativa", `campo ${mostrar(k)} não existe`);
  if (j.versao !== VERSAO_JUSTIFICATIVA) add("formato_invalido", "justificativa.versao", `deve ser ${VERSAO_JUSTIFICATIVA}`);
  if (j.comentario !== undefined && j.comentario !== null) {
    if (typeof j.comentario !== "string" || j.comentario.length > 500) add("formato_invalido", "justificativa.comentario", "deve ser texto de até 500 caracteres"); else livre = j.comentario;
  }

  // Catálogo do servidor. Lista por referência: dois registros com o mesmo id são ambíguos, mesmo que os valores coincidam.
  const catalogo = new Map<string, CitacaoVerificada[]>();
  const por = (c: CitacaoVerificada) => { const l = catalogo.get(c.ref); if (l) l.push(c); else catalogo.set(c.ref, [c]); };
  for (const regiao of REGIOES) por({ ref: refReceita(ctx.fdi, regiao), fdi: ctx.fdi, regiao, grandeza: "espessura pedida", valorMm: ctx.receita[CAMPO[regiao]] });
  for (const m of ctx.medidas) por({ ref: refMedida(m.id), fdi: m.fdi, regiao: m.regiao, grandeza: m.grandeza, valorMm: canonica(m.valorMm) });

  const lista = j.citacoes;
  if (!Array.isArray(lista) || lista.length < 1 || lista.length > 40) add("formato_invalido", "justificativa.citacoes", "deve ter de 1 a 40 itens");
  else {
    const vistas = new Set<string>();
    lista.forEach((c: unknown, i) => {
      const onde = `justificativa.citacoes[${i}]`;
      if (!obj(c)) { add("formato_invalido", onde, "precisa ser um objeto"); return; }
      for (const k of Object.keys(c)) if (!["ref", "fdi", "regiao", "valorMm"].includes(k)) add("campo_desconhecido", onde, `campo ${mostrar(k)} não existe`);
      if (typeof c.ref !== "string") { add("formato_invalido", onde, "ref precisa ser texto"); return; }
      if (vistas.has(c.ref)) { add("referencia_repetida", onde, `${mostrar(c.ref)} já foi citada`); return; }
      vistas.add(c.ref);
      const antes = problemas.length;
      if (!num(c.valorMm)) add("numero_invalido", onde, `valorMm precisa ser número finito, veio ${mostrar(c.valorMm)}`);
      if (c.fdi !== ctx.fdi) add("fdi_cruzado", onde, `a proposta é do dente ${ctx.fdi}, a citação diz ${mostrar(c.fdi)}`);
      const alvos = catalogo.get(c.ref);
      if (!alvos) {
        const outro = REGIOES.some((r) => { const partes = String(c.ref).split(":"); return partes.length === 3 && partes[0] === "receita" && partes[2] === r && fdiValido(Number(partes[1])); });
        add(outro ? "fdi_cruzado" : "referencia_inventada", onde, `${mostrar(c.ref)} ${outro ? "é da receita de outro dente" : "não existe nos dados gravados"}`); return;
      }
      if (alvos.length > 1) { add("referencia_ambigua", onde, `${mostrar(c.ref)} aponta para ${alvos.length} registros`); return; }
      const alvo = alvos[0]!;
      if (alvo.fdi !== ctx.fdi) add("fdi_cruzado", onde, `${mostrar(c.ref)} pertence ao dente ${alvo.fdi}`);
      if (c.regiao !== alvo.regiao) add("regiao_divergente", onde, `região gravada ${mostrar(alvo.regiao)}, citada ${mostrar(c.regiao)}`);
      if (num(c.valorMm) && !igual(c.valorMm, alvo.valorMm)) add("valor_divergente", onde, `gravado ${mm(alvo.valorMm)} mm, citado ${mm(c.valorMm)} mm`);
      if (problemas.length === antes) citacoes.push(alvo);
    });
    for (const r of REGIOES) if (!vistas.has(refReceita(ctx.fdi, r))) add("regiao_sem_citacao", "justificativa.citacoes", `falta ${refReceita(ctx.fdi, r)}`);
    const doDente = ctx.medidas.filter((m) => m.fdi === ctx.fdi);
    if (doDente.length && !doDente.some((m) => vistas.has(refMedida(m.id)))) add("medida_sem_citacao", "justificativa.citacoes", "cite ao menos uma medida gravada deste dente");
  }

  if (!Array.isArray(j.criterios) || j.criterios.length < 1 || j.criterios.length > CRITERIOS.length || new Set(j.criterios).size !== j.criterios.length) add("formato_invalido", "justificativa.criterios", "deve ter de 1 a 4 critérios, sem repetir");
  else j.criterios.forEach((c: unknown, i) => {
    const onde = `justificativa.criterios[${i}]`;
    if (!ehCriterio(c)) add("criterio_invalido", onde, `${mostrar(c)} não está na lista`);
    else if (!criterioVerdadeiro(c, ctx.receita, ctx.limitesMm)) add("criterio_falso", onde, `${c} não corresponde à receita`);
    else criterios.push(c);
  });

  if (problemas.length) return fim("incoerente");
  if (!ctx.medidas.some((m) => m.fdi === ctx.fdi)) { add("sem_medida_persistida", "contexto.medidas", `não há medida gravada do dente ${ctx.fdi}`); return fim("nao_verificavel"); }
  const parte = (c: CitacaoVerificada) => `${c.grandeza}${c.regiao ? ` ${c.regiao}` : ""} ${mm(c.valorMm)} mm`;
  const texto = `Dente ${ctx.fdi}: ${citacoes.map(parte).join("; ")}. Critérios conferidos: ${criterios.map((c) => FRASE[c]).join("; ")}.`;
  return fim("coerente", texto);
}

export interface AvaliacaoPropostas {
  /** "inconclusivo" não apaga a rodada, não invalida a receita e não autoriza repetir a IA. */
  estado: "verificada" | "inconclusiva";
  porDente: Array<{ fdi: number; resultado: ResultadoJustificativa }>;
  problemas: string[];
}
/** Avalia a saída da IA 2 já aprovada por validarSaida. Exige exatamente os dentes esperados, uma proposta cada. */
export function avaliarPropostas(propostas: unknown, base: { fdisEsperados: readonly number[]; medidas: readonly MedidaPersistida[]; limitesMm: { min: number; max: number } }, origem: "nova" | "registro_antigo" = "nova"): AvaliacaoPropostas {
  const porDente: AvaliacaoPropostas["porDente"] = [], problemas: string[] = [];
  const itens: unknown[] = Array.isArray(propostas) ? propostas : [];
  if (!base.fdisEsperados.length) problemas.push("nenhum dente esperado foi informado");
  for (const fdi of base.fdisEsperados) {
    const achados = itens.filter((i): i is Obj => obj(i) && i.fdi === fdi);
    if (achados.length !== 1) { problemas.push(`dente ${fdi}: esperada 1 proposta, vieram ${achados.length}`); continue; }
    const i = achados[0]!;
    porDente.push({ fdi, resultado: validarJustificativa(i.justificativa, { fdi, receita: i.receita as unknown as ReceitaMm, medidas: base.medidas, limitesMm: base.limitesMm }, origem) });
  }
  if (itens.length !== base.fdisEsperados.length) problemas.push(`esperadas ${base.fdisEsperados.length} propostas, vieram ${itens.length}`);
  return { estado: problemas.length === 0 && porDente.every((d) => d.resultado.estado === "coerente") ? "verificada" : "inconclusiva", porDente, problemas };
}

