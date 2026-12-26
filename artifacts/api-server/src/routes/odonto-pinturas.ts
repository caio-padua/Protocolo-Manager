// PAX PINTURA DA ARCADA (só PAXODONTO). Leitura + início de nova pintura (com confirmação de custo) + registro da escolha do revisor. Nada aqui aprova clinicamente: é rascunho para o dentista e o protético.
// Visibilidade e clínica seguem o mesmo critério dos estudos reais; iniciar pintura (gasta IA) é só da clínica DONA do cliente.
import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { sessionEmpresaId } from "../lib/exam-tenant";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../lib/odonto/odonto-servico";
import { lerStlBinario } from "../lib/odonto/segmentacao-arcada";
import { construirLente, separarDentes, validarReceita } from "../lib/odonto-ia/lente-real";
import { ID_DENTE, lerArcadaReal } from "../lib/odonto-ia/arcada-real";
import { separarDentesPintados } from "../lib/odonto-ia/pintura-separacao";
import { executarPintura } from "../lib/odonto-ia/pintura-arcada";
import { ID_DENTE_PINTURA, regiaoDoDenteMotor } from "../lib/odonto-ia/separador-motor-dresteves";
import { LEGENDA_COMPARACAO, renderizarComparacao } from "../lib/odonto-ia/pintura-comparacao-imagem";
import { RESERVA_POR_CHAMADA_USD } from "../lib/odonto-ia/pintura-ia";
import { VISTAS_PINTURA } from "../lib/odonto-ia/pintura-render";

const router: IRouter = Router();
const exec = (q: any) => db.execute(q) as any;
const inteiro = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : -1; };
const podeVer = (empresaId: number, col: string) => sql`(
  EXISTS (SELECT 1 FROM clients c WHERE c.id = ${sql.raw(col)} AND c.empresa_id = ${empresaId})
  OR EXISTS (SELECT 1 FROM cofre_liberacao l WHERE l.client_id = ${sql.raw(col)} AND l.empresa_id = ${empresaId} AND l.area = 'odontologia' AND l.natureza = 'exame' AND l.liberado
       AND EXISTS (SELECT 1 FROM paxcare_vinculos pv WHERE pv.client_id = l.client_id AND pv.empresa_id = l.empresa_id AND pv.status = 'ativo')))`;
const ausente = (e: unknown) => /odonto_pinturas_arcada/.test(String((e as Error)?.message ?? e)) && /does not exist|não existe/i.test(String((e as Error)?.message ?? e));
const COLS = sql`p.id, p.client_id, p.exame_stl_id, to_char(p.data_pintura AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS criado_em_brt, p.estado, p.motivo, p.modelo, p.cores, p.vistas, p.marcas, p.comparacao, p.revisao_humana, p.custo_usd::float8 AS custo_usd`;
/** Os caminhos internos de armazenamento nunca saem para a tela. */
function publico(r: any) {
  return { ...r, vistas: (r.vistas ?? []).map((v: any) => ({ vista: v.vista, rotulo: v.rotulo, pixelsCobertos: v.pixelsCobertos, temPintada: !!v.pintadaPath, votos: v.votos ?? null, recibo: v.recibo ? { estado: v.recibo.estado, modelo: v.recibo.modelo, custoUsd: v.recibo.custoUsd, custoEstado: v.recibo.custoEstado, tokensEntrada: v.recibo.tokensEntrada, tokensSaida: v.recibo.tokensSaida, latenciaMs: v.recibo.latenciaMs, motivo: v.recibo.motivo ?? null } : null })), marcas: { ...r.marcas, caminho: undefined, mapaDentesCaminho: undefined, fotosReais: r.marcas?.fotosReais ? { ...r.marcas.fotosReais, fotos: (r.marcas.fotosReais.fotos ?? []).map((f: any) => ({ ...f, caminho: undefined })) } : undefined } };
}

