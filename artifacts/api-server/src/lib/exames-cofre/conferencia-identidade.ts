// Conferência de identidade dos arquivos de exame, no SERVIDOR (autoridade final).
// Evidência = nomes dos arquivos + texto extraído dos PDFs. Espelha o módulo da tela do cockpit
// (artifacts/padcom/.../odonto/conferenciaIdentidade.ts); a tela só mostra, quem decide é este.
export type Rigor = "nome" | "nome_cpf" | "completo";
export interface Fonte { nome: string; texto?: string }
export interface EntradaConferencia { fontes: Fonte[]; clienteNome: string; clienteCpf?: string | null; clienteNascimento?: string | null; rigor: Rigor }
export interface ResultadoConferencia {
  status: "confirmado" | "nao_confirmado" | "sem_arquivo";
  rigor: Rigor;
  nomeNoArquivo: string | null;
  cpfNoArquivo: string | null;
  nascimentoNoArquivo: string | null;
  nascimentoParcial: string | null;
  motivos: string[];
}

const LIGACOES = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);
export const semAcento = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
const tokens = (t: string): string[] => semAcento(t).split(/[^A-Z0-9]+/).filter(Boolean);
const tokensNome = (t: string): string[] => tokens(t).filter((x) => !LIGACOES.has(x));

