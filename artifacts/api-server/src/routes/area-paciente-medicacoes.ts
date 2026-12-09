import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import { z } from "zod/v4";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger.js";
import { verifyPatientToken, verifyPortalToken } from "../lib/portal-token";
import {
  clinicasParaConsentimento, editarMedicacaoDoPaciente, ErroMedicacao, listarAutodeclaradasDoPaciente,
  listarPrescritasRegistradas, nomeChave, pausarMedicacaoDoPaciente, PERIODOS_MEDICACAO, REFEICOES,
  registrarConsentimento, registrarMedicacao, removerMedicacaoDoPaciente, revogarConsentimento,
  temVinculoAtivo, textoDeConsentimentoVigente, UNIDADES_DOSE,
} from "../lib/cliente-medicacoes.js";
import { calcularAdesao, horariosDoDia, registrarTomada, sincronizarAgendaDoDia } from "../lib/cliente-medicacao-adesao.js";
import { recalcularLembreteDoCliente, recalculoPendente, tentarRecuperarRecalculo } from "../lib/lembrete-medicacoes-recalculo.js";
import { brtISODate } from "../lib/brt.js";
import { MAPA_PERIODO } from "../lib/lembrete-periodo.js";

// Pausa, retomada, edição e decisão da clínica atualizam o instantâneo de HOJE já na hora (não só na próxima leitura).
// Falha aqui nunca derruba a alteração do cliente: a leitura seguinte sincroniza de novo; a falha vai ao log.
async function sincronizarAgendaSegura(clientId: number): Promise<void> {
  try { await sincronizarAgendaDoDia(pool, clientId, brtISODate()); }
  catch (err) { logger.error({ evento: "agenda_dia_sync_falhou", clientId, errorType: err instanceof Error ? err.constructor.name : typeof err }, "instantâneo do dia não sincronizado"); }
}

// ===========================================================================
// MEUS MEDICAMENTOS (Área do Cliente / PaxCare). O clientId vem SEMPRE do token do paciente
// (nunca do corpo ou da URL). Leitura aceita a prévia do administrador; escrita exige o
// paciente autenticado. O paciente só mexe nas PRÓPRIAS medicações autodeclaradas; elas nascem
// sem validação e nunca viram prescrição nem lembrete sem a validação de um profissional.
// Nada aqui envia mensagem.
// ===========================================================================

const router: IRouter = Router();
type ReqPaciente = Request & { medClientId?: number };

function exigeLeitura(req: Request, res: Response, next: NextFunction): void {
  const a = req.headers.authorization;
  const id = a && a.startsWith("Bearer ") ? verifyPortalToken(a.slice(7)) : null;
  if (id === null) { res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." }); return; }
  (req as ReqPaciente).medClientId = id; next();
}
function exigeEscrita(req: Request, res: Response, next: NextFunction): void {
  const a = req.headers.authorization;
  const id = a && a.startsWith("Bearer ") ? verifyPatientToken(a.slice(7)) : null;
  if (id === null) { res.status(401).json({ error: "Sessão expirada. Identifique-se novamente." }); return; }
  (req as ReqPaciente).medClientId = id; next();
}
const cid = (req: Request) => (req as ReqPaciente).medClientId!;
const idParam = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };

const MSG: Record<string, string> = {
  nome_invalido: "Informe o nome do medicamento (até 200 letras).",
  dose_invalida: "Informe a dose com um número maior que zero e a unidade.",
  dose_incompleta: "Informe a dose e a unidade juntas.",
  periodo_invalido: "Horário inválido.",
  refeicao_invalida: "Opção de refeição inválida.",
  medicacao_ja_cadastrada: "Você já cadastrou este medicamento.",
  limite_de_medicacoes: "Limite de medicamentos cadastrados atingido.",
  medicacao_nao_encontrada: "Medicamento não encontrado.",
  status_invalido: "Escolha Tomei ou Esqueci.",
  horario_nao_encontrado: "Esse horário não está na sua rotina.",
  horario_ambiguo: "Há dois medicamentos com o mesmo nome neste horário. Atualize a tela e tente de novo.",
  texto_de_consentimento_desatualizado: "O texto de autorização mudou. Leia de novo e confirme.",
};
function responderErro(req: Request, res: Response, err: unknown, rotulo: string): void {
  if (err instanceof ErroMedicacao) { res.status(err.status).json({ error: MSG[err.codigo] ?? "Dados inválidos.", codigo: err.codigo }); return; }
  req.log.error({ err: String(err) }, rotulo);
  res.status(500).json({ error: "Não foi possível concluir. Tente novamente." });
}