router.get("/odonto/clientes/:clientId/pinturas-arcada", async (req: Request, res: Response) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const cliente = inteiro(req.params.clientId); if (cliente < 0) { res.status(400).json({ error: "Cliente inválido." }); return; }
  try {
    const rows = (await exec(sql`SELECT ${COLS} FROM odonto_pinturas_arcada p WHERE p.client_id = ${cliente} AND ${podeVer(emp, "p.client_id")} ORDER BY p.data_pintura DESC, p.id DESC`)).rows;
    const dono = (await exec(sql`SELECT 1 FROM clients WHERE id = ${cliente} AND empresa_id = ${emp}`)).rows.length > 0;
    res.setHeader("Cache-Control", "no-store");
    res.json({ pinturas: rows.map(publico), podeIniciar: dono, vistasPadrao: VISTAS_PINTURA.map((v) => ({ id: v.id, rotulo: v.rotulo })), reservaPorChamadaUsd: RESERVA_POR_CHAMADA_USD, legenda: LEGENDA_COMPARACAO });
  } catch (e) {
    if (ausente(e)) { res.json({ pinturas: [], podeIniciar: false, vistasPadrao: [], reservaPorChamadaUsd: RESERVA_POR_CHAMADA_USD, legenda: LEGENDA_COMPARACAO, aviso: "A tabela da pintura da arcada ainda não existe neste ambiente." }); return; }
    req.log.error({ err: String(e) }, "pintura: listar"); res.status(500).json({ error: "Não foi possível ler as pinturas." });
  }
});

