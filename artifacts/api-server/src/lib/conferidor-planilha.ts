/**
 * Conferidor de coerência da PLANILHA PRODUCAO (Task 504).
 * Roda sozinho (cron horário no api-worker): só alerta o Slack quando há
 * divergência nova; execução limpa não gera mensagem.
 */
import { createHash } from "node:crypto";
import { getGoogleSheetsClient } from "./google-drive";
import { postSlackAlertChecked } from "./slack-reporter";

const PLANILHA_ID = process.env.PADAXOR_PLANILHA_ID ?? "1SW6K2JNUEP4i1I16v_ZYhtwxTpUkT_dx3ERHkj9HQcw";
const ABA = "PLANILHA PRODUCAO";
const ESTADOS = new Set(["A FAZER", "AGUARDANDO", "CONCLUIDO"]);
const COLUNAS = ["Nº", "Data", "Hora", "Descrição", "Responsável", "Estado", "Prioridade", "Depende de", "Para que serve", "Módulo"];

export type Divergencia = { item: string; problema: string };

const norm = (s: unknown) => String(s ?? "").trim();
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

/** Função pura: recebe as linhas da aba (com cabeçalho) e devolve as divergências. */
export function conferirLinhas(linhas: unknown[][]): Divergencia[] {
  const out: Divergencia[] = [];
  const cab = (linhas[0] ?? []).map(norm).map(semAcento);
  const esperado = ["N", "DATA", "HORA", "DESCRICAO", "RESPONSAVEL", "ESTADO", "PRIORIDADE", "DEPENDE", "PARA QUE", "MODULO"];
  const ordemOk = esperado.every((e, i) => (cab[i] ?? "").replace(/[ºO°]$/, "").startsWith(e.slice(0, 4)) || (i === 0 && cab[0]?.startsWith("N")));
  if (!ordemOk) {
    return [{ item: "cabeçalho", problema: `colunas ausentes ou fora de ordem (esperado A–J: ${COLUNAS.join(" | ")})` }];
  }
  const estados = new Map<number, string>();
  const vistos = new Set<number>();
  const corpo = linhas.slice(1).filter((l) => l.some((c) => norm(c)));
  for (const l of corpo) {
    const n = parseInt(norm(l[0]), 10);
    if (!Number.isFinite(n)) {
      out.push({ item: `(sem número) ${norm(l[3]).slice(0, 40)}`, problema: "coluna A sem número válido" });
      continue;
    }
    const id = `#${n}`;
    if (vistos.has(n)) out.push({ item: id, problema: "número duplicado" });
    vistos.add(n);
    const estado = norm(l[5]);
    estados.set(n, estado);
    if (!estado) out.push({ item: id, problema: "estado vazio" });
    else if (!ESTADOS.has(estado)) out.push({ item: id, problema: `estado inválido "${estado}"` });
    if (!norm(l[8])) out.push({ item: id, problema: 'coluna I ("Para que serve") vazia' });
    if (!norm(l[9])) out.push({ item: id, problema: 'coluna J ("Módulo") vazia' });
  }
  for (const l of corpo) {
    const n = parseInt(norm(l[0]), 10);
    if (!Number.isFinite(n)) continue;
    const deps = (norm(l[7]).match(/\d+/g) ?? []).map(Number);
    for (const d of deps) {
      if (d === n) out.push({ item: `#${n}`, problema: "depende de si mesmo" });
      else if (!estados.has(d)) out.push({ item: `#${n}`, problema: `depende do item #${d}, que não existe` });
      else if (norm(l[5]) === "CONCLUIDO" && estados.get(d) !== "CONCLUIDO")
        out.push({ item: `#${n}`, problema: `CONCLUIDO, mas depende do #${d} (${estados.get(d) || "sem estado"})` });
    }
  }
  return out;
}

export function formatarAlerta(div: Divergencia[]): string {
  const linhas = div.slice(0, 30).map((d) => `• *${d.item}* — ${d.problema}`);
  const resto = div.length > 30 ? `\n… e mais ${div.length - 30}` : "";
  return `:warning: *Conferidor da PLANILHA PRODUCAO* — ${div.length} divergência(s)\n${linhas.join("\n")}${resto}`;
}

let ultimaAssinatura = "";

/** Lê a planilha, confere e alerta só se houver divergência diferente da última já avisada. */
export async function executarConferidor(canalSlack: string): Promise<{ divergencias: number; alertou: boolean }> {
  const sheets = await getGoogleSheetsClient();
  const r = await sheets.spreadsheets.values.get({ spreadsheetId: PLANILHA_ID, range: `${ABA}!A1:K500` });
  const div = conferirLinhas((r.data.values ?? []) as unknown[][]);
  if (div.length === 0) {
    ultimaAssinatura = "";
    return { divergencias: 0, alertou: false };
  }
  const assinatura = createHash("sha1").update(JSON.stringify(div)).digest("hex");
  if (assinatura === ultimaAssinatura) return { divergencias: div.length, alertou: false };
  await postSlackAlertChecked(canalSlack, formatarAlerta(div));
  ultimaAssinatura = assinatura;
  return { divergencias: div.length, alertou: true };
}
