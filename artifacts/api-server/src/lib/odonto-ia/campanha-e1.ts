// PX-E1-24G: campanha pontual de inferências (teto CUMULATIVO de US$ 3 em todo o sistema, incluindo o teste cego).
// Nasce DESLIGADA. Só liga com preço E cota verificados em fonte oficial (texto e data). Nunca compra crédito, nunca repõe saldo, nunca toca nos limites das clínicas.
import { sql } from "drizzle-orm";
import { ErroOdonto, type Executor } from "../odonto/odonto-servico";

/** Teto PADRÃO de qualquer campanha (24G). NÃO libera outros ensaios: a única exceção é a lista fechada abaixo, repetida como CHECK no banco. */
export const TETO_TOTAL_USD = 3;
/** L10: elevação RESTRITA ao servidor. Só esta chave, nesta empresa, pode passar de US$ 3 (até o teto abaixo). Não vem de corpo de requisição nem de rota. */
export const AUTORIZACOES_ELEVADAS: Readonly<Record<string, { empresaId: number; tetoMaximoUsd: number }>> = { "px-e1-24g-ensaio": { empresaId: 5, tetoMaximoUsd: 10 } };
export interface CampanhaResumo { tetoMaximoUsd: number; id: number; chave: string; empresaId: number; ativo: boolean; tetoUsd: number; pagoUsd: number; reservadoUsd: number; saldoLivreUsd: number; bloqueio: string | null; precoVerificadoEm: string | null; cotaVerificadaEm: string | null; encerradaEm: string | null }
const resumo = (x: any): CampanhaResumo => ({ tetoMaximoUsd: Number(x.teto_max), id: Number(x.id), chave: String(x.chave), empresaId: Number(x.empresa_id), ativo: Boolean(x.ativo), tetoUsd: Number(x.teto), pagoUsd: Number(x.pago), reservadoUsd: Number(x.res), saldoLivreUsd: Math.max(0, Number(x.teto) - Number(x.pago) - Number(x.res)), bloqueio: x.bloqueio ?? null, precoVerificadoEm: x.preco_verificado_em ? String(x.preco_verificado_em) : null, cotaVerificadaEm: x.cota_verificada_em ? String(x.cota_verificada_em) : null, encerradaEm: x.encerrada_em ? String(x.encerrada_em) : null });
const COLS = sql`id, chave, empresa_id, ativo, teto_total_usd::float8 AS teto, teto_maximo_usd::float8 AS teto_max, pago_usd::float8 AS pago, reservado_usd::float8 AS res, bloqueio, preco_verificado_em, cota_verificada_em, encerrada_em`;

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

export interface AjusteTeto { chave: string; empresaId: number; novoTetoUsd: number; autorizadoPor: string }
export interface ResultadoAjusteTeto { mudou: boolean; antes: CampanhaResumo; depois: CampanhaResumo; autorizacaoId: number | null }
/**
 * L10: eleva (ou reduz) o teto cumulativo de UMA campanha da lista fechada, numa ÚNICA instrução SQL (atômica).
 * Nunca ativa a campanha, nunca altera pago/reservado/cota/preço/bloqueio. O gasto passado e as reservas (inclusive incertas) continuam contando: só o teto muda.
 * Recusa: chave fora da lista, empresa diferente, campanha ativa, teto acima do permitido, teto abaixo de pago + reservado, reserva registrada nas chamadas maior que a reservada no livro-caixa.
 */
export async function ajustarTetoAutorizado(exec: Executor, a: AjusteTeto): Promise<ResultadoAjusteTeto> {
  const perm = AUTORIZACOES_ELEVADAS[a.chave];
  if (!perm) throw new ErroOdonto(403, `A campanha ${a.chave} não está na lista de autorizações elevadas: o teto continua em ${TETO_TOTAL_USD} USD.`);
  if (a.empresaId !== perm.empresaId) throw new ErroOdonto(403, "Empresa diferente da autorizada para este ensaio.");
  if (!Number.isFinite(a.novoTetoUsd) || !(a.novoTetoUsd > 0) || a.novoTetoUsd > perm.tetoMaximoUsd) throw new ErroOdonto(400, `Teto deve estar entre 0 e ${perm.tetoMaximoUsd} USD.`);
  if (Math.abs(a.novoTetoUsd * 100 - Math.round(a.novoTetoUsd * 100)) > 1e-6) throw new ErroOdonto(400, "Teto em centavos inteiros.");
  if (!a.autorizadoPor.trim()) throw new ErroOdonto(400, "Informe quem autorizou.");
  const antes = await lerCampanha(exec, a.chave);
  if (!antes || antes.empresaId !== perm.empresaId) throw new ErroOdonto(404, "Campanha não encontrada para esta empresa.");
  const r = await exec(sql`WITH alvo AS (
      SELECT * FROM odonto_ia_campanhas WHERE chave = ${a.chave} AND empresa_id = ${perm.empresaId} AND NOT ativo FOR UPDATE),
    vivo AS (
      SELECT COALESCE(sum(x.custo_reservado_usd), 0) AS v FROM odonto_ia_chamadas x JOIN alvo ON x.campanha_id = alvo.id WHERE x.estado IN ('reservada', 'enviada', 'incerta')),
    upd AS (
      UPDATE odonto_ia_campanhas c SET teto_maximo_usd = ${a.novoTetoUsd}, teto_total_usd = ${a.novoTetoUsd}, autorizado_por = ${a.autorizadoPor.slice(0, 300)}, autorizado_em = now()
      FROM alvo, vivo
      WHERE c.id = alvo.id AND alvo.teto_total_usd <> ${a.novoTetoUsd} AND alvo.pago_usd + alvo.reservado_usd <= ${a.novoTetoUsd} AND alvo.reservado_usd >= vivo.v
      RETURNING c.id),
    hist AS (
      INSERT INTO odonto_ia_campanha_autorizacoes (campanha_id, chave, empresa_id, teto_anterior_usd, teto_novo_usd, pago_usd, reservado_usd, autorizado_por_anterior, autorizado_por, ativo_no_momento)
      SELECT alvo.id, alvo.chave, alvo.empresa_id, alvo.teto_total_usd, ${a.novoTetoUsd}, alvo.pago_usd, alvo.reservado_usd, alvo.autorizado_por, ${a.autorizadoPor.slice(0, 300)}, alvo.ativo FROM alvo JOIN upd ON upd.id = alvo.id
      RETURNING id)
    SELECT (SELECT count(*) FROM upd)::int AS mudou, (SELECT id FROM hist) AS aut`);
  const depois = (await lerCampanha(exec, a.chave))!;
  if (Number(r.rows[0]!.mudou) === 1) return { mudou: true, antes, depois, autorizacaoId: Number(r.rows[0]!.aut) };
  if (Math.abs(depois.tetoUsd - a.novoTetoUsd) < 1e-9 && !depois.ativo) return { mudou: false, antes, depois, autorizacaoId: null }; // já estava no teto pedido (repetição ou corrida): nada duplicado
  if (depois.ativo) throw new ErroOdonto(409, "Campanha ATIVA: ajuste recusado. Desligue antes (nada foi alterado).");
  if (antes.pagoUsd + antes.reservadoUsd > a.novoTetoUsd + 1e-9) throw new ErroOdonto(409, `Teto ${a.novoTetoUsd} abaixo do gasto já feito e reservado (${(antes.pagoUsd + antes.reservadoUsd).toFixed(4)} USD): recusado.`);
  throw new ErroOdonto(409, "Livro-caixa inconsistente com as chamadas (reserva menor que a das chamadas vivas) ou campanha alterada durante o ajuste: nada foi alterado.");
}

