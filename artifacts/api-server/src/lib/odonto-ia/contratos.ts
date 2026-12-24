// PAX-MASTER-05, frente C: contratos VERSIONADOS das três IAs do Cara e Coroa e validador. TypeScript puro (sem rede, banco, navegador): o Codex pode copiar este
// arquivo e o ../odonto-4d/ajuste.ts e rodar os testes sozinho. Nenhuma IA é chamada aqui: este arquivo só diz o que cada IA pode receber e devolver.
//
//   IA 1 "visao"     lê as vistas e segmenta (dente, gengiva, papila) em 2D normalizado; nunca devolve geometria 3D.
//   IA 2 "projeto"   propõe a RECEITA por dente em vocabulário fechado (campos e limites do modelo da peça); o motor é quem escreve a malha.
//   IA 3 "auditoria" audita de forma independente; aponta achados e parecer, mas NUNCA libera fabricação. Divergência vai ao dentista.
//
// Regras do contrato: provedor ausente = "nao_executado" (nunca resultado inventado); saída fora do contrato é descartada inteira; texto livre nunca vira medida;
// entrada não leva identidade (nome, CPF etc.); a decisão final é sempre humana.
import { CAMPO_POR_REGIAO } from "../odonto-4d/ajuste";

export const VERSAO_CONTRATO_IA = 1;
export type PapelIA = "visao" | "projeto" | "auditoria";
export const PAPEIS_IA: readonly PapelIA[] = ["visao", "projeto", "auditoria"];
export interface ContratoIA { papel: PapelIA; versao: number; descricao: string; entrada: string[]; saida: string[]; naoFaz: string[] }

const CHAVES_IDENTIDADE = new Set(["nome", "nomecompleto", "cpf", "rg", "email", "telefone", "celular", "whatsapp", "endereco", "nascimento", "datanascimento", "clienteid", "pacienteid", "clientid", "prontuario"]);
const CHAVES_GEOMETRIA_3D = new Set(["z", "xyz", "vertices", "vertice", "vertices3d", "coordenadas3d", "coordenadas", "malha", "mesh", "triangulos", "normais", "stl", "glb", "obj", "ply", "pontos3d"]);
const CHAVES_LIBERACAO = new Set(["aprovado", "liberado", "liberar", "liberarfabricacao", "liberadoparafabricacao", "autorizado", "aprovar"]);
const FORMATOS_VISTA = ["jpg", "png", "webp"];
const SEM_LIMITE = 12;

const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Varre o objeto inteiro (qualquer profundidade) atrás de chaves proibidas. Devolve o caminho de cada ocorrência. */
function acharChaves(v: unknown, proibidas: Set<string>, caminho = "$", saida: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x, i) => acharChaves(x, proibidas, `${caminho}[${i}]`, saida));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (proibidas.has(norm(k))) saida.push(`${caminho}.${k}`); acharChaves(x, proibidas, `${caminho}.${k}`, saida); }
  return saida;
}
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** ESQUEMA FECHADO: qualquer campo fora da lista do contrato é recusado, em qualquer idioma ou grafia. As listas de chaves proibidas abaixo ficam só como defesa extra com mensagem específica. */
function soChaves(x: Record<string, unknown>, permitidas: readonly string[], onde: string, p: string[]): void {
  for (const k of Object.keys(x)) if (!permitidas.includes(k)) p.push(`${onde}: o campo "${k}" não existe no contrato e foi recusado (o contrato é fechado: nada além do previsto é aceito).`);
}
const CHAVES_ENTRADA_BASE = ["versaoContrato", "casoChave", "sintetico"];
const fdiOk = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 11 && v <= 85;
const frac = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1;
const textoOk = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const mm = (n: number) => n.toFixed(2).replace(".", ",");
const SHA = /^[0-9a-f]{64}$/;

export const CAMPOS_DA_RECEITA: readonly string[] = Object.values(CAMPO_POR_REGIAO).filter((d): d is NonNullable<typeof d> => d !== null).map((d) => d.campo);
const LIMITE_DO_CAMPO = new Map(Object.values(CAMPO_POR_REGIAO).filter((d): d is NonNullable<typeof d> => d !== null).map((d) => [d.campo, d]));

