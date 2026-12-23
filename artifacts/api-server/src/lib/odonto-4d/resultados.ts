// PAX-MASTER-05, frente D: livro de resultados das peças e refação idempotente.
// O livro só se acrescenta (o banco recusa alterar). "Sem retorno" = desconhecido: nunca vira acerto nem falha.
// Só a falha com causa "erro_desenho" conta contra o desenho da IA; desvio de forno e outras causas ficam em colunas separadas.
// Nada aqui promete taxa-alvo: o resumo devolve contagens e a amostra; sem amostra, a taxa é "não medido" (null).
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { ErroDemo, casoDemo, estornarNoTx, evento, exigir, q, type Papel } from "./servico";

export const RESULTADOS = ["acerto", "falha", "desconhecido"] as const;
export const CAUSAS = ["erro_desenho", "desvio_forno", "outra"] as const;
export type Resultado = (typeof RESULTADOS)[number];
export type Causa = (typeof CAUSAS)[number];
const OBS_MAX = 500;

const texto = (v: unknown, nome: string, max: number): string => {
  if (typeof v !== "string" || !v.trim()) throw new ErroDemo(400, `Informe ${nome}.`);
  if (v.trim().length > max) throw new ErroDemo(400, `${nome[0]!.toUpperCase()}${nome.slice(1)} passa de ${max} caracteres.`);
  return v.trim();
};
const fdiValido = (v: unknown): number => { if (typeof v !== "number" || !Number.isInteger(v) || v < 11 || v > 85) throw new ErroDemo(400, "Dente (FDI) inválido."); return v; };

async function versaoAtual(caso: number, fdi: number): Promise<number> {
  const [p] = await q(db, sql`SELECT p.id, (SELECT max(numero) FROM odonto4d_versoes WHERE peca_id = p.id) AS v FROM odonto4d_pecas p WHERE p.caso_id = ${caso} AND p.fdi = ${fdi}`);
  if (!p || p.v === null) throw new ErroDemo(404, "Peça inexistente neste caso.");
  return Number(p.v);
}

export async function registrarResultado(empresaId: number, papel: Papel, b: { fdi?: unknown; resultado?: unknown; causa?: unknown; observacao?: unknown; chave?: unknown }) {
  exigir(papel, "dentista", "protetico", "gestor");
  const fdi = fdiValido(b.fdi);
  if (typeof b.resultado !== "string" || !(RESULTADOS as readonly string[]).includes(b.resultado)) throw new ErroDemo(400, "Resultado inválido: use acerto, falha ou desconhecido.");
  const resultado = b.resultado as Resultado;
  const causa = b.causa === undefined || b.causa === null || b.causa === "" ? null : String(b.causa);
  if (causa !== null && !(CAUSAS as readonly string[]).includes(causa)) throw new ErroDemo(400, "Causa inválida: use erro_desenho, desvio_forno ou outra.");
  if (resultado === "falha" && causa === null) throw new ErroDemo(400, "Toda falha precisa de causa: erro_desenho, desvio_forno ou outra.");
  if (resultado !== "falha" && causa !== null) throw new ErroDemo(400, "Só a falha tem causa.");
  const observacao = b.observacao === undefined || b.observacao === null || b.observacao === "" ? null : texto(b.observacao, "a observação", OBS_MAX);
  const chave = texto(b.chave, "a chave do registro", 80);
  const caso = await casoDemo(empresaId);
  const versao = await versaoAtual(caso, fdi);
  const novo = await q(db, sql`INSERT INTO odonto4d_resultados (empresa_id, caso_id, fdi, peca_versao, resultado, causa, observacao, papel, chave)
    VALUES (${empresaId}, ${caso}, ${fdi}, ${versao}, ${resultado}, ${causa}, ${observacao}, ${papel}, ${chave}) ON CONFLICT (empresa_id, chave) DO NOTHING RETURNING id`);
  if (novo[0]) { await evento(db, caso, fdi, "resultado_registrado", papel, { resultado, causa, versao }); return { ok: true, repetido: false, id: Number(novo[0].id), versao }; }
  const [ja] = await q(db, sql`SELECT id, fdi, resultado, causa FROM odonto4d_resultados WHERE empresa_id = ${empresaId} AND chave = ${chave}`);
  if (!ja || ja.fdi !== fdi || ja.resultado !== resultado || (ja.causa ?? null) !== causa) throw new ErroDemo(409, "Esta chave já foi usada com outro conteúdo. Use uma chave nova para um registro novo.");
  return { ok: true, repetido: true, id: Number(ja.id), versao };
}

