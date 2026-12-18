// Monetização bilateral por serviço. Dinheiro SEMPRE em centavos inteiros; percentuais em pontos-base (300 = 3%).
// Exemplos (3% e 5%) são valores editáveis de homologação; nenhuma tarifa real ativa.
export interface RegraMonetizacao {
  taxaClinicaBp: number;      // acréscimo cobrado da clínica sobre o valor dos serviços
  retencaoLabBp: number;      // retenção descontada do laboratório
  vigenciaInicio: string;     // YYYY-MM-DD
  vigenciaFim: string | null;
  cancelamentoRetemTaxaBp: number; // % das taxas que permanece após cancelamento (0 = devolve tudo)
}
export interface Extrato {
  baseCentavos: number; clinicaPagaCentavos: number; laboratorioRecebeCentavos: number;
  plataformaBrutoCentavos: number; taxaClinicaCentavos: number; retencaoLabCentavos: number;
}
const bp = (valor: number, pontos: number) => Math.round((valor * pontos) / 10000);
function checar(r: RegraMonetizacao) {
  for (const n of [r.taxaClinicaBp, r.retencaoLabBp, r.cancelamentoRetemTaxaBp]) {
    if (!Number.isInteger(n) || n < 0 || n > 10000) throw new Error("Percentual inválido (0 a 10000 pontos-base).");
  }
}
export function regraVigente(r: RegraMonetizacao, dia: string): boolean {
  return dia >= r.vigenciaInicio && (r.vigenciaFim === null || dia <= r.vigenciaFim);
}
export function calcularExtrato(servicosCentavos: number[], r: RegraMonetizacao): Extrato {
  checar(r);
  if (!servicosCentavos.length || servicosCentavos.some((v) => !Number.isInteger(v) || v <= 0)) throw new Error("Valores de serviço inválidos (centavos inteiros positivos).");
  const base = servicosCentavos.reduce((a, b) => a + b, 0);
  const taxa = bp(base, r.taxaClinicaBp), ret = bp(base, r.retencaoLabBp);
  return { baseCentavos: base, taxaClinicaCentavos: taxa, retencaoLabCentavos: ret,
    clinicaPagaCentavos: base + taxa, laboratorioRecebeCentavos: base - ret, plataformaBrutoCentavos: taxa + ret };
}
/** Estorno proporcional ao valor devolvido; cancelamento retém a parte configurada das taxas. */
export function calcularEstorno(ext: Extrato, r: RegraMonetizacao, tipo: "cancelamento" | "refacao") {
  checar(r);
  if (tipo === "refacao") return { devolveClinicaCentavos: 0, cobrancaNovaCentavos: 0, motivo: "Refação não gera nova cobrança nem nova comissão." };
  const taxas = ext.plataformaBrutoCentavos;
  const retida = bp(taxas, r.cancelamentoRetemTaxaBp);
  return { devolveClinicaCentavos: ext.clinicaPagaCentavos - retida, cobrancaNovaCentavos: 0, plataformaRetemCentavos: retida,
    laboratorioRecebeCentavos: 0, motivo: "Cancelamento." };
}
export interface LancamentoExtrato { chave: string; ordemId: number; tipo: "cobranca" | "estorno"; valorCentavos: number }
/** Livro de lançamentos idempotente: repetir ou reprocessar a mesma chave nunca duplica. */
export class ExtratoPorOrdem {
  private readonly itens = new Map<string, LancamentoExtrato>();
  lancar(l: LancamentoExtrato): { gravado: boolean } {
    if (this.itens.has(l.chave)) return { gravado: false };
    if (l.tipo === "estorno" && this.saldo(l.ordemId) - l.valorCentavos < 0) throw new Error("Estorno maior que o cobrado.");
    this.itens.set(l.chave, l); return { gravado: true };
  }
  saldo(ordemId: number): number {
    let s = 0;
    for (const l of this.itens.values()) if (l.ordemId === ordemId) s += l.tipo === "cobranca" ? l.valorCentavos : -l.valorCentavos;
    return s;
  }
  lista(ordemId: number) { return [...this.itens.values()].filter((l) => l.ordemId === ordemId); }
}