/** L10: a campanha da lista fechada pode ser autorizada a tentar com a cota de créditos Replit DESCONHECIDA (o titular decidiu não consultar a tela Usage antes; a plataforma decide a disponibilidade).
 *  Não preenche cota_verificada_em, não mexe em teto, preço, pago ou reservado. Limita o número de chamadas. Campanha ativa não é alterada. Só servidor (script), nunca rota. */
export async function autorizarCotaDesconhecida(exec: Executor, a: { chave: string; empresaId: number; autorizadoPor: string; maxChamadas: number }): Promise<CampanhaResumo> {
  const perm = AUTORIZACOES_ELEVADAS[a.chave];
  if (!perm || perm.empresaId !== a.empresaId) throw new ErroOdonto(403, "Esta campanha não está na lista fechada de autorizações do ensaio.");
  if (!Number.isInteger(a.maxChamadas) || a.maxChamadas < 1 || a.maxChamadas > 6) throw new ErroOdonto(400, "Número de chamadas autorizado deve ser de 1 a 6.");
  if (!a.autorizadoPor.trim()) throw new ErroOdonto(400, "Informe quem autorizou.");
  const r = await exec(sql`UPDATE odonto_ia_campanhas SET cota_desconhecida_autorizada_em = COALESCE(cota_desconhecida_autorizada_em, now()), cota_desconhecida_autorizada_por = ${a.autorizadoPor.slice(0, 400)}, cota_desconhecida_max_chamadas = ${a.maxChamadas}
    WHERE chave = ${a.chave} AND empresa_id = ${a.empresaId} AND NOT ativo RETURNING ${COLS}`);
  if (!r.rows[0]) throw new ErroOdonto(409, "Campanha não encontrada ou ATIVA: nada foi alterado.");
  return resumo(r.rows[0]);
}
/** Liga a campanha da lista fechada. Exige: preço verificado em fonte oficial; cota verificada OU autorização explícita de cota desconhecida; soma pago + reservado dentro do teto; nenhuma chamada incerta viva. */
export async function ativarCampanhaAutorizada(exec: Executor, chave: string, empresaId: number): Promise<CampanhaResumo> {
  const perm = AUTORIZACOES_ELEVADAS[chave];
  if (!perm || perm.empresaId !== empresaId) throw new ErroOdonto(403, "Esta campanha não está na lista fechada de autorizações do ensaio.");
  const r = await exec(sql`UPDATE odonto_ia_campanhas c SET ativo = true, bloqueio = NULL, encerrada_em = NULL, motivo_encerramento = NULL
    WHERE c.chave = ${chave} AND c.empresa_id = ${empresaId} AND NOT c.ativo AND c.preco_verificado_em IS NOT NULL AND c.preco_fonte IS NOT NULL
      AND (c.cota_verificada_em IS NOT NULL OR c.cota_desconhecida_autorizada_em IS NOT NULL) AND c.pago_usd + c.reservado_usd <= c.teto_total_usd
      AND NOT EXISTS (SELECT 1 FROM odonto_ia_chamadas x WHERE x.campanha_id = c.id AND x.estado IN ('reservada', 'enviada', 'incerta'))
      AND NOT EXISTS (SELECT 1 FROM odonto_ia_campanhas o WHERE o.ativo AND o.id <> c.id)
    RETURNING ${COLS}`);
  if (!r.rows[0]) throw new ErroOdonto(409, "Campanha não pôde ser ligada: falta preço verificado, falta autorização de cota, há chamada incerta ou outra campanha ativa.");
  return resumo(r.rows[0]);
}
