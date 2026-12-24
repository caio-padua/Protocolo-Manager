// PX-E1-24G: campanha pontual de inferências (teto CUMULATIVO de US$ 3 em todo o sistema, incluindo o teste cego).
// Nasce DESLIGADA. Só liga com preço E cota verificados em fonte oficial (texto e data). Nunca compra crédito, nunca repõe saldo, nunca toca nos limites das clínicas.
import { sql } from "drizzle-orm";
import { ErroOdonto, type Executor } from "../odonto/odonto-servico";

export const TETO_TOTAL_USD = 3;
export interface CampanhaResumo { id: number; chave: string; empresaId: number; ativo: boolean; tetoUsd: number; pagoUsd: number; reservadoUsd: number; saldoLivreUsd: number; bloqueio: string | null; precoVerificadoEm: string | null; cotaVerificadaEm: string | null; encerradaEm: string | null }
const resumo = (x: any): CampanhaResumo => ({ id: Number(x.id), chave: String(x.chave), empresaId: Number(x.empresa_id), ativo: Boolean(x.ativo), tetoUsd: Number(x.teto), pagoUsd: Number(x.pago), reservadoUsd: Number(x.res), saldoLivreUsd: Math.max(0, Number(x.teto) - Number(x.pago) - Number(x.res)), bloqueio: x.bloqueio ?? null, precoVerificadoEm: x.preco_verificado_em ? String(x.preco_verificado_em) : null, cotaVerificadaEm: x.cota_verificada_em ? String(x.cota_verificada_em) : null, encerradaEm: x.encerrada_em ? String(x.encerrada_em) : null });
const COLS = sql`id, chave, empresa_id, ativo, teto_total_usd::float8 AS teto, pago_usd::float8 AS pago, reservado_usd::float8 AS res, bloqueio, preco_verificado_em, cota_verificada_em, encerrada_em`;

export interface AbrirCampanha { chave: string; empresaId: number; autorizadoPor: string; tetoUsd: number; precoFonte: string | null; precoVerificadoEm: Date | null; cotaFonte: string | null; cotaVerificadaEm: Date | null }
/** Gasto já feito ou reservado em TODAS as campanhas: o teto de US$ 3 vale para a soma, não para cada campanha. */
export async function gastoCumulativo(exec: Executor): Promise<number> {
  return Number((await exec(sql`SELECT COALESCE(sum(pago_usd + reservado_usd), 0)::float8 AS t FROM odonto_ia_campanhas`)).rows[0]!.t);
}
/** Abre a campanha LIGADA apenas se preço e cota estiverem verificados; caso contrário registra o BLOQUEIO com o motivo e a deixa desligada (ativo=false). Nunca lança por falta de verificação: o bloqueio é o resultado. */
export async function abrirCampanha(exec: Executor, a: AbrirCampanha): Promise<CampanhaResumo> {
  if (!(a.tetoUsd > 0) || a.tetoUsd > TETO_TOTAL_USD) throw new ErroOdonto(400, `Teto da campanha deve estar entre 0 e ${TETO_TOTAL_USD} USD.`);
  if (!a.autorizadoPor.trim()) throw new ErroOdonto(400, "Informe quem autorizou a campanha.");
  const gasto = await gastoCumulativo(exec), restante = TETO_TOTAL_USD - gasto;
  const faltas: string[] = [];
  if (!a.precoFonte || !a.precoVerificadoEm) faltas.push("preço não verificado em fonte oficial");
  if (!a.cotaFonte || !a.cotaVerificadaEm) faltas.push("cota de créditos não verificável");
  if (a.tetoUsd > restante + 1e-9) faltas.push(`teto pedido ${a.tetoUsd.toFixed(2)} passa do saldo cumulativo restante ${restante.toFixed(4)} USD`);
  const bloqueio = faltas.length ? `Campanha NÃO ativada: ${faltas.join("; ")}.` : null;
  await exec(sql`UPDATE odonto_ia_campanhas SET ativo = false, encerrada_em = COALESCE(encerrada_em, now()), motivo_encerramento = COALESCE(motivo_encerramento, 'substituída por nova campanha') WHERE ativo`);
  const r = await exec(sql`INSERT INTO odonto_ia_campanhas (chave, empresa_id, ativo, teto_total_usd, autorizado_por, preco_fonte, preco_verificado_em, cota_fonte, cota_verificada_em, bloqueio)
    VALUES (${a.chave}, ${a.empresaId}, ${bloqueio === null}, ${a.tetoUsd}, ${a.autorizadoPor}, ${a.precoFonte}, ${a.precoVerificadoEm}, ${a.cotaFonte}, ${a.cotaVerificadaEm}, ${bloqueio})
    ON CONFLICT (chave) DO UPDATE SET chave = odonto_ia_campanhas.chave RETURNING ${COLS}`);
  return resumo(r.rows[0]);
}
/** Encerra: desliga, sem repor saldo e sem apagar nada. Reservas incertas permanecem reservadas (podem ter sido cobradas). */
export async function encerrarCampanha(exec: Executor, chave: string, motivo: string): Promise<CampanhaResumo> {
  const r = await exec(sql`UPDATE odonto_ia_campanhas SET ativo = false, encerrada_em = COALESCE(encerrada_em, now()), motivo_encerramento = ${motivo.slice(0, 300)} WHERE chave = ${chave} RETURNING ${COLS}`);
  if (!r.rows[0]) throw new ErroOdonto(404, "Campanha não encontrada.");
  return resumo(r.rows[0]);
}
export async function lerCampanha(exec: Executor, chave: string): Promise<CampanhaResumo | null> {
  const r = await exec(sql`SELECT ${COLS} FROM odonto_ia_campanhas WHERE chave = ${chave}`);
  return r.rows[0] ? resumo(r.rows[0]) : null;
}
