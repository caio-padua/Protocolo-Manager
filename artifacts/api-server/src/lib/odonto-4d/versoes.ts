// Versões imutáveis por peça, três aprovações separadas e invalidação em cascata.
export type Aprovacao = "estetica" | "clinica" | "tecnica";
export interface VersaoPeca { numero: number; parametros: Record<string, number | string>; autor: string; criadaEm: string; aprovacoes: Partial<Record<Aprovacao, { por: string; em: string }>>; }
export interface Peca { fdi: number; tipo: "lente" | "coroa" | "implante" | "ponte" | "ponteiro"; dependeDe: number[]; versoes: VersaoPeca[]; }
export class ConflitoDeVersao extends Error {}

export class CasoOdonto {
  private pecas = new Map<number, Peca>();
  constructor(readonly empresaId: number, readonly clienteId: number) {}
  adicionar(fdi: number, tipo: Peca["tipo"], parametros: VersaoPeca["parametros"], autor: string, agora: string, dependeDe: number[] = []) {
    if (this.pecas.has(fdi)) throw new Error(`Peça ${fdi} já existe.`);
    this.pecas.set(fdi, { fdi, tipo, dependeDe, versoes: [{ numero: 1, parametros: { ...parametros }, autor, criadaEm: agora, aprovacoes: {} }] });
  }
  peca(fdi: number): Peca { const p = this.pecas.get(fdi); if (!p) throw new Error(`Peça ${fdi} inexistente.`); return p; }
  atual(fdi: number): VersaoPeca { const v = this.peca(fdi).versoes; return v[v.length - 1]!; }
  /** Nunca altera versão existente: cria nova. Concorrência otimista por versão-base. */
  editar(fdi: number, versaoBase: number, mudanca: VersaoPeca["parametros"], autor: string, agora: string): VersaoPeca {
    const p = this.peca(fdi), cur = this.atual(fdi);
    if (cur.numero !== versaoBase) throw new ConflitoDeVersao(`Peça ${fdi}: versão atual é ${cur.numero}, edição partiu da ${versaoBase}.`);
    const nova: VersaoPeca = { numero: cur.numero + 1, parametros: { ...cur.parametros, ...mudanca }, autor, criadaEm: agora, aprovacoes: {} };
    p.versoes.push(nova);
    this.invalidarDependentes(fdi);
    return nova;
  }
  private invalidarDependentes(origem: number) {
    const visitados = new Set<number>([origem]); const fila = [origem];
    while (fila.length) {
      const f = fila.shift()!;
      for (const p of this.pecas.values()) if (p.dependeDe.includes(f) && !visitados.has(p.fdi)) {
        visitados.add(p.fdi); fila.push(p.fdi);
        const v = p.versoes[p.versoes.length - 1]!; v.aprovacoes = {}; // aprovação afetada, versão preservada
      }
    }
  }
  aprovar(fdi: number, tipo: Aprovacao, por: string, em: string) { this.atual(fdi).aprovacoes[tipo] = { por, em }; }
  liberadaParaFabricacao(fdi: number): { ok: boolean; faltam: Aprovacao[] } {
    const a = this.atual(fdi).aprovacoes; const faltam = (["estetica", "clinica", "tecnica"] as Aprovacao[]).filter((t) => !a[t]);
    return { ok: faltam.length === 0, faltam };
  }
}
