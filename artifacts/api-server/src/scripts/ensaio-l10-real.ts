/**
 * PX-E1-24H-L10 — ensaio REAL limitado (Manager DEV, empresa 5). Script de servidor; NUNCA importado pelo servidor HTTP.
 *
 * Modos (primeiro argumento):
 *   preparar            cria (uma única vez, de forma repetível) a ordem SINTÉTICA com os dentes 11 e 21 e o cliente sintético já existente. Não chama provedor.
 *   estado              mostra o estado da campanha e das chamadas. Só leitura.
 *   rodar               autoriza a cota desconhecida (restrita), liga a campanha, executa UMA rodada real (dente principal 11), DESLIGA a campanha no fim (finally). Sem retry.
 *   cego <variante>     rodada cega adicional (defeito21 | ruido | oclusao) sobre a mesma ordem: só os pixels mudam. Mesma regra: liga, executa, desliga.
 *
 * Regras: sem compra de crédito, sem chave externa, sem consulta ao Usage, sem retry pago; só origens oficiais gerenciadas pelo Replit (classificarOrigem);
 * reserva atômica do pior custo antes da rede; teto cumulativo de US$ 10 (campanha px-e1-24g-ensaio); timeout incerto = parar e reconciliar à mão.
 */
import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { registrarExame } from "../lib/odonto/odonto-servico";
import { ativarCampanhaAutorizada, autorizarCotaDesconhecida, encerrarCampanha, lerCampanha } from "../lib/odonto-ia/campanha-e1";
import { gerarPacoteSintetico, VARIANTE_BASE, type VarianteVisual } from "../lib/odonto-ia/canal-visual-e1";
import { executarRodada, lerEscopo } from "../lib/odonto-ia/rodada-e1";
import { caixa, stlBinario } from "../tests/helpers/stl-sintetico";

const CHAVE = "px-e1-24g-ensaio", EMPRESA = 5, LAB = 143, CLIENTE = 5298; // CLIENTE = "TESTE SINTETICO FOTOS A" (cliente sintético que já existia na empresa 5)
const ORDEM = "OS-L10-ENSAIO-SINTETICO-1";
const AUTORIZACAO = "Dr. Caio (titular), ordem L10 de 24/12/2026: usar crédito Replit da própria conta, até US$ 10 no TOTAL CUMULATIVO, tentativa limitada, sem consultar o Usage antes, sem retry pago, sem compra";
const exec = (q: any) => db.execute(q) as any;
const modo = process.argv[2] ?? "estado";

async function preparar() {
  const ja = (await exec(sql`SELECT id FROM protetico_casos WHERE clinica_empresa_id = ${EMPRESA} AND ordem_ref = ${ORDEM}`)).rows[0];
  if (ja) { console.log(JSON.stringify({ preparar: "já existia", casoId: ja.id })); return; }
  const arm = armazenamentoPadrao();
  const pecas: Array<{ fdi: number; exameId: number; sha: string }> = [];
  for (const fdi of [11, 21]) {
    const e = await registrarExame(exec, arm, EMPRESA, { clientId: CLIENTE, nomeArquivo: `${ORDEM}-${fdi}.stl`, bytes: stlBinario(caixa([fdi, 0, 0], [8, 6, 0.6]), `PAX sintetico ${ORDEM} ${fdi}`) });
    pecas.push({ fdi, exameId: e.id, sha: e.sha256 });
  }
  const c = (await exec(sql`INSERT INTO protetico_casos (empresa_id, clinica_empresa_id, ordem_ref, cliente_ref, dente, servico, simulado, clinica_origem_nome)
    VALUES (${LAB}, ${EMPRESA}, ${ORDEM}, 'TESTE SINTETICO (ensaio L10, não é paciente)', '11, 21', 'Lente de contato', true, 'Ensaio sintético L10') RETURNING id`)).rows[0];
  for (const p of pecas) {
    await exec(sql`INSERT INTO protetico_caso_pecas (empresa_id, caso_id, clinica_empresa_id, fdi, versao, exame_id, arquivo_sha256, depende_de)
      VALUES (${LAB}, ${Number(c.id)}, ${EMPRESA}, ${p.fdi}, 1, ${p.exameId}, ${p.sha}, ${p.fdi === 11 ? sql`ARRAY[21]::integer[]` : sql`ARRAY[11]::integer[]`})`);
  }
  console.log(JSON.stringify({ preparar: "criada", casoId: c.id, pecas }));
}