function cabecalho(x: unknown, papel: PapelIA, tipo: "entrada" | "saida", p: string[]): x is Record<string, unknown> {
  if (!objeto(x)) { p.push(`${tipo}: precisa ser um objeto.`); return false; }
  if (x.versaoContrato !== VERSAO_CONTRATO_IA) p.push(`${tipo}: versaoContrato ${String(x.versaoContrato)} não é suportada (suportadas: ${VERSAO_CONTRATO_IA}).`);
  if (tipo === "saida" && x.papel !== papel) p.push(`saida: papel deve ser "${papel}".`);
  return true;
}

function validarEntrada(papel: PapelIA, x: unknown): string[] {
  const p: string[] = [];
  if (!cabecalho(x, papel, "entrada", p)) return p;
  soChaves(x, [...CHAVES_ENTRADA_BASE, ...(papel === "visao" ? ["vistas"] : papel === "projeto" ? ["dentes", "segmentacao"] : ["projeto"])], "entrada", p);
  for (const c of acharChaves(x, CHAVES_IDENTIDADE)) p.push(`entrada: ${c} é dado de identificação e não pode seguir para a IA.`);
  if (x.sintetico !== true) p.push("entrada: nesta fase só casos sintéticos (sintetico: true) podem ser enviados.");
  if (!textoOk(x.casoChave, 80) || !/^[A-Za-z0-9:_-]{3,80}$/.test(String(x.casoChave))) p.push("entrada: casoChave inválida (3 a 80 letras, números, dois-pontos, hífen ou sublinhado).");
  if (papel === "visao") {
    if (!Array.isArray(x.vistas) || x.vistas.length < 1 || x.vistas.length > SEM_LIMITE) p.push(`entrada: vistas deve ter de 1 a ${SEM_LIMITE} itens.`);
    else x.vistas.forEach((v, i) => {
      if (objeto(v)) soChaves(v, ["id", "sha256", "formato"], `entrada: vistas[${i}]`, p);
      if (!objeto(v) || !textoOk(v.id, 40) || typeof v.sha256 !== "string" || !SHA.test(v.sha256) || !FORMATOS_VISTA.includes(String(v.formato))) p.push(`entrada: vistas[${i}] precisa de id, sha256 (64 hexadecimais minúsculos) e formato ${FORMATOS_VISTA.join("/")}.`);
    });
  }
  if (papel === "projeto") {
    if (!Array.isArray(x.dentes) || x.dentes.length < 1 || !x.dentes.every(fdiOk)) p.push("entrada: dentes deve listar ao menos um FDI válido (11 a 85).");
    if (!objeto(x.segmentacao)) p.push("entrada: segmentacao (saída validada da IA 1) é obrigatória.");
    else p.push(...validarSaida("visao", x.segmentacao).map((e) => `entrada.segmentacao: ${e}`));
  }
  if (papel === "auditoria") {
    if (!objeto(x.projeto)) p.push("entrada: projeto (saída validada da IA 2) é obrigatório.");
    else p.push(...validarSaida("projeto", x.projeto).map((e) => `entrada.projeto: ${e}`));
  }
  return p;
}

