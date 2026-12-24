// PX-ODONTO-08-R3 / Kaizen (PREPARADO, NÃO ATIVADO): desfecho de cada peça (acerto, ajuste ou refação) ligado à VERSÃO da peça e a uma CAUSA de lista fechada.
// Não existe causa "desconhecido": quem registra escolhe uma causa do catálogo ou descreve outra por escrito e informa a origem. A MÁQUINA fica separada do DESENHO:
// a origem sai da causa do catálogo (não é digitada), então "máquina" e "desenho" nunca se misturam nas contagens.
// Função pura: valida e normaliza o registro. A TABELA de desfechos ainda NÃO existe (DDL planejada em specs/pax-odonto-e1-r3-plano.md); nada aqui grava em banco.
import { ErroOdonto } from "../odonto-servico";

export const DESFECHOS = ["acerto", "ajuste", "refacao"] as const;
export type Desfecho = (typeof DESFECHOS)[number];
export const ORIGENS = ["desenho", "maquina", "material", "clinica", "captura"] as const;
export type Origem = (typeof ORIGENS)[number];
/** Catálogo fechado: causa -> origem. Mudar o catálogo é decisão de produto (vira tabela com tela administrativa em fase futura). */
export const CATALOGO_CAUSAS: Readonly<Record<string, Origem>> = Object.freeze({
  margem_aberta: "desenho", contato_proximal: "desenho", espessura_insuficiente: "desenho", forma_anatomica: "desenho", oclusao: "desenho",
  erro_de_captura: "captura", vista_incompleta: "captura",
  desgaste_de_ferramenta: "maquina", calibracao_da_maquina: "maquina", retracao_de_forno: "maquina",
  material_com_defeito: "material",
  pedido_alterado_pela_clinica: "clinica", erro_de_comunicacao: "clinica",
});
export const CAUSA_DESCRITA = "outra_descrita";
const PROIBIDAS = /^(desconhecid[oa]s?|n\/?a|nao sei|nenhuma|sem causa|indefinid[oa]|outro|outra|unknown|-)$/;
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const SHA = /^[0-9a-f]{64}$/;

export interface EntradaDesfecho {
  empresaId: number; ordemRef: string; fdi: number; pecaVersao: number; pecaSha256: string; seloManifesto: string;
  desfecho: string; causa?: string | null; origem?: string | null; descricao?: string | null; registradoPor: number;
}
export interface RegistroDesfecho {
  empresaId: number; ordemRef: string; fdi: number; pecaVersao: number; pecaSha256: string; seloManifesto: string;
  desfecho: Desfecho; causa: string | null; origem: Origem | null; descricao: string | null; registradoPor: number;
}

export function validarDesfecho(e: EntradaDesfecho): RegistroDesfecho {
  const bad = (m: string): never => { throw new ErroOdonto(400, m); };
  if (!Number.isSafeInteger(e.empresaId) || e.empresaId <= 0) bad("Informe a clínica (empresaId).");
  if (typeof e.ordemRef !== "string" || !/^[A-Za-z0-9:_-]{3,80}$/.test(e.ordemRef)) bad("ordemRef inválida.");
  if (!Number.isInteger(e.fdi) || e.fdi < 11 || e.fdi > 85) bad("Dente (FDI) inválido.");
  if (!Number.isSafeInteger(e.pecaVersao) || e.pecaVersao < 1) bad("O desfecho precisa estar ligado a uma versão da peça (pecaVersao >= 1).");
  if (!SHA.test(e.pecaSha256) || !SHA.test(e.seloManifesto)) bad("O desfecho precisa trazer o hash da peça e o selo do manifesto (64 caracteres hexadecimais).");
  if (!Number.isSafeInteger(e.registradoPor) || e.registradoPor <= 0) bad("Informe quem registrou o desfecho.");
  if (!(DESFECHOS as readonly string[]).includes(e.desfecho)) bad(`Desfecho inválido. Use um de: ${DESFECHOS.join(", ")}.`);
  const d = e.desfecho as Desfecho;
  const base = { empresaId: e.empresaId, ordemRef: e.ordemRef, fdi: e.fdi, pecaVersao: e.pecaVersao, pecaSha256: e.pecaSha256, seloManifesto: e.seloManifesto, desfecho: d, registradoPor: e.registradoPor };
  if (d === "acerto") {
    if (e.causa) bad("Acerto não tem causa: a causa só existe para ajuste e refação.");
    return { ...base, causa: null, origem: null, descricao: null };
  }
  const causa = typeof e.causa === "string" ? e.causa.trim() : "";
  if (!causa || PROIBIDAS.test(norm(causa))) bad(`${d === "ajuste" ? "Ajuste" : "Refação"} exige uma causa do catálogo; "desconhecido" e equivalentes não são aceitos.`);
  if (causa === CAUSA_DESCRITA) {
    const desc = typeof e.descricao === "string" ? e.descricao.trim() : "";
    if (desc.length < 20 || PROIBIDAS.test(norm(desc))) bad("A causa descrita precisa de uma explicação por escrito (mínimo de 20 caracteres), sem \"desconhecido\".");
    if (!e.origem || !(ORIGENS as readonly string[]).includes(e.origem)) bad(`Na causa descrita, informe a origem: ${ORIGENS.join(", ")}.`);
    return { ...base, causa, origem: e.origem as Origem, descricao: desc };
  }
  const origem = CATALOGO_CAUSAS[causa];
  if (!origem) return bad(`Causa fora do catálogo: "${causa}". Use uma do catálogo ou "${CAUSA_DESCRITA}" com descrição.`);
  if (e.origem && e.origem !== origem) bad(`A causa "${causa}" pertence à origem ${origem}; a origem enviada (${e.origem}) foi recusada.`);
  return { ...base, causa, origem, descricao: typeof e.descricao === "string" && e.descricao.trim() ? e.descricao.trim() : null };
}

export interface ResumoDesfechos { empresaId: number; total: number; porDesfecho: Record<Desfecho, number>; porOrigem: Record<Origem, { ajuste: number; refacao: number }>; porCausa: Record<string, number> }
/** Resumo de UMA clínica: registros de outra clínica nunca entram na conta. */
export function resumirDesfechos(registros: RegistroDesfecho[], empresaId: number): ResumoDesfechos {
  const r: ResumoDesfechos = { empresaId, total: 0, porDesfecho: { acerto: 0, ajuste: 0, refacao: 0 }, porOrigem: Object.fromEntries(ORIGENS.map((o) => [o, { ajuste: 0, refacao: 0 }])) as ResumoDesfechos["porOrigem"], porCausa: {} };
  for (const x of registros) {
    if (x.empresaId !== empresaId) continue;
    r.total++; r.porDesfecho[x.desfecho]++;
    if (x.desfecho !== "acerto" && x.origem && x.causa) { r.porOrigem[x.origem][x.desfecho]++; r.porCausa[x.causa] = (r.porCausa[x.causa] ?? 0) + 1; }
  }
  return r;
}
