// PAX-MASTER-05, frente B5: contrato FUTURO e independente para escâneres intraorais (OralScan). TypeScript puro: sem rede, banco ou navegador.
// Um adaptador LOCAL lê o que o escâner exportou e entrega um manifesto com a malha SEM cor e, à parte, as malhas coloridas.
// Nada aqui fala com aparelho nem com serviço externo; o contrato só diz o formato do que cada adaptador precisa devolver.
export const VERSAO_CONTRATO_ORALSCAN = 1;
export interface ArquivoManifesto { arquivo: string; sha256: string; bytes: number }
export interface ManifestoEscaneamento {
  versaoContrato: 1;
  origem: { sistema: string; versao: string };
  malhaSemCor: ArquivoManifesto & { formato: "stl" };
  malhasColoridas: Array<ArquivoManifesto & { formato: "ply" | "obj" }>;
}
export interface AdaptadorEscaneamento { id: string; descricao: string; local: true; ler(arquivos: Array<{ nome: string; bytes: Buffer }>): ManifestoEscaneamento }

const SHA = /^[0-9a-f]{64}$/;
const arquivoOk = (a: any, formatos: string[], onde: string, erros: string[]) => {
  if (!a || typeof a !== "object") { erros.push(`${onde}: ausente.`); return; }
  if (typeof a.arquivo !== "string" || !a.arquivo.trim() || /[\\/]/.test(a.arquivo)) erros.push(`${onde}: nome de arquivo inválido (sem pasta).`);
  if (typeof a.sha256 !== "string" || !SHA.test(a.sha256)) erros.push(`${onde}: sha256 deve ter 64 caracteres hexadecimais minúsculos.`);
  if (!Number.isSafeInteger(a.bytes) || a.bytes <= 0) erros.push(`${onde}: tamanho em bytes inválido.`);
  if (!formatos.includes(a.formato)) erros.push(`${onde}: formato deve ser ${formatos.join(" ou ")}.`);
  else if (typeof a.arquivo === "string" && !a.arquivo.toLowerCase().endsWith(`.${a.formato}`)) erros.push(`${onde}: a extensão do arquivo não confere com o formato ${a.formato}.`);
};

/** Valida o manifesto. Devolve a lista completa de problemas (vazia = válido). Não corrige nada. */
export function validarManifestoEscaneamento(m: unknown): string[] {
  const erros: string[] = [];
  const x = m as Partial<ManifestoEscaneamento> | null;
  if (!x || typeof x !== "object") return ["Manifesto ausente."];
  if (x.versaoContrato !== VERSAO_CONTRATO_ORALSCAN) erros.push(`versaoContrato deve ser ${VERSAO_CONTRATO_ORALSCAN}.`);
  if (!x.origem || typeof x.origem.sistema !== "string" || !x.origem.sistema.trim() || typeof x.origem.versao !== "string" || !x.origem.versao.trim()) erros.push("origem: informe sistema e versao.");
  arquivoOk(x.malhaSemCor, ["stl"], "malhaSemCor", erros);
  if (!Array.isArray(x.malhasColoridas)) erros.push("malhasColoridas deve ser uma lista (pode ser vazia).");
  else x.malhasColoridas.forEach((a, i) => arquivoOk(a, ["ply", "obj"], `malhasColoridas[${i}]`, erros));
  if (erros.length === 0) {
    const todos = [x.malhaSemCor!, ...x.malhasColoridas!];
    if (new Set(todos.map((a) => a.arquivo.toLowerCase())).size !== todos.length) erros.push("Há dois arquivos com o mesmo nome no manifesto.");
    if (new Set(todos.map((a) => a.sha256)).size !== todos.length) erros.push("Há dois arquivos com o mesmo conteúdo (sha256) no manifesto: a malha sem cor e a colorida não podem ser o mesmo arquivo.");
  }
  return erros;
}