/** Resultado válido de cada versão de peça = o ÚLTIMO registro dela. Conta por versão; um registro repetido (mesma chave) nunca soma duas vezes. */
export async function resumoResultados(empresaId: number, papel: Papel) {
  exigir(papel, "dentista", "protetico", "gestor");
  const caso = await casoDemo(empresaId);
  const validos = await q(db, sql`SELECT DISTINCT ON (fdi, peca_versao) fdi, peca_versao, resultado, causa FROM odonto4d_resultados
    WHERE empresa_id = ${empresaId} AND caso_id = ${caso} ORDER BY fdi, peca_versao, id DESC`);
  const [{ n: pecas }] = (await q(db, sql`SELECT count(*)::int AS n FROM odonto4d_pecas WHERE caso_id = ${caso}`)) as [{ n: number }];
  const conta = (f: (r: any) => boolean) => validos.filter(f).length;
  const acertos = conta((r) => r.resultado === "acerto");
  const falhasErroDesenho = conta((r) => r.resultado === "falha" && r.causa === "erro_desenho");
  const falhasDesvioForno = conta((r) => r.resultado === "falha" && r.causa === "desvio_forno");
  const falhasOutra = conta((r) => r.resultado === "falha" && r.causa === "outra");
  const desconhecidos = conta((r) => r.resultado === "desconhecido");
  const amostraDesenho = acertos + falhasErroDesenho;
  const historico = await q(db, sql`SELECT id, fdi, peca_versao, resultado, causa, observacao, papel, origem, criado_em FROM odonto4d_resultados WHERE empresa_id = ${empresaId} AND caso_id = ${caso} ORDER BY id DESC LIMIT 50`);
  return {
    pecas, versoesComResultado: validos.length, acertos, falhasErroDesenho, falhasDesvioForno, falhasOutra, desconhecidos, amostraDesenho,
    // null = não medido. Sem amostra não existe taxa; e nenhuma meta é prometida por esta tela.
    taxaAcertoDesenho: amostraDesenho > 0 ? acertos / amostraDesenho : null,
    regra: "Taxa = acertos / (acertos + falhas por erro de desenho). Desvio de forno, outras causas e 'sem retorno' ficam fora da conta.",
    historico: historico.map((r) => ({ id: Number(r.id), fdi: Number(r.fdi), versao: Number(r.peca_versao), resultado: r.resultado as Resultado, causa: (r.causa ?? null) as Causa | null,
      observacao: (r.observacao ?? null) as string | null, papel: String(r.papel), origem: String(r.origem), em: new Date(r.criado_em).toISOString() })),
  };
}

/**
 * Refação de uma peça. Idempotente pela chave: repetir devolve "repetido" sem novo registro, sem novo estorno e sem tocar a ordem.
 * Nunca cria ordem nova nem cobrança nova. Só erro de desenho devolve os créditos da operação (uma única vez, pelo estorno); desvio de forno não.
 */
export async function refazer(empresaId: number, papel: Papel, b: { fdi?: unknown; chave?: unknown; causa?: unknown; motivo?: unknown; chaveOperacao?: unknown }) {
  exigir(papel, "dentista", "gestor");
  const fdi = fdiValido(b.fdi);
  const chave = texto(b.chave, "a chave da refação", 80);
  const motivo = texto(b.motivo, "o motivo da refação", OBS_MAX);
  if (typeof b.causa !== "string" || !(CAUSAS as readonly string[]).includes(b.causa)) throw new ErroDemo(400, "Informe a causa da refação: erro_desenho, desvio_forno ou outra.");
  const causa = b.causa as Causa;
  const chaveOperacao = causa === "erro_desenho" ? texto(b.chaveOperacao, "a operação cobrada (chaveOperacao) para devolver os créditos", 120) : null;
  const caso = await casoDemo(empresaId);
  const versao = await versaoAtual(caso, fdi);
  const [ordem] = await q(db, sql`SELECT id FROM odonto4d_ordens WHERE caso_id = ${caso} ORDER BY id DESC LIMIT 1`);
  if (!ordem) throw new ErroDemo(409, "Não há ordem enviada ao laboratório; não existe o que refazer.");
  return db.transaction(async (tx) => {
    const novo = await q(tx, sql`INSERT INTO odonto4d_resultados (empresa_id, caso_id, fdi, peca_versao, resultado, causa, observacao, papel, chave, origem)
      VALUES (${empresaId}, ${caso}, ${fdi}, ${versao}, 'falha', ${causa}, ${motivo}, ${papel}, ${"refacao:" + chave}, 'refacao') ON CONFLICT (empresa_id, chave) DO NOTHING RETURNING id`);
    if (!novo[0]) {
      const [ja] = await q(tx, sql`SELECT id, fdi, causa FROM odonto4d_resultados WHERE empresa_id = ${empresaId} AND chave = ${"refacao:" + chave}`);
      if (!ja || ja.fdi !== fdi || ja.causa !== causa) throw new ErroDemo(409, "Esta chave de refação já foi usada com outro conteúdo.");
      return { ok: true, repetido: true, estorno: null as { devolvido: number } | null, estornoJaFeito: false, ordemStatus: "refacao", versao };
    }
    let estorno: { devolvido: number } | null = null, estornoJaFeito = false;
    if (chaveOperacao !== null) {
      try { const r = await estornarNoTx(tx, caso, chaveOperacao, motivo); estorno = { devolvido: r.devolvido }; }
      catch (e) { if (e instanceof ErroDemo && e.status === 409) estornoJaFeito = true; else throw e; } // 404 e outros desfazem a refação inteira
    }
    await tx.execute(sql`UPDATE odonto4d_ordens SET status = 'refacao', historico = historico || ${JSON.stringify([{ em: new Date().toISOString(), evento: "refacao", fdi, causa }])}::jsonb WHERE id = ${ordem.id}`);
    await evento(tx, caso, fdi, "refacao_aberta", papel, { causa, versao, estorno: estorno?.devolvido ?? 0, estornoJaFeito });
    return { ok: true, repetido: false, estorno, estornoJaFeito, ordemStatus: "refacao", versao };
  });
}
