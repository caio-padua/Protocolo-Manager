/**
 * Interpretação determinística da escolha de clínica.
 * As opções devem ser fornecidas pelo servidor após conferir identidade e vínculos.
 * Esta função não concede acesso a documentos.
 */
export interface OpcaoClinicaAtendimento {
  empresaId: number;
  nome: string;
  cnpj: string | null;
  aliases: string[];
}

export type EscolhaClinica =
  | { tipo: "escolhida"; empresaId: number }
  | { tipo: "perguntar" };

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function formatarCnpj(cnpj: string | null): string {
  if (!cnpj?.trim()) return "não informado";
  const digitos = cnpj.replace(/\D/g, "");
  return digitos.length === 14
    ? digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    : "não informado";
}

export function montarPerguntaClinica(opcoes: OpcaoClinicaAtendimento[]): string {
  const linhas = opcoes.map((clinica, indice) =>
    `🏥 ${indice + 1}. ${clinica.nome} — CNPJ: ${formatarCnpj(clinica.cnpj)}`);
  return ["De qual clínica você está falando?", ...linhas, "Responda com o número ou o nome da clínica."].join("\n\n");
}

export function clinicasMencionadas(texto: string, opcoes: OpcaoClinicaAtendimento[]): number[] {
  const textoSeparado = ` ${normalizar(texto)} `;
  const encontrados = new Set<number>();
  for (const clinica of opcoes) {
    for (const alias of [clinica.nome, ...clinica.aliases]) {
      const termo = normalizar(alias);
      if (termo.length >= 3 && textoSeparado.includes(` ${termo} `)) encontrados.add(clinica.empresaId);
    }
  }
  return [...encontrados];
}

/**
 * Um número só é interpretado quando há uma lista previamente entregue à mesma conversa.
 * Usar exatamente a ordem salva na lista, nunca uma consulta nova que pode mudar.
 */
export function escolherClinica(
  texto: string, opcoes: OpcaoClinicaAtendimento[], listaEntregue: boolean,
): EscolhaClinica {
  const normalizado = normalizar(texto);
  if (!normalizado) return { tipo: "perguntar" };
  const numero = normalizado.match(/^(?:(?:opcao|numero) )?([0-9]+)$/);
  if (numero) {
    if (!listaEntregue) return { tipo: "perguntar" };
    const n = Number(numero[1]);
    const opcao = Number.isSafeInteger(n) && n > 0 ? opcoes[n - 1] : undefined;
    return opcao ? { tipo: "escolhida", empresaId: opcao.empresaId } : { tipo: "perguntar" };
  }
  const encontrados = clinicasMencionadas(texto, opcoes);
  return encontrados.length === 1
    ? { tipo: "escolhida", empresaId: encontrados[0] }
    : { tipo: "perguntar" };
}
