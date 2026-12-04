/**
 * Núcleo determinístico da Central de Atendimento (sem IA, sem rede, sem banco).
 * Responsabilidades: variáveis institucionais, divisão de mensagens com várias perguntas e
 * correspondência exata / alias / aproximada (erro de digitação) / palavras, com desempate por
 * prioridade e contexto curto. Toda resposta continua sendo texto aprovado da própria clínica.
 */
import { candidatas, escolhaDeterministica, normalizar, type OrientacaoAprovada } from "./atendimento-telegram";

/** Variáveis oficiais. Valor vem do cadastro da clínica; nunca de texto fixo no código. */
export const VARIAVEIS_OFICIAIS = [
  "clinica", "medico_titular", "assinatura", "equipe", "telefone", "endereco", "link_mapa", "assistente",
] as const;
export type VariavelOficial = typeof VARIAVEIS_OFICIAIS[number];

const RE_VARIAVEL = /\{\{\s*([a-z_]+)\s*\}\}/g;

/** Variáveis usadas no texto (oficiais ou não). */
export function variaveisNoTexto(texto: string): string[] {
  return [...new Set([...texto.matchAll(RE_VARIAVEL)].map((m) => m[1]))];
}

export function variaveisDesconhecidas(texto: string): string[] {
  return variaveisNoTexto(texto).filter((v) => !(VARIAVEIS_OFICIAIS as readonly string[]).includes(v));
}

/** Substitui {{variavel}}. Variável sem valor no cadastro vai em `faltando` (o envio é bloqueado e a equipe assume). */
export function renderizarVariaveis(texto: string, valores: Partial<Record<string, string | null | undefined>>):
  { texto: string; faltando: string[] } {
  const faltando: string[] = [];
  const saida = texto.replace(RE_VARIAVEL, (_m, nome: string) => {
    const v = valores[nome]?.toString().trim();
    if (!v) { if (!faltando.includes(nome)) faltando.push(nome); return ""; }
    return v;
  });
  return { texto: saida, faltando };
}

/** Divide uma mensagem em perguntas separadas. Conservador: só separa por "?", quebra de linha, ";" ou nova interrogativa. */
export function dividirPerguntas(texto: string): string[] {
  const base = texto.replace(/\r/g, "")
    .replace(/\s+(?=(?:e\s+)?(?:qual|quais|quanto|quanto custa|como|onde|quando|voces|voce|tem|aceita|aceitam|posso|pode)\b[^?\n]{6,}\?)/gi, "\n");
  const partes = base.split(/(?<=\?)|[\n;]+/).map((p) => p.trim().replace(/^e\s+/i, "")).filter((p) => normalizar(p).length >= 4);
  return partes.length ? partes : [texto.trim()];
}

