export const FONTE_PRECO_REFERENCIA = "Catálogo de referência informado pelo titular";
export const FONTE_FORNECEDOR_CATALOGO = "INSUMOS-CATALOGO: nome informado pelo titular";

export type PrecoDistribuido = {
  custoEmbalagemCentavos: number;
  custoUnitarioCentavos: number;
};

/** Alterna os dois preços pedidos pelo titular sem usar valores de terceiros. */
export function distribuirPrecoReferencia(
  indice: number,
  referenciaEmbalagemCentavos: number,
  quantidadeEmbalagem: number,
): [PrecoDistribuido, PrecoDistribuido] {
  if (!Number.isSafeInteger(indice) || indice < 0) throw new Error("Índice de catálogo inválido.");
  if (!Number.isSafeInteger(referenciaEmbalagemCentavos) || referenciaEmbalagemCentavos <= 0) {
    throw new Error("Preço de referência inválido.");
  }
  if (!Number.isSafeInteger(quantidadeEmbalagem) || quantidadeEmbalagem <= 0) {
    throw new Error("Quantidade por embalagem inválida.");
  }

  const acima = Math.round(referenciaEmbalagemCentavos * 1.2);
  const abaixo = Math.round(referenciaEmbalagemCentavos * 0.9);
  const precos = indice % 2 === 0 ? [acima, abaixo] : [abaixo, acima];
  return precos.map((custoEmbalagemCentavos) => ({
    custoEmbalagemCentavos,
    custoUnitarioCentavos: Math.max(1, Math.round(custoEmbalagemCentavos / quantidadeEmbalagem)),
  })) as [PrecoDistribuido, PrecoDistribuido];
}
