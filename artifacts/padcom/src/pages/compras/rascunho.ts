/** Regras puras da edição do rascunho: aprovar só vale para exatamente o que está gravado. */
export type ItemEditavel = { id: number; caixas: number };

export function rascunhoAlterado(
  itens: ItemEditavel[], caixas: Record<number, string>, observacaoGravada: string | null, observacao: string,
): boolean {
  if ((observacaoGravada ?? "").trim() !== observacao.trim()) return true;
  return itens.some((i) => Number(caixas[i.id]) !== i.caixas);
}

export function quantidadesValidas(itens: ItemEditavel[], caixas: Record<number, string>): boolean {
  return itens.every((i) => {
    const n = Number(caixas[i.id]);
    return caixas[i.id] !== "" && Number.isSafeInteger(n) && n >= 1 && n <= 9999;
  });
}

export function podeAprovar(o: { editavel: boolean; itens: number; alterado: boolean; salvando: boolean }): boolean {
  return o.editavel && o.itens > 0 && !o.alterado && !o.salvando;
}
