// PX-ODONTO-08-R3 / Kaizen (PREPARADO, NÃO ATIVADO): regras do aprendizado. Contrato e funções puras; nenhum treino, nenhuma gravação, nenhuma chamada de rede.
//  1. Cada clínica (tenant) aprende só com os próprios desfechos.
//  2. Para o aprendizado GLOBAL só entram desfechos de clínica com consentimento ativo, e SOMENTE depois de anonimizados (sem clínica, ordem, hash, selo, quem registrou, texto livre
//     e dente exato) e de passar por um piso de k registros por grupo (grupos pequenos são suprimidos para não reidentificar).
//  3. O consentimento é revogável: revogado, os desfechos da clínica saem do conjunto global na próxima montagem.
//  4. Calibração é VERSIONADA e só nasce como PROPOSTA. Não existe aqui nenhuma função que aplique ou retreine sozinha; aprovar exige uma pessoa identificada.
import { ErroOdonto } from "../odonto-servico";
import type { Desfecho, Origem, RegistroDesfecho } from "./desfechos";

export interface Consentimento { empresaId: number; concedidoEm: string; revogadoEm: string | null }
export interface AmostraGlobal { grupoDente: "incisivo" | "canino" | "pre_molar" | "molar" | "deciduo"; desfecho: Desfecho; causa: string | null; origem: Origem | null }

export const amostrasDaClinica = (registros: RegistroDesfecho[], empresaId: number): RegistroDesfecho[] => registros.filter((r) => r.empresaId === empresaId);

export function consentimentoAtivo(c: Consentimento | undefined, agora: Date): boolean {
  if (!c) return false;
  const conc = Date.parse(c.concedidoEm);
  if (!Number.isFinite(conc) || conc > agora.getTime()) return false;
  if (c.revogadoEm === null) return true;
  const rev = Date.parse(c.revogadoEm);
  return !(Number.isFinite(rev) ? rev <= agora.getTime() : true); // data de revogação ilegível conta como revogado (o lado seguro)
}
export function grupoDoDente(fdi: number): AmostraGlobal["grupoDente"] {
  if (fdi >= 51) return "deciduo";
  const p = fdi % 10;
  return p <= 2 ? "incisivo" : p === 3 ? "canino" : p <= 5 ? "pre_molar" : "molar";
}
const rotulo = (a: AmostraGlobal) => `${a.grupoDente}|${a.desfecho}|${a.causa ?? ""}|${a.origem ?? ""}`;

export function montarAmostrasGlobais(registros: RegistroDesfecho[], consentimentos: Consentimento[], agora: Date, kMinimo = 5): { amostras: AmostraGlobal[]; clinicasIncluidas: number; suprimidas: number } {
  if (!Number.isInteger(kMinimo) || kMinimo < 2) throw new ErroOdonto(400, "kMinimo precisa ser um inteiro >= 2.");
  const porEmpresa = new Map(consentimentos.map((c) => [c.empresaId, c]));
  const incluidas = new Set<number>(), cand: AmostraGlobal[] = [];
  for (const r of registros) {
    if (!consentimentoAtivo(porEmpresa.get(r.empresaId), agora)) continue;
    incluidas.add(r.empresaId);
    cand.push({ grupoDente: grupoDoDente(r.fdi), desfecho: r.desfecho, causa: r.causa, origem: r.origem });
  }
  const contagem = new Map<string, number>();
  for (const a of cand) contagem.set(rotulo(a), (contagem.get(rotulo(a)) ?? 0) + 1);
  const amostras = cand.filter((a) => (contagem.get(rotulo(a)) ?? 0) >= kMinimo);
  return { amostras, clinicasIncluidas: incluidas.size, suprimidas: cand.length - amostras.length };
}

export interface PropostaCalibracao {
  versao: number; escopo: "clinica" | "global"; empresaId: number | null; amostras: number; ajustes: Readonly<Record<string, number>>;
  estado: "proposta" | "aprovada"; aprovadaPor: number | null;
  /** Sempre falso: nenhuma calibração é aplicada ou retreinada automaticamente. */
  aplicadaAutomaticamente: false;
}
export function proporCalibracao(p: { escopo: "clinica" | "global"; empresaId?: number; versaoAtual: number; amostras: number; amostraMinima: number; ajustes: Record<string, number> }): PropostaCalibracao {
  if (p.escopo === "clinica" && !(Number.isSafeInteger(p.empresaId) && p.empresaId! > 0)) throw new ErroOdonto(400, "Calibração de clínica exige a clínica.");
  if (p.escopo === "global" && p.empresaId !== undefined) throw new ErroOdonto(400, "Calibração global não pode ser ligada a uma clínica.");
  if (!Number.isInteger(p.versaoAtual) || p.versaoAtual < 0) throw new ErroOdonto(400, "Versão atual inválida.");
  if (p.amostras < p.amostraMinima) throw new ErroOdonto(409, `Amostra insuficiente para propor calibração (${p.amostras}; mínimo ${p.amostraMinima}).`);
  if (!Object.values(p.ajustes).every(Number.isFinite)) throw new ErroOdonto(400, "Ajuste com valor não finito.");
  return { versao: p.versaoAtual + 1, escopo: p.escopo, empresaId: p.escopo === "clinica" ? p.empresaId! : null, amostras: p.amostras, ajustes: Object.freeze({ ...p.ajustes }), estado: "proposta", aprovadaPor: null, aplicadaAutomaticamente: false };
}
/** Aprovar é ato humano com pessoa identificada. Continua sem aplicar nada: a aplicação é outra fase, com ordem escrita. */
export function aprovarCalibracao(p: PropostaCalibracao, profissionalId: number): PropostaCalibracao {
  if (!Number.isSafeInteger(profissionalId) || profissionalId <= 0) throw new ErroOdonto(400, "Aprovação exige uma pessoa identificada.");
  if (p.estado !== "proposta") throw new ErroOdonto(409, "Esta calibração já foi aprovada.");
  return { ...p, estado: "aprovada", aprovadaPor: profissionalId };
}