function levenshtein(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let melhor = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      melhor = Math.min(melhor, cur[j]);
    }
    if (melhor > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export interface OrientacaoCadastrada extends OrientacaoAprovada {
  /** Apelidos / variações de linguagem (um por item). */
  aliases?: string[];
  /** Perguntas de exemplo (um por item). */
  exemplos?: string[];
  assunto?: string | null;
  tipoIntencao?: string | null;
  /** Menor número = maior prioridade. Padrão 100. */
  prioridade?: number;
}

export type RegraCasamento = "exata" | "alias" | "aproximada" | "palavras" | "prioridade" | "contexto";

export type ResultadoCasamento =
  | { tipo: "achou"; orientacao: OrientacaoCadastrada; regra: RegraCasamento; aliasUsado: string | null; pontos: number }
  | { tipo: "ambigua"; candidatas: OrientacaoCadastrada[] }
  | { tipo: "nenhuma" };

const prio = (o: OrientacaoCadastrada) => o.prioridade ?? 100;

function variantes(o: OrientacaoCadastrada): { texto: string; origem: "alias" | "exata" }[] {
  const ex = (o.exemplos ?? o.perguntasExemplo.split(/[,|\n]/)).map((t) => ({ texto: normalizar(t), origem: "exata" as const }));
  const al = (o.aliases ?? []).map((t) => ({ texto: normalizar(t), origem: "alias" as const }));
  return [...ex, ...al, { texto: normalizar(o.tema), origem: "exata" as const }].filter((v) => v.texto.length >= 4);
}

function desempatarPorPrioridade(lista: OrientacaoCadastrada[]): OrientacaoCadastrada | null {
  const menor = Math.min(...lista.map(prio));
  const topo = lista.filter((o) => prio(o) === menor);
  return topo.length === 1 ? topo[0] : null;
}

export interface OpcoesCasamento {
  /** Assunto da última pergunta respondida na mesma conversa (janela curta). */
  assuntoContexto?: string | null;
}

export function casarOrientacao(texto: string, orientacoes: OrientacaoCadastrada[], op: OpcoesCasamento = {}): ResultadoCasamento {
  const n = normalizar(texto);
  if (!n || orientacoes.length === 0) return { tipo: "nenhuma" };

  // 1) Exata (pergunta de exemplo ou alias, já sem acento/caixa/pontuação).
  const exatas = orientacoes.flatMap((o) => variantes(o).filter((v) => v.texto === n && n.length >= 6).map((v) => ({ o, v })));
  if (exatas.length) {
    const unicas = [...new Map(exatas.map((x) => [x.o.id, x])).values()];
    const alvo = unicas.length === 1 ? unicas[0] : (() => { const w = desempatarPorPrioridade(unicas.map((x) => x.o)); return w ? unicas.find((x) => x.o.id === w.id)! : null; })();
    if (!alvo) return { tipo: "ambigua", candidatas: unicas.map((x) => x.o) };
    return { tipo: "achou", orientacao: alvo.o, regra: alvo.v.origem === "alias" ? "alias" : "exata", aliasUsado: alvo.v.origem === "alias" ? alvo.v.texto : null, pontos: 100 };
  }

  // 2) Aproximada: erro comum de digitação (1 troca em frase curta, até 2 em frase longa).
  if (n.length >= 8) {
    const max = n.length >= 16 ? 2 : 1;
    const achadas = orientacoes.flatMap((o) => variantes(o)
      .map((v) => ({ o, v, d: v.texto.length >= 8 ? levenshtein(n, v.texto, max) : max + 1 }))
      .filter((x) => x.d <= max));
    if (achadas.length) {
      const melhor = Math.min(...achadas.map((x) => x.d));
      const topo = [...new Map(achadas.filter((x) => x.d === melhor).map((x) => [x.o.id, x])).values()];
      const alvo = topo.length === 1 ? topo[0] : (() => { const w = desempatarPorPrioridade(topo.map((x) => x.o)); return w ? topo.find((x) => x.o.id === w.id)! : null; })();
      if (alvo) return { tipo: "achou", orientacao: alvo.o, regra: "aproximada", aliasUsado: alvo.v.texto, pontos: 90 - melhor };
      return { tipo: "ambigua", candidatas: topo.map((x) => x.o) };
    }
  }

  // 3) Palavras em comum (radicais), com desempate por prioridade e depois por contexto.
  const cand = candidatas(texto, orientacoes);
  const forte = cand.filter((c) => c.pontos >= 2);
  const unica = escolhaDeterministica(cand);
  if (unica) {
    const o = orientacoes.find((x) => x.id === unica.id)!;
    return { tipo: "achou", orientacao: o, regra: "palavras", aliasUsado: null, pontos: cand[0].pontos };
  }
  if (forte.length > 1 && forte[0].pontos === forte[1].pontos) {
    const empatadas = forte.filter((c) => c.pontos === forte[0].pontos).map((c) => orientacoes.find((x) => x.id === c.orientacao.id)!);
    const porPrio = desempatarPorPrioridade(empatadas);
    if (porPrio) return { tipo: "achou", orientacao: porPrio, regra: "prioridade", aliasUsado: null, pontos: forte[0].pontos };
    if (op.assuntoContexto) {
      const mesmoAssunto = empatadas.filter((o) => o.assunto === op.assuntoContexto);
      if (mesmoAssunto.length === 1) return { tipo: "achou", orientacao: mesmoAssunto[0], regra: "contexto", aliasUsado: null, pontos: forte[0].pontos };
    }
    return { tipo: "ambigua", candidatas: empatadas };
  }

  // 4) Contexto curto: "e o valor?" logo após falar do mesmo assunto.
  if (op.assuntoContexto && n.split(" ").length <= 4) {
    const pool = orientacoes.filter((o) => o.assunto === op.assuntoContexto);
    const c2 = candidatas(texto, pool).filter((c) => c.pontos >= 1);
    if (c2.length === 1 || (c2.length > 1 && c2[0].pontos > c2[1].pontos)) {
      const o = pool.find((x) => x.id === c2[0].orientacao.id)!;
      return { tipo: "achou", orientacao: o, regra: "contexto", aliasUsado: null, pontos: c2[0].pontos };
    }
  }
  return { tipo: "nenhuma" };
}