const periodoSchema = z.enum(PERIODOS_MEDICACAO);
const linhaTomadaSchema = z.object({
  qtd: z.number().int().min(1).max(20),
  via: z.string().trim().min(1).max(30),
  periodo: periodoSchema,
  orientacao: z.string().trim().max(120).nullable().optional(),
}).strict();
/** Linhas de posologia (modelo do Cockpit) -> campos que o motor de lembretes já lê (períodos, via). */
type TomadaNormalizada = { qtd: number; via: string; periodo: (typeof PERIODOS_MEDICACAO)[number]; orientacao: string | null };
function derivarDasTomadas<T extends { tomadas?: { qtd: number; via: string; periodo: (typeof PERIODOS_MEDICACAO)[number]; orientacao?: string | null }[]; periodos?: (typeof PERIODOS_MEDICACAO)[number][]; via?: string | null; refeicao?: unknown }>(
  d: T,
): Omit<T, "tomadas"> & { tomadas?: TomadaNormalizada[] } {
  if (!d.tomadas?.length) {
    const { tomadas: _descartar, ...resto } = d;
    return resto;
  }
  const tomadas: TomadaNormalizada[] = d.tomadas.map((t) => ({ qtd: t.qtd, via: t.via, periodo: t.periodo, orientacao: t.orientacao?.trim() || null }));
  return { ...d, tomadas, periodos: [...new Set(tomadas.map((t) => t.periodo))], via: tomadas[0]!.via, refeicao: null };
}
const baseSchema = z.object({
  tomadas: z.array(linhaTomadaSchema).min(1).max(9).optional(),
  nome: z.string().trim().min(1).max(200),
  doseValor: z.number().positive().max(100000),
  doseUnidade: z.enum(UNIDADES_DOSE),
  refeicao: z.enum(REFEICOES).nullable().optional(),
  via: z.string().trim().max(30).nullable().optional(),
  observacao: z.string().trim().max(300).nullable().optional(),
  periodos: z.array(periodoSchema).min(1).max(9).refine((a) => new Set(a).size === a.length).optional(),
});
const novoSchema = baseSchema.strict().refine((o) => !!o.tomadas?.length || !!o.periodos?.length);
const edicaoSchema = baseSchema.partial().strict().refine((o) => Object.keys(o).length > 0);

interface FormulaLembrete { nome: string; dose?: string; posologia?: string; observacaoRefeicao?: string }
interface PeriodoLembrete { sigla?: string; nome: string; tipo: string; formulas: FormulaLembrete[] }