async function estado() {
  const camp = await lerCampanha(exec, CHAVE);
  const c = (await exec(sql`SELECT cota_verificada_em, cota_desconhecida_autorizada_em, cota_desconhecida_max_chamadas, chamadas_reservadas FROM odonto_ia_campanhas WHERE chave = ${CHAVE}`)).rows[0];
  const n = (await exec(sql`SELECT (SELECT count(*) FROM odonto_ia_chamadas)::int AS chamadas, (SELECT count(*) FROM odonto_ia_rodadas)::int AS rodadas, (SELECT count(*) FROM odonto_ia_saidas)::int AS saidas`)).rows[0];
  console.log(JSON.stringify({ campanha: camp, cota: c, contagens: n }, null, 2));
}

const VARIANTES: Record<string, VarianteVisual> = { defeito21: { ...VARIANTE_BASE, defeitoFdi: 21 }, ruido: { ...VARIANTE_BASE, ruido: 1 }, oclusao: { ...VARIANTE_BASE, oclusao: true } };

async function rodar(variante: VarianteVisual, testeCego: boolean, maxChamadas: number) {
  const antes = await lerCampanha(exec, CHAVE);
  if (!antes) throw new Error("campanha do ensaio não encontrada");
  const dentes = await lerEscopo(exec, EMPRESA, ORDEM, 11);
  await autorizarCotaDesconhecida(exec, { chave: CHAVE, empresaId: EMPRESA, autorizadoPor: AUTORIZACAO, maxChamadas });
  await ativarCampanhaAutorizada(exec, CHAVE, EMPRESA);
  try {
    const pacote = gerarPacoteSintetico(ORDEM, 11, dentes, variante);
    const r = await executarRodada({ exec }, { empresaId: EMPRESA, profissionalId: null, casoChave: ORDEM, fdi: 11, pacote, testeCego });
    console.log(JSON.stringify({ rodada: { id: r.rodadaId, estado: r.estado, revisao: r.revisao, real: r.real, modo: r.modo, motivo: r.motivo, compartilhaModelo: r.compartilhaModelo }, chamadas: r.chamadas.map((c) => ({ papel: c.papel, estado: c.estado, servico: c.servico, modeloPedido: c.modeloPedido, modeloResolvido: c.modeloResolvido, recibo: c.recibo, reciboHash: c.reciboHash, tokensEntrada: c.tokensEntrada, tokensSaida: c.tokensSaida, latenciaMs: c.latenciaMs, custoUsd: c.custoUsd, reaproveitada: c.reaproveitada, origemTipo: c.origemTipo, destino: c.destino, motivo: c.motivo })) }, null, 2));
  } finally {
    const fim = await encerrarCampanha(exec, CHAVE, "ensaio L10 encerrado: campanha desligada ao final da tentativa autorizada");
    const c = (await exec(sql`SELECT cota_verificada_em, chamadas_reservadas FROM odonto_ia_campanhas WHERE chave = ${CHAVE}`)).rows[0];
    console.log(JSON.stringify({ campanhaDepois: fim, cotaVerificadaEm: c.cota_verificada_em, chamadasReservadas: c.chamadas_reservadas, somaPagoMaisReservado: fim.pagoUsd + fim.reservadoUsd }, null, 2));
  }
}

try {
  if (modo === "preparar") await preparar();
  else if (modo === "estado") await estado();
  else if (modo === "rodar") await rodar(VARIANTE_BASE, false, 3);
  else if (modo === "cego") {
    const v = VARIANTES[process.argv[3] ?? ""];
    if (!v) throw new Error(`variante desconhecida: ${process.argv[3]} (use defeito21, ruido ou oclusao)`);
    await rodar(v, true, Number(process.argv[4] ?? 6));
  } else throw new Error(`modo desconhecido: ${modo}`);
} catch (error) {
  logger.error({ err: error }, "ensaio L10 falhou");
  console.log(JSON.stringify({ erro: String((error as Error)?.message ?? error) }));
  process.exitCode = 1;
} finally {
  await pool.end();
}