function validarSaida(papel: PapelIA, x: unknown): string[] {
  const p: string[] = [];
  if (!cabecalho(x, papel, "saida", p)) return p;
  for (const c of acharChaves(x, CHAVES_GEOMETRIA_3D)) p.push(`saida: ${c} é geometria 3D; a IA não escreve coordenadas nem malha (só o motor escreve).`);
  for (const c of acharChaves(x, CHAVES_LIBERACAO)) p.push(`saida: ${c} tenta liberar ou aprovar; nenhuma IA libera fabricação, quem decide é o dentista.`);
  for (const c of acharChaves(x, CHAVES_IDENTIDADE)) p.push(`saida: ${c} é dado de identificação e não pode voltar da IA.`);
  soChaves(x, papel === "visao" ? ["versaoContrato", "papel", "segmentos", "naoVisto"] : papel === "projeto" ? ["versaoContrato", "papel", "propostas"] : ["versaoContrato", "papel", "parecer", "achados"], "saida", p);
  if (papel === "visao") {
    if (!Array.isArray(x.segmentos)) p.push("saida: segmentos deve ser uma lista.");
    else x.segmentos.forEach((s, i) => {
      const o = `segmentos[${i}]`;
      if (!objeto(s)) { p.push(`saida: ${o} inválido.`); return; }
      soChaves(s, ["fdi", "tipo", "confianca", "origem", "vista", "caixa2d"], `saida: ${o}`, p);
      if (objeto(s.caixa2d)) soChaves(s.caixa2d, ["x", "y", "largura", "altura"], `saida: ${o}.caixa2d`, p);
      if (!fdiOk(s.fdi)) p.push(`saida: ${o}.fdi inválido.`);
      if (!["dente", "gengiva", "papila"].includes(String(s.tipo))) p.push(`saida: ${o}.tipo deve ser dente, gengiva ou papila.`);
      if (!frac(s.confianca)) p.push(`saida: ${o}.confianca deve estar entre 0 e 1.`);
      if (!["observado", "inferido"].includes(String(s.origem))) p.push(`saida: ${o}.origem deve ser observado ou inferido (hipótese nunca vira escaneamento).`);
      if (!textoOk(s.vista, 40)) p.push(`saida: ${o}.vista é obrigatória.`);
      const c = s.caixa2d;
      if (!objeto(c) || !frac(c.x) || !frac(c.y) || !frac(c.largura) || !frac(c.altura) || Number(c.x) + Number(c.largura) > 1.0000001 || Number(c.y) + Number(c.altura) > 1.0000001) p.push(`saida: ${o}.caixa2d deve ser x, y, largura e altura normalizados (0 a 1) e caber na imagem.`);
    });
    if (!Array.isArray(x.naoVisto) || !x.naoVisto.every(fdiOk)) p.push("saida: naoVisto deve listar os FDI que a IA não conseguiu ver (pode ser vazia).");
  }
  if (papel === "projeto") {
    if (!Array.isArray(x.propostas) || x.propostas.length < 1) p.push("saida: propostas deve ter ao menos um item.");
    else x.propostas.forEach((s, i) => {
      const o = `propostas[${i}]`;
      if (!objeto(s)) { p.push(`saida: ${o} inválido.`); return; }
      soChaves(s, ["fdi", "confiancaDeclarada", "justificativa", "receita"], `saida: ${o}`, p);
      if (!fdiOk(s.fdi)) p.push(`saida: ${o}.fdi inválido.`);
      if (!Number.isInteger(s.confiancaDeclarada) || Number(s.confiancaDeclarada) < 0 || Number(s.confiancaDeclarada) > 100) p.push(`saida: ${o}.confiancaDeclarada deve ser inteiro de 0 a 100.`);
      if (!textoOk(s.justificativa, 400)) p.push(`saida: ${o}.justificativa é obrigatória (até 400 caracteres).`);
      if (!Array.isArray(s.receita) || s.receita.length < 1) { p.push(`saida: ${o}.receita deve ter ao menos uma operação.`); return; }
      const valores: number[] = [], vistos = new Set<string>();
      s.receita.forEach((r, j) => {
        const q = `${o}.receita[${j}]`;
        if (!objeto(r)) { p.push(`saida: ${q} inválido.`); return; }
        soChaves(r, ["campo", "valorMm", "unidade"], `saida: ${q}`, p);
        const lim = typeof r.campo === "string" ? LIMITE_DO_CAMPO.get(r.campo) : undefined;
        if (!lim) { p.push(`saida: ${q}.campo "${String(r.campo)}" fora do vocabulário (${CAMPOS_DA_RECEITA.join(", ")}).`); return; }
        if (vistos.has(lim.campo)) p.push(`saida: ${q}.campo "${lim.campo}" repetido na mesma proposta.`); vistos.add(lim.campo);
        if (typeof r.valorMm !== "number" || !Number.isFinite(r.valorMm)) p.push(`saida: ${q}.valorMm deve ser número em milímetros.`);
        else if (r.valorMm < lim.minMm || r.valorMm > lim.maxMm) p.push(`saida: ${q}.valorMm ${mm(r.valorMm)} fora do intervalo de ${lim.rotulo} (${mm(lim.minMm)} a ${mm(lim.maxMm)} mm).`);
        else valores.push(r.valorMm);
        if (r.unidade !== "mm") p.push(`saida: ${q}.unidade deve ser "mm".`);
      });
      // Texto livre nunca vira medida: toda medida citada na justificativa precisa existir na receita estruturada.
      if (typeof s.justificativa === "string") for (const n of medidasNoTexto(s.justificativa)) if (!valores.some((v) => Math.abs(v - n) < 0.0005)) p.push(`saida: ${o}.justificativa cita ${mm(n)} mm, que não está na receita (medida citada em texto não vale).`);
    });
  }
  if (papel === "auditoria") {
    if (!["sem_ressalva", "com_ressalva", "recomenda_nao_seguir"].includes(String(x.parecer))) p.push("saida: parecer deve ser sem_ressalva, com_ressalva ou recomenda_nao_seguir.");
    if (!Array.isArray(x.achados)) p.push("saida: achados deve ser uma lista (pode ser vazia).");
    else {
      x.achados.forEach((a, i) => {
        const o = `achados[${i}]`;
        if (!objeto(a)) { p.push(`saida: ${o} inválido.`); return; }
        soChaves(a, ["fdi", "severidade", "descricao", "evidencia"], `saida: ${o}`, p);
        if (!fdiOk(a.fdi)) p.push(`saida: ${o}.fdi inválido.`);
        if (!["info", "atencao", "bloqueio"].includes(String(a.severidade))) p.push(`saida: ${o}.severidade deve ser info, atencao ou bloqueio.`);
        if (!textoOk(a.descricao, 400)) p.push(`saida: ${o}.descricao é obrigatória (até 400 caracteres).`);
        if (!Array.isArray(a.evidencia) || a.evidencia.length < 1 || !a.evidencia.every((e) => textoOk(e, 200))) p.push(`saida: ${o}.evidencia deve ter ao menos um item de texto (achado sem evidência não vale).`);
      });
      const temBloqueio = x.achados.some((a) => objeto(a) && a.severidade === "bloqueio");
      if (temBloqueio && x.parecer !== "recomenda_nao_seguir") p.push("saida: há achado de bloqueio, então o parecer deve ser recomenda_nao_seguir.");
      if (x.parecer === "sem_ressalva" && x.achados.some((a) => objeto(a) && a.severidade !== "info")) p.push("saida: parecer sem_ressalva não combina com achado de atenção ou bloqueio.");
    }
  }
  return p;
}