async function pinturaVisivel(req: Request, res: Response): Promise<{ emp: number; p: any } | null> {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return null; }
  const id = inteiro(req.params.id); if (id < 0) { res.status(400).json({ error: "Pintura inválida." }); return null; }
  const p = (await exec(sql`SELECT p.*, p.empresa_id AS dono_empresa FROM odonto_pinturas_arcada p WHERE p.id = ${id} AND ${podeVer(emp, "p.client_id")}`)).rows[0];
  if (!p) { res.status(404).json({ error: "Pintura não encontrada." }); return null; }
  return { emp, p };
}
const png = (res: Response, b: Buffer) => { res.setHeader("Cache-Control", "private, no-store"); res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Content-Type", "image/png"); res.setHeader("Content-Disposition", "inline"); res.send(b); };

/** tipo: foto (render do STL) | mapa (mapa por dente) | pintada (IA) | comparacao (pintura x corte manual, desenhada na hora) */
router.get("/odonto/pinturas-arcada/:id/imagem/:vista/:tipo", async (req: Request, res: Response) => {
  try {
    const ctx = await pinturaVisivel(req, res); if (!ctx) return;
    const vista = (ctx.p.vistas ?? []).find((v: any) => v.vista === req.params.vista); if (!vista) { res.status(404).json({ error: "Vista não encontrada." }); return; }
    const arm = armazenamentoPadrao(), tipo = String(req.params.tipo);
    if (tipo === "foto" || tipo === "mapa" || tipo === "pintada") {
      const caminho = tipo === "foto" ? vista.fotoPath : tipo === "mapa" ? vista.mapaPath : vista.pintadaPath;
      if (!caminho) { res.status(404).json({ error: "Esta imagem não existe (a IA não pintou esta vista)." }); return; }
      png(res, await arm.ler(caminho)); return;
    }
    if (tipo === "comparacao") {
      if (ctx.p.estado !== "concluida" || !ctx.p.marcas?.caminho) { res.status(409).json({ error: "A comparação só existe depois que a pintura termina." }); return; }
      const mal = lerStlBinario((await lerArquivoExame(exec, arm, ctx.p.dono_empresa, ctx.p.exame_stl_id)).bytes);
      png(res, renderizarComparacao(mal, new Uint8Array(await arm.ler(ctx.p.marcas.caminho)), String(req.params.vista))); return;
    }
    res.status(400).json({ error: "Tipo de imagem inválido." });
  } catch (e) { req.log.error({ err: String(e) }, "pintura: imagem"); res.status(500).json({ error: "Não foi possível abrir a imagem." }); }
});

/** Lente do dente (rascunho para estudo; não é fabricação). Dente = "11" ou "21" (corte manual) ou "A<n>" (separação automática do STL real).
 *  fonte: manual | pintada (só 11 e 21) | automatica (só A<n>); formato: stl | glb. A lente SÓ nasce de receita gravada: dente sem receita = 409 com o motivo. */
router.get("/odonto/pinturas-arcada/:id/lente/:fonte/:fdi/:formato", async (req: Request, res: Response) => {
  try {
    const ctx = await pinturaVisivel(req, res); if (!ctx) return;
    const dente = String(req.params.fdi), fonte = String(req.params.fonte), formato = String(req.params.formato), antigo = dente.startsWith("A"), motorId = dente.startsWith("M"), auto = antigo || motorId;
    if (!ID_DENTE_PINTURA.test(dente) || !["manual", "pintada", "automatica"].includes(fonte) || (auto !== (fonte === "automatica")) || (formato !== "stl" && formato !== "glb")) { res.status(400).json({ error: "Pedido de lente inválido." }); return; }
    if (ctx.p.estado !== "concluida" || !ctx.p.marcas?.caminho) { res.status(409).json({ error: "A lente só existe depois que a pintura termina." }); return; }
    const ref = (await exec(sql`SELECT medidas FROM odonto_estudos_reais WHERE id = ${Number(ctx.p.comparacao?.estudoReferenciaId)} AND client_id = ${ctx.p.client_id}`)).rows[0] as { medidas?: { receitas?: Record<string, unknown> } } | undefined;
    const rec = validarReceita(ref?.medidas?.receitas?.[dente]); if (!rec.ok) { res.status(409).json({ error: `Receita do dente ${dente} indisponível: ${rec.motivo}` }); return; }
    const arm = armazenamentoPadrao(), mal = lerStlBinario((await lerArquivoExame(exec, arm, ctx.p.dono_empresa, ctx.p.exame_stl_id)).bytes);
    let reg;
    if (motorId) {
      // dente do MOTOR do DRESTEVES: lido do mapa gravado nesta pintura (a versão exata da separação), nunca recalculado.
      const idPorIndice: string[] | undefined = ctx.p.comparacao?.separacao?.idPorIndice, caminhoMapa: string | undefined = ctx.p.marcas?.mapaDentesCaminho;
      if (!idPorIndice || !caminhoMapa) { res.status(409).json({ error: "Esta pintura não tem o mapa de dentes do motor (foi feita com o separador antigo)." }); return; }
      reg = regiaoDoDenteMotor(mal, new Uint8Array(await arm.ler(caminhoMapa)), idPorIndice, dente) ?? undefined; if (!reg) { res.status(404).json({ error: `O dente ${dente} não está separado nesta pintura.` }); return; }
    }
    else if (antigo) { reg = lerArcadaReal(mal).dentes.find((d) => d.id === dente)?.regiao; if (!reg) { res.status(404).json({ error: `O dente ${dente} não está separado neste STL.` }); return; } }
    else { const f = Number(dente) as 11 | 21; reg = fonte === "manual" ? separarDentes(mal)[f] : separarDentesPintados(mal, new Uint8Array(await arm.ler(ctx.p.marcas.caminho))).regioes[f]; }
    const l = construirLente(reg, rec.receita, `lente ${fonte} ${dente}`), bytes = formato === "stl" ? l.stl : l.glb;
    res.setHeader("Cache-Control", "no-store"); res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="lente-${dente}-${fonte}-pintura-${ctx.p.id}.${formato}"`); res.send(bytes);
  } catch (e) { req.log.error({ err: String(e) }, "pintura: lente"); res.status(500).json({ error: "Não foi possível montar a lente." }); }
});

/** Escolha do revisor (dentista ou protético) por dente. Não aprova nada clinicamente: só registra qual contorno o revisor quer usar na próxima etapa. */
router.post("/odonto/pinturas-arcada/:id/revisao", async (req: Request, res: Response) => {
  try {
    const ctx = await pinturaVisivel(req, res); if (!ctx) return;
    const b = (req.body ?? {}) as { fdi?: unknown; escolha?: unknown; nota?: unknown; papel?: unknown };
    const fdi = String(b.fdi ?? ""), escolha = String(b.escolha ?? ""), papel = String(b.papel ?? ""), nota = String(b.nota ?? "").trim().slice(0, 500);
    // dente = 11 ou 21 (corte manual) ou "A<n>" que a pintura gravou como separado neste STL
    const separadoNestaPintura = fdi === "11" || fdi === "21" || (ctx.p.comparacao?.dentesAutomaticos ?? []).some((d: { id?: string }) => d.id === fdi) || (ctx.p.comparacao?.dentesMotor ?? []).some((d: { id?: string }) => d.id === fdi);
    if (!ID_DENTE_PINTURA.test(fdi) || !separadoNestaPintura || !["pintura", "corte_manual", "indefinido"].includes(escolha) || !["dentista", "protetico"].includes(papel)) { res.status(400).json({ error: "Informe um dente separado nesta pintura (11, 21 ou A mais número), escolha e papel válidos." }); return; }
    if (ctx.p.estado !== "concluida") { res.status(409).json({ error: "A revisão só vale para pintura concluída." }); return; }
    const reg = { fdi, escolha, papel, nota, por: req.collaborator?.professionalId ?? null, empresaId: ctx.emp, em: new Date().toISOString(), aprovacaoClinica: false };
    await exec(sql`UPDATE odonto_pinturas_arcada SET revisao_humana = jsonb_set(COALESCE(revisao_humana, '{}'::jsonb), '{historico}', COALESCE(revisao_humana->'historico', '[]'::jsonb) || ${JSON.stringify([reg])}::jsonb) WHERE id = ${ctx.p.id}`);
    res.status(201).json({ ok: true, registro: reg });
  } catch (e) { req.log.error({ err: String(e) }, "pintura: revisão"); res.status(500).json({ error: "Não foi possível registrar a escolha." }); }
});

/** Inicia uma nova pintura (gasta IA de imagem). Só a clínica dona do cliente; exige confirmação do custo máximo; uma por vez; roda em segundo plano e a tela consulta o estado. */
router.post("/odonto/clientes/:clientId/pinturas-arcada", async (req: Request, res: Response) => {
  const emp = sessionEmpresaId(req); if (emp === null) { res.status(401).json({ error: "Sessão obrigatória." }); return; }
  const cliente = inteiro(req.params.clientId); if (cliente < 0) { res.status(400).json({ error: "Cliente inválido." }); return; }
  try {
    if (!(await exec(sql`SELECT 1 FROM clients WHERE id = ${cliente} AND empresa_id = ${emp}`)).rows.length) { res.status(403).json({ error: "Só a clínica dona do cliente pode iniciar uma pintura." }); return; }
    const b = (req.body ?? {}) as { confirmoCustoMaximoUsd?: unknown; vistas?: unknown };
    const vistas = Array.isArray(b.vistas) ? (b.vistas as unknown[]).map(String).filter((v) => VISTAS_PINTURA.some((x) => x.id === v)) : VISTAS_PINTURA.map((v) => v.id);
    if (!vistas.length) { res.status(400).json({ error: "Escolha ao menos uma vista." }); return; }
    const teto = Math.round(vistas.length * RESERVA_POR_CHAMADA_USD * 100) / 100;
    if (Number(b.confirmoCustoMaximoUsd) !== teto) { res.status(409).json({ error: `Confirme o custo máximo de US$ ${teto.toFixed(2)} para ${vistas.length} vista(s).`, custoMaximoUsd: teto }); return; }
    if ((await exec(sql`SELECT 1 FROM odonto_pinturas_arcada WHERE client_id = ${cliente} AND estado = 'em_andamento'`)).rows.length) { res.status(409).json({ error: "Já existe uma pintura em andamento para este cliente." }); return; }
    const stl = (await exec(sql`SELECT id FROM odonto_exames WHERE client_id = ${cliente} AND empresa_id = ${emp} AND categoria = 'scan' AND nome_arquivo ~* 'stl$' ORDER BY id DESC LIMIT 1`)).rows[0] as { id: number } | undefined;
    const est = (await exec(sql`SELECT id FROM odonto_estudos_reais WHERE client_id = ${cliente} AND estado = 'consolidado' ORDER BY data_estudo DESC, numero DESC LIMIT 1`)).rows[0] as { id: number } | undefined;
    if (!stl || !est) { res.status(409).json({ error: "Falta um exame STL ou um estudo consolidado (fonte das receitas) para este cliente." }); return; }
    const pedido = { empresaId: emp, clientId: cliente, exameStlId: Number(stl.id), estudoReferenciaId: Number(est.id), criadoPor: `profissional ${req.collaborator?.professionalId ?? "?"}`, vistas };
    void executarPintura(exec, armazenamentoPadrao(), pedido).catch((e) => req.log.error({ err: String(e) }, "pintura: execução"));
    res.status(202).json({ aceita: true, custoMaximoUsd: teto, aviso: "A pintura roda em segundo plano (alguns minutos). Atualize a lista para ver o andamento." });
  } catch (e) { req.log.error({ err: String(e) }, "pintura: iniciar"); res.status(500).json({ error: "Não foi possível iniciar a pintura." }); }
});

export default router;
