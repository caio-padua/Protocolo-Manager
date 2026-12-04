/**
 * Formatador visual da Helena: última etapa antes de QUALQUER mensagem ao paciente (WhatsApp e Telegram).
 * Regras aprovadas pelo Dr. Caio:
 *  - blocos de no máximo 3 linhas, separados por uma linha em branco;
 *  - sequências viram lista, um item por linha, com marcador (•);
 *  - toda mensagem termina com a assinatura da Helena (frase "assinatura" do banco).
 * É idempotente: formatar duas vezes dá o mesmo resultado. Não altera o sentido, só a forma.
 */
export const MARCA_ASSINATURA = "Encontro-me à sua inteira disposição";
export const MAX_LINHAS_BLOCO = 3;
const LIMITE_CARACTERES_LINHA = 90;

const ehItem = (l: string) => /^\s*[•—-]\s+/.test(l);

/** Quebra um parágrafo corrido em frases agrupadas em blocos de até 2 frases / 3 linhas visuais. */
function dividirParagrafo(p: string): string[] {
  const linhas = p.split("\n").map((l) => l.trim()).filter(Boolean);
  const visuaisDe = (ls: string[]) => ls.reduce((s, f) => s + Math.max(1, Math.ceil(f.length / LIMITE_CARACTERES_LINHA)), 0);
  // Já cabe em até 3 linhas: não mexe.
  if (linhas.length <= MAX_LINHAS_BLOCO && visuaisDe(linhas) <= MAX_LINHAS_BLOCO) return [linhas.join("\n")];
  const blocos: string[] = [];
  for (const linha of linhas.length ? [linhas.join("\n")] : []) {
    const frases = linha.split(/(?<!\b(?:Dr|Dra|Sr|Sra|Prof|Profa|nº)\.)(?<=[.!?:])\s+(?=\S)/).flatMap((f) => f.split("\n"));
    let atual: string[] = [];
    const visuais = (arr: string[]) => arr.reduce((s, f) => s + Math.max(1, Math.ceil(f.length / LIMITE_CARACTERES_LINHA)), 0);
    for (const f of frases) {
      if (atual.length && visuais([...atual, f]) > MAX_LINHAS_BLOCO) { blocos.push(atual.join(" ")); atual = []; }
      atual.push(f);
    }
    if (atual.length) blocos.push(atual.join(" "));
  }
  return blocos;
}

export function formatarCorpoHelena(texto: string): string {
  // Marcadores colados no meio da linha ("...trajetória:• A • B") viram itens em linhas próprias.
  const base = texto.replace(/\r/g, "").replace(/([^\n\s])\s*•\s*/g, "$1\n• ").replace(/\n{3,}/g, "\n\n").trim();
  const saida: string[] = [];
  for (const par of base.split(/\n\s*\n/)) {
    const linhas = par.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!linhas.length) continue;
    // Bloco de endereço (abre com o marcador de localização): uma informação por linha, preservado como veio.
    if (linhas[0].startsWith("📍")) { saida.push(linhas.join("\n")); continue; }
    // Separa o texto que antecede a lista dos itens, preservando a lista unida.
    let corrido: string[] = []; let itens: string[] = [];
    const descarregarCorrido = () => { if (corrido.length) saida.push(...dividirParagrafo(corrido.join("\n"))); corrido = []; };
    const descarregarItens = () => { if (itens.length) saida.push(itens.join("\n")); itens = []; };
    for (const l of linhas) {
      if (ehItem(l)) { descarregarCorrido(); itens.push(l.replace(/^[-]\s+/, "• ")); }
      else { descarregarItens(); corrido.push(l); }
    }
    descarregarCorrido(); descarregarItens();
  }
  return saida.join("\n\n");
}

/** Texto final ao paciente: corpo formatado + assinatura da Helena (sem duplicar). */
export function formatarSaidaHelena(texto: string, assinatura: string): string {
  const t = (texto ?? "").trim();
  if (!t) return t;
  const ass = assinatura.trim();
  const primeira = ass.split("\n")[0];
  const pos = primeira ? t.indexOf(primeira) : -1;
  const corpo = formatarCorpoHelena(pos >= 0 ? t.slice(0, pos) : t);
  return corpo ? `${corpo}\n\n${ass}` : ass;
}

const MARCA_CONTINUIDADE = "Posso ajudar com mais alguma coisa?";
/** Respostas operacionais que apenas informam (endereço e consulta marcada) e por isso fecham com a continuidade. */
const CHAVES_INFORMATIVAS = new Set(["atendimento_endereco", "atendimento_consulta_agenda"]);

/** Resposta informativa = orientação aprovada ou resposta operacional que só informa. Pedidos à equipe, esclarecimentos, agendamento, menu, abertura e documentos ficam de fora. */
export function respostaEhInformativa(plano?: { desfecho?: string; fonteOperacional?: { chave?: string } | null } | null): boolean {
  if (!plano) return false;
  if (plano.desfecho === "orientacao_enviada") return true;
  return plano.desfecho === "operacional_enviada" && CHAVES_INFORMATIVAS.has(plano.fonteOperacional?.chave ?? "");
}

/** Assinatura vigente (tabela de frases). Erro de leitura derruba o envio: nunca sai mensagem sem assinatura. */
/** Resposta montada só de orientação aprovada/ratificada: o conteúdo é preservado palavra por palavra. */
export function respostaEhOrientacaoRatificada(plano?: { desfecho?: string; orientacaoId?: number | null; orientacoesUsadas?: unknown[] } | null): boolean {
  return Boolean(plano && (plano.orientacoesUsadas?.length || (plano.orientacaoId && plano.desfecho === "orientacao_enviada")));
}

export async function formatarSaidaHelenaDoBanco(
  texto: string, plano?: { desfecho?: string; orientacaoId?: number | null; orientacoesUsadas?: unknown[]; fonteOperacional?: { chave?: string } | null } | null,
  opcoes?: { assinaturaClinica?: string | null },
): Promise<string> {
  // Orientação ratificada: nenhum reflow, nenhuma lista, nenhum rodapé global. Só a assinatura DA clínica, se cadastrada.
  if (respostaEhOrientacaoRatificada(plano)) {
    const ass = opcoes?.assinaturaClinica?.trim();
    const base = texto.trim();
    return ass && !base.endsWith(ass) ? `${base}\n\n${ass}` : base;
  }
  const { carregarFrases } = await import("./telegram-frases");
  const F = await carregarFrases();
  let corpo = texto;
  if (respostaEhInformativa(plano) && !texto.includes(MARCA_CONTINUIDADE)) {
    const marca = F("assinatura", { clinica: "" }).split("\n")[0];
    const pos = marca ? texto.indexOf(marca) : -1;
    const base = (pos >= 0 ? texto.slice(0, pos) : texto).trim();
    corpo = `${base}\n\n${F("continuidade_ajuda")}`;
  }
  return formatarSaidaHelena(corpo, F("assinatura", { clinica: "" }));
}