/** Medidas escritas em milímetros no texto ("0,6 mm", "0.45mm"). */
export function medidasNoTexto(t: string): number[] {
  return [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*mm\b/gi)].map((m) => Number(m[1]!.replace(",", ".")));
}

const DESCRICOES: Record<PapelIA, ContratoIA> = {
  visao: { papel: "visao", versao: VERSAO_CONTRATO_IA, descricao: "IA 1: lê as vistas fotográficas e segmenta dente, gengiva e papila em 2D normalizado.",
    entrada: ["versaoContrato", "casoChave", "sintetico (true)", "vistas[{id, sha256, formato}]"], saida: ["versaoContrato", "papel", "segmentos[{fdi, tipo, confianca 0-1, origem observado|inferido, vista, caixa2d}]", "naoVisto[fdi]"],
    naoFaz: ["não devolve geometria 3D", "não recebe identificação da pessoa", "não promove hipótese a observação"] },
  projeto: { papel: "projeto", versao: VERSAO_CONTRATO_IA, descricao: "IA 2: propõe a receita por dente em vocabulário fechado (campo, valor em mm, unidade); o motor escreve a malha.",
    entrada: ["versaoContrato", "casoChave", "sintetico (true)", "dentes[fdi]", "segmentacao (saída da IA 1 já validada)"], saida: ["versaoContrato", "papel", "propostas[{fdi, receita[{campo, valorMm, unidade mm}], justificativa, confiancaDeclarada 0-100}]"],
    naoFaz: ["não escreve coordenadas nem malha", "não usa campo fora do vocabulário nem valor fora do intervalo", "medida em texto livre não vale"] },
  auditoria: { papel: "auditoria", versao: VERSAO_CONTRATO_IA, descricao: "IA 3: audita a proposta de forma independente; achados com evidência e parecer. Nunca libera.",
    entrada: ["versaoContrato", "casoChave", "sintetico (true)", "projeto (saída da IA 2 já validada)"], saida: ["versaoContrato", "papel", "parecer", "achados[{fdi, severidade, descricao, evidencia[]}]"],
    naoFaz: ["não aprova nem libera fabricação", "achado sem evidência é recusado", "bloqueio exige parecer recomenda_nao_seguir"] },
};