router.get("/area-paciente/medicacoes", exigeLeitura, async (req, res): Promise<void> => {
  try {
    const clientId = cid(req);
    const [proprias, registradas, lembrete, clinicas, base, emitidas] = await Promise.all([
      listarAutodeclaradasDoPaciente(pool, clientId),
      listarPrescritasRegistradas(pool, clientId),
      pool.query(`SELECT l.periodos, l.empresa_id, e.nome AS empresa_nome FROM lembretes_prescricao l LEFT JOIN empresas e ON e.id = l.empresa_id WHERE l.cliente_id=$1`, [clientId]),
      clinicasParaConsentimento(pool, clientId),
      pool.query(`SELECT c.empresa_id, e.nome AS empresa_nome FROM clients c LEFT JOIN empresas e ON e.id = c.empresa_id WHERE c.id=$1`, [clientId]),
      pool.query(
        `SELECT i.name, i.ativos, i.posologia, i.dose, i.via, i.observacao, COALESCE(p.emitted_at, p.created_at) AS data,
                COALESCE(p.issued_empresa_id, p.empresa_id) AS empresa_id, e.nome AS empresa_nome
           FROM prescriptions p JOIN prescription_items i ON i.prescription_id = p.id
           LEFT JOIN empresas e ON e.id = COALESCE(p.issued_empresa_id, p.empresa_id)
          WHERE p.client_id=$1 AND p.status='emitted' AND COALESCE(p.emitted_at, p.created_at) >= now() - interval '90 days'
          ORDER BY COALESCE(p.emitted_at, p.created_at) DESC, p.id DESC, i.order_index`, [clientId]),
    ]);
    // Prescritas = fórmulas do lembrete da prescrição emitida (clínica do lembrete; sem ela, clínica de cadastro do cliente)
    // + prescrições registradas por OUTRAS clínicas. Cada item carrega o nome da clínica que prescreveu.
    // Nome igual ao de uma medicação cadastrada pelo paciente NÃO esconde a prescrição: as listas ficam separadas por origem.
    // Cada prescrição mostra: fórmula completa (ativos), tomadas (uma por linha), dose, via, orientação,
    // clínica de origem e os "sinaleiros" (períodos do lembrete que disparam o aviso — não são o horário da tomada).
    type Sinaleiro = { sigla: string; nome: string };
    type ItemPrescrito = {
      nome: string; ativos: string | null; tomadas: string[]; dose: string | null; via: string | null; orientacao: string | null;
      dataPrescricao: string | null; sinaleiros: Sinaleiro[]; empresaId: number | null; empresaNome: string | null;
      // compatibilidade com a tela antiga
      observacao: string | null; periodos: string[];
    };
    const sinal = (p: string): Sinaleiro | null => { const m = (MAPA_PERIODO as Record<string, { sigla: string; nome: string }>)[p]; return m ? { sigla: m.sigla, nome: m.nome } : null; };
    const lemb = lembrete.rows[0];
    const empLemb = Number(lemb?.empresa_id ?? base.rows[0]?.empresa_id ?? 0) || null;
    const nomeLemb: string | null = (lemb?.empresa_nome ?? base.rows[0]?.empresa_nome ?? null) as string | null;
    const sinaisDoLembrete = new Map<string, Sinaleiro[]>();
    for (const per of ((lemb?.periodos ?? []) as PeriodoLembrete[])) {
      if (per.tipo !== "tomar") continue;
      for (const f of per.formulas ?? []) {
        const k = nomeChave(f.nome);
        const l = sinaisDoLembrete.get(k) ?? [];
        if (per.sigla && !l.some((x) => x.sigla === per.sigla)) l.push({ sigla: per.sigla, nome: per.nome });
        sinaisDoLembrete.set(k, l);
      }
    }
    const comDono = new Set<string>([...registradas.map((r) => nomeChave(r.nome)), ...proprias.filter((m) => m.estado === "validada").map((m) => nomeChave(m.nome))]);
    const porNome = new Map<string, ItemPrescrito>();
    // 1) Receitas emitidas pelas clínicas (últimos 90 dias), a mais recente de cada fórmula, na clínica que emitiu.
    for (const it of emitidas.rows) {
      const k = `${it.empresa_id ?? 0}|${nomeChave(it.name)}`;
      if (porNome.has(k)) continue;
      const tomadas = String(it.posologia ?? "").split(";").map((t: string) => t.trim()).filter(Boolean);
      porNome.set(k, {
        nome: it.name, ativos: it.ativos ?? null, tomadas, dose: it.dose ?? null, via: it.via ?? null, orientacao: it.observacao ?? null,
        dataPrescricao: it.data ? new Date(it.data).toISOString() : null,
        sinaleiros: sinaisDoLembrete.get(nomeChave(it.name)) ?? [],
        empresaId: it.empresa_id != null ? Number(it.empresa_id) : null, empresaNome: it.empresa_nome ?? null,
        observacao: it.observacao ?? null, periodos: (sinaisDoLembrete.get(nomeChave(it.name)) ?? []).map((x) => x.nome),
      });
    }
    // 2) Prescrições registradas por clínicas no cadastro de medicações (ex.: outra clínica).
    for (const r of registradas) {
      const k = `${r.empresaId ?? 0}|${nomeChave(r.nome)}`;
      if (porNome.has(k)) continue;
      const sn = r.periodos.map((p) => sinal(String(p))).filter((x): x is Sinaleiro => x !== null);
      porNome.set(k, {
        nome: r.nome, ativos: null, tomadas: r.observacao ? r.observacao.split(";").map((t) => t.trim()).filter(Boolean) : [],
        dose: r.dose, via: r.via, orientacao: null, dataPrescricao: null, sinaleiros: sn, empresaId: r.empresaId, empresaNome: r.empresaNome,
        observacao: r.observacao, periodos: sn.map((x) => x.nome),
      });
    }
    // 3) Fórmulas só do lembrete (sem receita encontrada) entram na clínica do lembrete, sem inventar tomadas.
    const jaTem = new Set([...porNome.values()].map((x) => nomeChave(x.nome)));
    for (const per of ((lemb?.periodos ?? []) as PeriodoLembrete[])) {
      if (per.tipo !== "tomar") continue;
      for (const f of per.formulas ?? []) {
        const nk = nomeChave(f.nome);
        if (jaTem.has(nk) || comDono.has(nk)) continue;
        const sn = sinaisDoLembrete.get(nk) ?? [];
        porNome.set(`${empLemb ?? 0}|${nk}`, {
          nome: f.nome, ativos: null, tomadas: [], dose: f.dose ?? null, via: null, orientacao: f.observacaoRefeicao ?? f.posologia ?? null,
          dataPrescricao: null, sinaleiros: sn, empresaId: empLemb, empresaNome: nomeLemb,
          observacao: f.observacaoRefeicao ?? f.posologia ?? null, periodos: sn.map((x) => x.nome),
        });
        jaTem.add(nk);
      }
    }
    await tentarRecuperarRecalculo(clientId);
    res.json({
      lembretePendente: await recalculoPendente(clientId),
      prescritas: [...porNome.values()],
      proprias,
      clinicas,
      consentimento: textoDeConsentimentoVigente(),
      opcoes: { periodos: PERIODOS_MEDICACAO, refeicoes: REFEICOES, unidades: UNIDADES_DOSE },
    });
  } catch (err) { responderErro(req, res, err, "area medicacoes listar"); }
});