export function cpfValido(c: string): boolean {
  if (!/^\d{11}$/.test(c) || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(c[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
/** CPFs no texto: com máscara (qualquer) ou 11 dígitos soltos que passem no dígito verificador. */
export function cpfsEm(texto: string): string[] {
  const out = new Set<string>();
  for (const m of texto.matchAll(/(?<!\d)(\d{3}\.\d{3}\.\d{3}-?\d{2})(?!\d)/g)) out.add(m[1].replace(/\D/g, ""));
  for (const m of texto.matchAll(/(?<!\d)(\d{11})(?!\d)/g)) if (cpfValido(m[1])) out.add(m[1]);
  return [...out];
}

const MESES: Record<string, number> = { JANEIRO: 1, FEVEREIRO: 2, MARCO: 3, ABRIL: 4, MAIO: 5, JUNHO: 6, JULHO: 7, AGOSTO: 8, SETEMBRO: 9, OUTUBRO: 10, NOVEMBRO: 11, DEZEMBRO: 12 };
const valida = (a: number, m: number, d: number): boolean => a >= 1900 && a <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
const iso = (a: number, m: number, d: number): string => `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** Ano de 2 dígitos em data de NASCIMENTO: até o ano corrente = 20yy; acima = 19yy. */
const ano2 = (yy: number): number => (yy <= new Date().getFullYear() % 100 ? 2000 + yy : 1900 + yy);

/** Todas as datas completas do texto (aaaa-mm-dd), em vários formatos. */
export function datasEm(texto: string): string[] {
  const out = new Set<string>();
  const add = (a: number, m: number, d: number) => { if (valida(a, m, d)) out.add(iso(a, m, d)); };
  for (const m of texto.matchAll(/(?<!\d)(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{4})(?!\d)/g)) add(+m[3], +m[2], +m[1]);
  for (const m of texto.matchAll(/(?<!\d)(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{2})(?!\d)/g)) add(ano2(+m[3]), +m[2], +m[1]);
  for (const m of texto.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) add(+m[1], +m[2], +m[3]);
  for (const m of texto.matchAll(/(?<!\d)(\d{2})(\d{2})(\d{4})(?!\d)/g)) add(+m[3], +m[2], +m[1]);
  const sa = semAcento(texto);
  for (const m of sa.matchAll(/(?<!\d)(\d{1,2})\s+DE\s+([A-Z]+)\s+DE\s+(\d{4})(?!\d)/g)) { const mes = MESES[m[2]]; if (mes) add(+m[3], mes, +m[1]); }
  return [...out];
}
export function normalizarNascimento(v?: string | null): string | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v.trim());
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return datasEm(v)[0] ?? null;
}
export const formatarCpf = (c?: string | null): string | null => { const d = (c ?? "").replace(/\D/g, ""); return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : null; };
export const formatarDataBr = (i: string | null): string | null => (i ? `${i.slice(8, 10)}/${i.slice(5, 7)}/${i.slice(0, 4)}` : null);

export function conferirIdentidade(e: EntradaConferencia): ResultadoConferencia {
  const base = { rigor: e.rigor, nomeNoArquivo: null, cpfNoArquivo: null, nascimentoNoArquivo: null, nascimentoParcial: null } as const;
  const fontes = e.fontes.filter((f) => f.nome.trim() || (f.texto ?? "").trim());
  if (fontes.length === 0) return { ...base, status: "sem_arquivo", motivos: ["Nenhum arquivo para conferir."] };
  const motivos: string[] = [];

  // NOME: todos os termos do cadastro presentes no nome de um arquivo OU no texto de um PDF.
  const alvo = tokensNome(e.clienteNome);
  const cobre = (t: string) => { const s = new Set(tokens(t)); return alvo.filter((x) => s.has(x)).length; };
  let melhor: { rotulo: string; n: number } | null = null;
  for (const f of fontes) for (const [rotulo, t] of [[f.nome, f.nome], [`texto de ${f.nome}`, f.texto ?? ""]] as const) {
    const n = t ? cobre(t) : 0; if (!melhor || n > melhor.n) melhor = { rotulo, n };
  }
  const nomeOk = alvo.length >= 2 && !!melhor && melhor.n === alvo.length;
  if (!nomeOk) motivos.push("O nome do cliente não aparece por inteiro em nenhum arquivo nem no texto dos PDFs.");

  const tudo = fontes.map((f) => `${f.nome}\n${f.texto ?? ""}`).join("\n");
  // CPF
  const cpfCad = (e.clienteCpf ?? "").replace(/\D/g, "");
  const cpfsArq = cpfsEm(tudo);
  const cpfIgual = cpfCad.length === 11 && cpfsArq.includes(cpfCad);
  const cpfDiverge = cpfsArq.length > 0 && !cpfIgual;
  if (cpfDiverge) motivos.push(cpfCad.length === 11 ? "O CPF encontrado no arquivo é diferente do CPF do cadastro." : "O arquivo traz CPF, mas o cadastro não tem CPF para comparar.");
  if (!cpfIgual && !cpfDiverge) motivos.push("CPF não encontrado nos arquivos.");
  // NASCIMENTO
  const nascCad = normalizarNascimento(e.clienteNascimento);
  const datas = datasEm(tudo);
  const nascIgual = !!nascCad && datas.includes(nascCad);
  let parcial: string | null = null;
  if (!nascIgual && nascCad) {
    const a4 = nascCad.slice(0, 4), a2 = a4.slice(2);
    if (new RegExp(`(?<!\\d)${a4}(?!\\d)`).test(tudo)) parcial = `ano ${a4} (parcial)`;
    else if (new RegExp(`/${a2}(?!\\d)`).test(tudo)) parcial = `ano ${a2} (parcial)`;
    motivos.push(parcial ? "Só o ano de nascimento foi encontrado, não a data completa." : "Data de nascimento não encontrada nos arquivos.");
  }

  const ok = e.rigor === "completo" ? nomeOk && cpfIgual && nascIgual : e.rigor === "nome_cpf" ? nomeOk && cpfIgual : nomeOk && !cpfDiverge;
  if (e.rigor === "completo" && !ok) motivos.unshift("Rigor COMPLETO exige nome, CPF e data de nascimento iguais ao cadastro.");
  if (e.rigor === "nome_cpf" && !ok) motivos.unshift("Rigor NOME E CPF exige nome e CPF iguais ao cadastro.");
  return {
    status: ok ? "confirmado" : "nao_confirmado", rigor: e.rigor,
    nomeNoArquivo: melhor && melhor.n > 0 ? melhor.rotulo : null,
    cpfNoArquivo: cpfsArq.length ? formatarCpf(cpfIgual ? cpfCad : cpfsArq[0]) : null,
    nascimentoNoArquivo: nascIgual ? formatarDataBr(nascCad) : null,
    nascimentoParcial: parcial,
    motivos,
  };
}