export const CONTRATOS: Readonly<Record<PapelIA, Readonly<Record<number, ContratoIA & { validarEntrada: (x: unknown) => string[]; validarSaida: (x: unknown) => string[] }>>>> = {
  visao: { 1: { ...DESCRICOES.visao, validarEntrada: (x) => validarEntrada("visao", x), validarSaida: (x) => validarSaida("visao", x) } },
  projeto: { 1: { ...DESCRICOES.projeto, validarEntrada: (x) => validarEntrada("projeto", x), validarSaida: (x) => validarSaida("projeto", x) } },
  auditoria: { 1: { ...DESCRICOES.auditoria, validarEntrada: (x) => validarEntrada("auditoria", x), validarSaida: (x) => validarSaida("auditoria", x) } },
};
export const listarContratos = (): ContratoIA[] => PAPEIS_IA.flatMap((p) => Object.values(CONTRATOS[p]).map(({ validarEntrada: _e, validarSaida: _s, ...meta }) => meta));

/** Provedor de IA. Dublê de teste precisa se declarar (`duble: true` + `identificacao`): o resultado sempre diz quem o produziu e nunca se passa por IA real. */
export type Provedor = ((entrada: unknown, contexto: { papel: PapelIA; versao: number }) => Promise<unknown>) & { identificacao?: string; duble?: boolean; modelo?: string };
export interface IdentidadeProvedor { identificacao: string; duble: boolean; modelo?: string }
export type ResultadoExecucao =
  | { estado: "nao_executado"; motivo: string }
  | { estado: "entrada_invalida"; problemas: string[] }
  | { estado: "falha_provedor"; erro: string }
  | { estado: "saida_invalida"; problemas: string[] }
  | { estado: "executado"; saida: Record<string, unknown>; provedor: IdentidadeProvedor; fdiAutorizados: number[] | null };

/** Opções decididas PELO SERVIDOR (nunca pelo navegador): lista de FDI que esta execução pode tocar, vinda do caso gravado. A interseção com a lista da própria entrada vale. */
export interface OpcoesExecucao {
  fdiAutorizados?: readonly number[];
  /** Só o auditor: vale a lista do SERVIDOR (todos os dentes da ordem), não só os dentes que a IA 2 propôs. O auditor precisa poder apontar o dente vizinho ou o dente onde o defeito de fato está; dente fora da ordem continua recusado. */
  auditoriaTodaAOrdem?: boolean;
}

const fdisDe = (v: unknown): number[] => (Array.isArray(v) ? v.filter(fdiOk) : []);
/** FDI AUTORIZADOS, congelados ANTES de chamar o provedor. projeto: os dentes da entrada. auditoria: os dentes das propostas recebidas. visao: só o que o servidor declarar. */
function fdiPermitidos(papel: PapelIA, entrada: Record<string, unknown>, opcoes?: OpcoesExecucao): ReadonlySet<number> | null {
  let base: Set<number> | null = null;
  if (papel === "projeto") base = new Set(fdisDe(entrada.dentes));
  else if (papel === "auditoria" && !(opcoes?.auditoriaTodaAOrdem && opcoes.fdiAutorizados)) base = new Set(objeto(entrada.projeto) && Array.isArray(entrada.projeto.propostas) ? entrada.projeto.propostas.flatMap((p) => (objeto(p) && fdiOk(p.fdi) ? [p.fdi as number] : [])) : []);
  if (opcoes?.fdiAutorizados) {
    const srv = new Set(opcoes.fdiAutorizados.filter(fdiOk));
    base = base === null ? srv : new Set([...base].filter((f) => srv.has(f)));
  }
  return base;
}
/** Todo FDI citado na saída precisa estar na lista congelada; proposta duplicada para o mesmo dente é ambígua e também é recusada. */
function conferirFdiDaSaida(papel: PapelIA, saida: Record<string, unknown>, permitidos: ReadonlySet<number> | null): string[] {
  if (permitidos === null) return [];
  const p: string[] = [];
  const checar = (lista: unknown, rotulo: string, chave: string | null) => {
    if (!Array.isArray(lista)) return;
    const vistos = new Set<number>();
    lista.forEach((x, i) => {
      const f = chave === null ? x : objeto(x) ? x[chave] : undefined;
      if (typeof f !== "number") return;
      if (!permitidos.has(f)) p.push(`saida: ${rotulo}[${i}] cita o dente ${f}, que não foi autorizado para esta execução (autorizados: ${[...permitidos].sort((a, b) => a - b).join(", ") || "nenhum"}).`);
      if (papel === "projeto" && vistos.has(f)) p.push(`saida: ${rotulo}[${i}] repete o dente ${f}; cada dente tem uma única proposta.`);
      vistos.add(f);
    });
  };
  if (papel === "projeto") checar(saida.propostas, "propostas", "fdi");
  if (papel === "auditoria") checar(saida.achados, "achados", "fdi");
  if (papel === "visao") { checar(saida.segmentos, "segmentos", "fdi"); checar(saida.naoVisto, "naoVisto", null); }
  return p;
}