router.post("/area-paciente/medicacoes", exigeEscrita, async (req, res): Promise<void> => {
  const p0 = novoSchema.safeParse(req.body);
  if (!p0.success) { res.status(400).json({ error: "Confira o nome, a dose, a unidade e ao menos um horário." }); return; }
  const p = { ...p0, data: derivarDasTomadas(p0.data) };
  try {
    // origem e estado são decididos pelo servidor; o corpo não os aceita (schema strict).
    const r = await registrarMedicacao(pool, {
      clientId: cid(req), origem: "autodeclarada", nome: p.data.nome, doseValor: p.data.doseValor,
      doseUnidade: p.data.doseUnidade, via: p.data.via ?? null, refeicao: p.data.refeicao ?? null, posologiaTexto: p.data.observacao ?? null,
      periodos: p.data.periodos, tomadas: p.data.tomadas ?? null,
    });
    res.status(201).json(r);
  } catch (err) { responderErro(req, res, err, "area medicacoes criar"); }
});

router.patch("/area-paciente/medicacoes/:id", exigeEscrita, async (req, res): Promise<void> => {
  const id = idParam(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  // Pausar/retomar é ação à parte e não mexe na validação.
  if (id && Object.keys(body).length === 1 && typeof body.pausada === "boolean") {
    try {
      const r = await pausarMedicacaoDoPaciente(pool, cid(req), id, body.pausada);
      await sincronizarAgendaSegura(cid(req));
    const lembreteRecalculado = await recalcularLembreteDoCliente(cid(req), body.pausada ? "paciente_pausou" : "paciente_retomou");
      res.json({ ...r, lembreteRecalculado });
    }
    catch (err) { responderErro(req, res, err, "area medicacoes pausar"); }
    return;
  }
  const p0 = edicaoSchema.safeParse(body);
  if (!id || !p0.success) { res.status(400).json({ error: "Dados inválidos." }); return; }
  const p = { ...p0, data: derivarDasTomadas(p0.data) };
  try {
    const r = await editarMedicacaoDoPaciente(pool, cid(req), id, p.data);
    await sincronizarAgendaSegura(cid(req));
    const lembreteRecalculado = await recalcularLembreteDoCliente(cid(req), "paciente_editou");
    res.json({ ...r, lembreteRecalculado });
  }
  catch (err) { responderErro(req, res, err, "area medicacoes editar"); }
});

router.delete("/area-paciente/medicacoes/:id", exigeEscrita, async (req, res): Promise<void> => {
  const id = idParam(req.params.id);
  if (!id) { res.status(400).json({ error: "Medicamento inválido." }); return; }
  try {
    await removerMedicacaoDoPaciente(pool, cid(req), id);
    await sincronizarAgendaSegura(cid(req));
    const lembreteRecalculado = await recalcularLembreteDoCliente(cid(req), "paciente_excluiu");
    res.json({ ok: true, lembreteRecalculado });
  }
  catch (err) { responderErro(req, res, err, "area medicacoes excluir"); }
});

const consentSchema = z.object({ empresaId: z.number().int().positive(), hash: z.string().length(64) }).strict();

router.post("/area-paciente/medicacoes/consentimentos", exigeEscrita, async (req, res): Promise<void> => {
  const p = consentSchema.safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Escolha a clínica e confirme o texto." }); return; }
  try {
    if (!(await temVinculoAtivo(pool, cid(req), p.data.empresaId))) {
      res.status(404).json({ error: "Clínica não vinculada ao seu PaxCare." }); return;
    }
    const r = await registrarConsentimento(pool, { clientId: cid(req), empresaId: p.data.empresaId, hashAceito: p.data.hash });
    res.status(r.jaExistia ? 200 : 201).json({ ok: true });
  } catch (err) { responderErro(req, res, err, "area medicacoes consentir"); }
});

router.delete("/area-paciente/medicacoes/consentimentos/:empresaId", exigeEscrita, async (req, res): Promise<void> => {
  const empresaId = idParam(req.params.empresaId);
  if (!empresaId) { res.status(400).json({ error: "Clínica inválida." }); return; }
  try {
    const ok = await revogarConsentimento(pool, { clientId: cid(req), empresaId });
    if (!ok) { res.status(404).json({ error: "Não há autorização ativa para esta clínica." }); return; }
    await sincronizarAgendaSegura(cid(req));
    const lembreteRecalculado = await recalcularLembreteDoCliente(cid(req), "paciente_revogou_consentimento");
    res.json({ ok: true, lembreteRecalculado });
  } catch (err) { responderErro(req, res, err, "area medicacoes revogar"); }
});

const tomadaSchema = z.object({
  origem: z.enum(["prescrita", "propria"]),
  nome: z.string().trim().min(1).max(200),
  sigla: z.string().trim().min(2).max(3),
  status: z.enum(["tomei", "esqueci"]),
  referenciaId: z.number().int().positive().nullish(),
}).strict();

// Horários-chave de hoje + adesão 7/15/30 dias, separados por origem. A data é SEMPRE a de Brasília no servidor.
router.get("/area-paciente/medicacoes/adesao", exigeLeitura, async (req, res): Promise<void> => {
  try {
    const hoje = brtISODate();
    res.json({ hoje: await horariosDoDia(pool, cid(req), hoje), adesao: await calcularAdesao(pool, cid(req), hoje), data: hoje });
  } catch (err) { responderErro(req, res, err, "area medicacoes adesao"); }
});

router.post("/area-paciente/medicacoes/tomadas", exigeEscrita, async (req, res): Promise<void> => {
  const p = tomadaSchema.safeParse(req.body);
  if (!p.success) { res.status(400).json({ error: "Escolha o medicamento, o horário e Tomei ou Esqueci." }); return; }
  try {
    await registrarTomada(pool, { clientId: cid(req), hoje: brtISODate(), ...p.data });
    res.json({ ok: true });
  } catch (err) { responderErro(req, res, err, "area medicacoes tomada"); }
});

export default router;
