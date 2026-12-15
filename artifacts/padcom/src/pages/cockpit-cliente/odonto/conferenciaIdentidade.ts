// Conferência de identidade do exame 3D: o arquivo pertence ao cliente aberto?
// Regra do Dr. Caio: nome (sempre) + CPF e nascimento QUANDO o arquivo os traz.
// Sem CPF no arquivo e nome batendo = confirmado. Divergência em qualquer dado encontrado = NÃO confirmado.
// Só olha NOMES de arquivo (não lê o conteúdo de PDF). Nunca decide sozinho em caso de dúvida.

export interface EntradaConferencia {
  /** Nomes ORIGINAIS dos arquivos (nunca o nome padronizado pelo sistema, que já leva o nome do cliente). */
  nomesArquivos: string[];
  clienteNome: string;
  clienteCpf?: string | null;
  clienteNascimento?: string | null;
}

export type StatusConferencia = "confirmado" | "nao_confirmado" | "sem_arquivo";

export interface ResultadoConferencia {
  status: StatusConferencia;
  nomeNoArquivo: string | null;
  cpfNoArquivo: string | null;
  nascimentoNoArquivo: string | null;
  motivos: string[];
}

const LIGACOES = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);

export const semAcento = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const tokens = (t: string): string[] => semAcento(t).split(/[^A-Z0-9]+/).filter((x) => x.length > 0);
const tokensNome = (t: string): string[] => tokens(t).filter((x) => !LIGACOES.has(x));

export function cpfsEm(texto: string): string[] {
  const achados = new Set<string>();
  for (const m of texto.matchAll(/(?<!\d)(\d{3}\.?\d{3}\.?\d{3}-?\d{2})(?!\d)/g)) achados.add(m[1].replace(/\D/g, ""));
  return [...achados].filter((c) => c.length === 11);
}

/** Datas com separador (dd/mm/aaaa, dd-mm-aaaa, aaaa-mm-dd), devolvidas como aaaa-mm-dd. Sem separador = ignorada (confunde com carimbo de hora). */
export function datasEm(texto: string): string[] {
  const out = new Set<string>();
  const valida = (a: number, m: number, d: number) => a >= 1900 && a <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
  for (const m of texto.matchAll(/(?<!\d)(\d{2})[/.\-](\d{2})[/.\-](\d{4})(?!\d)/g)) if (valida(+m[3], +m[2], +m[1])) out.add(`${m[3]}-${m[2]}-${m[1]}`);
  for (const m of texto.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) if (valida(+m[1], +m[2], +m[3])) out.add(`${m[1]}-${m[2]}-${m[3]}`);
  return [...out];
}

export function normalizarNascimento(v?: string | null): string | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return datasEm(v)[0] ?? null;
}

export const formatarCpf = (c: string | null | undefined): string | null => {
  const d = (c ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : null;
};
export const formatarDataBr = (iso: string | null): string | null => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null);

export function conferirIdentidade(e: EntradaConferencia): ResultadoConferencia {
  const nomes = e.nomesArquivos.filter((n) => n.trim());
  if (nomes.length === 0) return { status: "sem_arquivo", nomeNoArquivo: null, cpfNoArquivo: null, nascimentoNoArquivo: null, motivos: ["Nenhum arquivo para conferir."] };

  const motivos: string[] = [];
  const alvo = tokensNome(e.clienteNome);
  const cobertura = (n: string) => { const t = new Set(tokens(n)); return alvo.filter((x) => t.has(x)).length; };
  const melhor = [...nomes].sort((a, b) => cobertura(b) - cobertura(a))[0];
  const nomeOk = alvo.length >= 2 && cobertura(melhor) === alvo.length;
  if (!nomeOk) motivos.push("O nome do cliente não aparece por inteiro no nome de nenhum arquivo.");

  const textoTodo = nomes.join(" | ");
  const cpfsArq = cpfsEm(textoTodo);
  const cpfCad = (e.clienteCpf ?? "").replace(/\D/g, "");
  let cpfOk = true;
  if (cpfsArq.length > 0) {
    if (cpfCad.length !== 11) { cpfOk = false; motivos.push("O arquivo traz CPF, mas o cadastro do cliente não tem CPF para comparar."); }
    else if (!cpfsArq.includes(cpfCad)) { cpfOk = false; motivos.push("O CPF do arquivo é diferente do CPF do cadastro."); }
  }

  const datasArq = datasEm(textoTodo);
  const nascCad = normalizarNascimento(e.clienteNascimento);
  // Data solta em nome de arquivo costuma ser a data do exame, então só vale como PROVA a favor (nunca reprova).
  const nascEncontrada = nascCad && datasArq.includes(nascCad) ? nascCad : null;

  const ok = nomeOk && cpfOk;
  return {
    status: ok ? "confirmado" : "nao_confirmado",
    nomeNoArquivo: nomeOk ? melhor : (cobertura(melhor) > 0 ? melhor : null),
    cpfNoArquivo: cpfsArq.length ? formatarCpf(cpfsArq[0]) : null,
    nascimentoNoArquivo: nascEncontrada ? formatarDataBr(nascEncontrada) : null,
    motivos,
  };
}