/** Única porta de execução. Sem provedor: "não executado", sem chamar nada e sem resultado inventado. Saída inválida é descartada inteira.
 *  O provedor recebe uma CÓPIA da entrada (mutação do provedor não altera a lista de dentes já congelada) e a saída é copiada antes de validar (o provedor não muda a saída depois). */
export async function executarIA(papel: PapelIA, entrada: unknown, provedor?: Provedor | null, opcoes?: OpcoesExecucao): Promise<ResultadoExecucao> {
  const c = CONTRATOS[papel]?.[VERSAO_CONTRATO_IA];
  if (!c) return { estado: "entrada_invalida", problemas: [`Papel de IA desconhecido: ${String(papel)}.`] };
  const problemas = c.validarEntrada(entrada);
  if (problemas.length) return { estado: "entrada_invalida", problemas };
  if (!provedor) return { estado: "nao_executado", motivo: "Nenhum provedor de IA está configurado neste ambiente. Nada foi enviado e nenhum resultado foi gerado." };
  const permitidos = fdiPermitidos(papel, entrada as Record<string, unknown>, opcoes);
  if (permitidos !== null && permitidos.size === 0) return { estado: "entrada_invalida", problemas: ["entrada: nenhum dente autorizado para esta execução."] };
  let bruta: unknown;
  try { bruta = await provedor(structuredClone(entrada), { papel, versao: VERSAO_CONTRATO_IA }); } catch (e) { return { estado: "falha_provedor", erro: e instanceof Error ? e.message.slice(0, 300) : "falha desconhecida" }; }
  let saida: unknown;
  try { saida = structuredClone(bruta); } catch { return { estado: "saida_invalida", problemas: ["saida: não é um dado simples (funções ou referências circulares não são aceitas)."] }; }
  const ruins = [...c.validarSaida(saida), ...(objeto(saida) ? conferirFdiDaSaida(papel, saida, permitidos) : [])];
  if (ruins.length) return { estado: "saida_invalida", problemas: ruins };
  return { estado: "executado", saida: saida as Record<string, unknown>, provedor: { identificacao: provedor.identificacao ?? "provedor-sem-identificacao", duble: provedor.duble === true, ...(provedor.modelo ? { modelo: provedor.modelo } : {}) }, fdiAutorizados: permitidos === null ? null : [...permitidos].sort((a, b) => a - b) };
}


export interface Divergencia { fdi: number; motivo: string; severidade: "atencao" | "bloqueio" }
/** Cruza a proposta (IA 2) com a auditoria (IA 3). A decisão é SEMPRE humana: este retorno nunca diz "aprovado". */
export function consolidarParaDentista(projeto: Record<string, unknown>, auditoria: Record<string, unknown>): { decisaoHumana: "obrigatoria"; divergencias: Divergencia[]; parecerDaAuditoria: string; dentesSemAchado: number[] } {
  const propostos = ((projeto.propostas as Array<{ fdi: number }>) ?? []).map((p) => p.fdi);
  const achados = (auditoria.achados as Array<{ fdi: number; severidade: string; descricao: string }>) ?? [];
  const divergencias = achados.filter((a) => a.severidade !== "info").map((a) => ({ fdi: a.fdi, motivo: a.descricao, severidade: a.severidade as "atencao" | "bloqueio" }));
  const comAchado = new Set(achados.map((a) => a.fdi));
  return { decisaoHumana: "obrigatoria", divergencias, parecerDaAuditoria: String(auditoria.parecer), dentesSemAchado: propostos.filter((f) => !comAchado.has(f)) };
}
