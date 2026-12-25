import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import express, { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { sessionEmpresaId } from "../lib/exam-tenant";
import { ObjectStorageService } from "../lib/objectStorage";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { planTooth } from "../lib/odonto/periodontal-measures";
import type { ToothMeasure } from "../lib/odonto/periodontal-measures";
import {
  arcadaDoCliente, ErroOdonto, lerArquivoExame, lerResultado3d, listarExames, listarResultados3d,
  registrarExame, registrarResultado3d, resumoConsumo, type CamadaPapel, type PapelCamada,
  type ArmazenamentoOdonto, type Executor,
} from "../lib/odonto/odonto-servico";
import { chaveArcadaValida, gravarEstudo, listarEstudos } from "../lib/odonto/estudo-matrix";
import { chaveCasoValida, gravarVersao, listarCasos, listarVersoes } from "../lib/odonto/linha-unica";
import { agregadoPaxInvest, cronometroDoCaso, fixarCoorte, lerParametros, marcarTempo } from "../lib/odonto/metricas";
import { PAPEIS_IA, executarIA, listarContratos, type PapelIA, type Provedor } from "../lib/odonto-ia/contratos";
import { executarRodada, lerEscopo, lerRodada, reconciliarChamada, type DepsRodada } from "../lib/odonto-ia/rodada-e1";
import { gerarPacoteSintetico, VARIANTE_BASE, type VarianteVisual } from "../lib/odonto-ia/canal-visual-e1";
import { conferirSaida, lerManifesto, montarManifesto, registrarSaidaIA } from "../lib/odonto/manifesto";
import { ErroProtetico, guardaOdontogramaLaboratorio } from "../lib/protetico/servico";
import { GRUPOS_FOTOS, MAX_FOTO_BYTES, classificarFotoClinica, lerImagemFotoClinica, listarFotosClinicas, listarFotosNaoClassificadas, registrarFotoClinica } from "../lib/odonto/fotos-clinicas";
import {
  catalogoConsentimento, decidirConsentimento, derivadosDoCliente, exigirAutorizacaoCaptura, gravarAnamnese, lerAnamnese,
  marcarDerivadoExcluido, pendenciasDeExclusao, revogarConsentimento, roteiroCapturaGuiada,
} from "../lib/odonto/consentimento";

// PAXMED Odonto. Sessao, empresa e autorizacao vem do Manager (tenantContext); nada de login proprio aqui.
// Rotas de leitura/escrita exigem sessao autenticada com empresa; outra empresa recebe 404.
export interface DepsOdonto { exec: Executor; armazenamento: ArmazenamentoOdonto; /** Só testes injetam. Em produção fica ausente: sem provedor, a IA responde "não executado". */ provedorIA?: Provedor; /** Só testes/ensaio offline: toda chamada da rodada vira dublê DECLARADO (duble=true). Ausente = serviço real, com limite autorizado. */ transporteIADuble?: DepsRodada["transporteDuble"]; /** Só testes: aceita servidor LOCAL declarado (origem local_declarado, nunca "real"). Em produção nunca é definido. */ permitirOrigemLocalIA?: boolean }

/** PX-E1-24G: "0:dente,1:gengiva" -> papéis por índice de malha. A conferência contra o arquivo é do servidor (registrarResultado3d). */
function lerPapeisCamada(texto: string): CamadaPapel[] {
  return texto.split(",").map((par) => { const [m, p] = par.split(":"); return { malha: Number(m), papel: String(p) as PapelCamada }; });
}
export function criarRotasOdonto(deps?: DepsOdonto): IRouter {
  const router: IRouter = Router();
  const exec: Executor = deps?.exec ?? ((q) => db.execute(q) as unknown as Promise<{ rows: any[] }>);
  let arm = deps?.armazenamento;
  const armazenamento = (): ArmazenamentoOdonto => (arm ??= armazenamentoPadrao());
  const bruto = express.raw({ type: "application/octet-stream", limit: "50mb" });

  const empresa = (req: Request, res: Response): number | null => {
    const id = sessionEmpresaId(req);
    if (id === null) res.status(401).json({ error: "Sessão obrigatória." });
    return id;
  };
  const inteiro = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : -1; };
  const falha = (res: Response, e: unknown): void => {
    if (e instanceof ErroProtetico) { res.status(e.status).json({ error: e.message, ...(e.extra ?? {}) }); return; }
    if (e instanceof ErroOdonto) { res.status(e.status).json({ error: e.message }); return; }
    res.status(500).json({ error: "Falha interna no módulo odontológico." });
  };
  const texto = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const corpo = (req: Request): Buffer => (Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));

  // Empresa-laboratório só usa o Odontograma 3D com o módulo contratado e perfil permitido (licença no SERVIDOR).
  // Clínica odontológica (sem módulos de laboratório) passa sem nenhuma mudança. Sem sessão: a própria rota responde 401.
  router.use("/odonto", async (req, res, next) => {
    const id = sessionEmpresaId(req);
    if (id === null) { next(); return; }
    try { await guardaOdontogramaLaboratorio(exec, id, String(req.tenantContext?.perfilPlataforma ?? "")); next(); } catch (e) { falha(res, e); }
  });

  // Atlas anatômico original (DRESTEVES). Referência comum, sem paciente, sem exame, sem crédito.
  // Só nomes da lista fechada saem do armazenamento privado; leitura não consome nada.
  const ATLAS_NOME = /^(tooth-(1[1-8]|2[1-8]|3[1-8]|4[1-8])|dental-core-v2)\.glb$/;
  router.get("/odonto/atlas/manifesto", async (req, res) => {
    if (empresa(req, res) === null) return;
    try {
      let txt: string | null = null;
      for (const c of ["../../assets/atlas/manifesto.json", "assets/atlas/manifesto.json", "../assets/atlas/manifesto.json"]) {
        try { txt = await readFile(resolve(import.meta.dirname, c), "utf8"); break; } catch { /* tenta o próximo */ }
      }
      if (txt === null) throw new Error("sem manifesto");
      const m = JSON.parse(txt);
      res.json({ ...m, base: "dental-core-v2.glb", licenca: "Ativo do projeto DRESTEVES (Lovable) do próprio titular; proveniência no manifesto. Sem alegação de exclusividade de terceiros." });
    } catch { res.status(500).json({ error: "Manifesto do atlas indisponível." }); }
  });
  router.get("/odonto/atlas/modelo/:arquivo", async (req, res) => {
    if (empresa(req, res) === null) return;
    const nome = String(req.params.arquivo);
    if (!ATLAS_NOME.test(nome)) { res.status(404).json({ error: "Modelo do atlas não encontrado." }); return; }
    try {
      const b = await new ObjectStorageService().readPrivateObject(`atlas/dresteves/${nome}`);
      res.setHeader("Content-Type", "model/gltf-binary"); res.setHeader("Cache-Control", "private, max-age=86400"); res.end(b);
    } catch { res.status(500).json({ error: "Falha ao ler o modelo do atlas." }); }
  });
  router.get("/odonto/clientes/:clientId/exames", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ exames: await listarExames(exec, emp, inteiro(req.params.clientId)) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/exames", bruto, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const r = await registrarExame(exec, armazenamento(), emp, {
        clientId: inteiro(req.params.clientId), nomeArquivo: String(req.query.nome ?? ""),
        categoria: typeof req.query.categoria === "string" ? req.query.categoria : undefined,
        notas: typeof req.query.notas === "string" ? req.query.notas.slice(0, 2000) : "", bytes: corpo(req),
        criadoPor: req.collaborator?.professionalId ?? null,
        nomeOrigem: texto(req.query.nomeOrigem, 300), grupoImportacao: texto(req.query.grupo, 80),
        dataExame: texto(req.query.dataExame, 20), papel: texto(req.query.papel, 60),
      });
      res.status(r.duplicado ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });
  // Fotos Clínicas (Imagens → Odontologia). Mesma clínica da sessão; sem IA, sem cobrança, sem envio externo.
  const brutoFoto = express.raw({ type: "application/octet-stream", limit: MAX_FOTO_BYTES + 1024 });
  router.get("/odonto/clientes/:clientId/fotos-clinicas", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { const c = inteiro(req.params.clientId); res.json({ grupos: GRUPOS_FOTOS, fotos: await listarFotosClinicas(exec, emp, c), naoClassificadas: await listarFotosNaoClassificadas(exec, emp, c) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/fotos-clinicas", brutoFoto, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const r = await registrarFotoClinica(exec, armazenamento(), emp, {
        clientId: inteiro(req.params.clientId), vista: String(req.query.vista ?? ""), dataFoto: String(req.query.dataFoto ?? ""),
        nomeOrigem: texto(req.query.nomeOrigem, 200), bytes: corpo(req), criadoPor: req.collaborator?.professionalId ?? null,
      });
      res.status(r.duplicado ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });
  router.patch("/odonto/clientes/:clientId/fotos-clinicas/:id/vista", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await classificarFotoClinica(exec, emp, inteiro(req.params.clientId), inteiro(req.params.id), String((req.body as { vista?: unknown } | undefined)?.vista ?? ""), `profissional ${req.collaborator?.professionalId ?? "?"}`)); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/clientes/:clientId/fotos-clinicas/:id/imagem", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const r = await lerImagemFotoClinica(exec, armazenamento(), emp, inteiro(req.params.clientId), inteiro(req.params.id));
      res.setHeader("Cache-Control", "private, no-store"); res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Type", r.mime); res.setHeader("Content-Disposition", "inline");
      res.send(r.bytes);
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/clientes/:clientId/arcada", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const cliente = inteiro(req.params.clientId);
      res.json(await arcadaDoCliente(exec, emp, cliente));
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/exames/:id/arquivo", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const r = await lerArquivoExame(exec, armazenamento(), emp, inteiro(req.params.id));
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(r.nome)}`);
      res.send(r.bytes);
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/exames/:id/resultados-3d", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ resultados: await listarResultados3d(exec, emp, inteiro(req.params.id)) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/exames/:id/resultados-3d", bruto, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.status(201).json(await registrarResultado3d(exec, armazenamento(), emp, inteiro(req.params.id), String(req.query.tipo ?? ""), corpo(req), req.query.finalidade === undefined ? {} : { finalidade: String(req.query.finalidade), ...(req.query.papeis === undefined ? {} : { camadasPapeis: lerPapeisCamada(String(req.query.papeis)) }) })); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/resultados-3d/:id/arquivo", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      res.setHeader("Cache-Control", "no-store");
      res.send(await lerResultado3d(exec, armazenamento(), emp, inteiro(req.params.id)));
    } catch (e) { falha(res, e); }
  });
  // Projetos do atlas (implante, pino, lente e luz): por empresa e profissional, versionados. Sem cobrança, sem paciente.
  router.get("/odonto/atlas/projetos", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    const prof = req.collaborator?.professionalId ?? null;
    try {
      const r = await exec(sql`SELECT id, nome, versao, payload, criado_em FROM odonto_atlas_projetos WHERE empresa_id = ${emp} AND profissional_id IS NOT DISTINCT FROM ${prof} ORDER BY versao DESC LIMIT 20`);
      res.json({ projetos: r.rows });
    } catch (e) { falha(res, e); }
  });
  router.post("/odonto/atlas/projetos", express.json({ limit: "200kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    const prof = req.collaborator?.professionalId ?? null;
    const b = (req.body ?? {}) as { nome?: unknown; projeto?: unknown; luz?: unknown };
    if (!b.projeto || typeof b.projeto !== "object") { res.status(400).json({ error: "Projeto ausente." }); return; }
    try {
      const nome = texto(b.nome, 80) ?? "Projeto do atlas";
      const payload = JSON.stringify({ projeto: b.projeto, luz: b.luz ?? null });
      const r = await exec(sql`INSERT INTO odonto_atlas_projetos (empresa_id, profissional_id, nome, versao, payload)
        VALUES (${emp}, ${prof}, ${nome}, COALESCE((SELECT MAX(versao) FROM odonto_atlas_projetos WHERE empresa_id = ${emp} AND profissional_id IS NOT DISTINCT FROM ${prof}), 0) + 1, ${payload}::jsonb)
        RETURNING id, versao`);
      res.status(201).json(r.rows[0]);
    } catch (e) { falha(res, e); }
  });
  // Estudos do MATRIX (lente e implante de ESTUDO) por cliente e arcada. Só acrescenta versões; sem cobrança, sem envio.
  router.get("/odonto/clientes/:clientId/estudos-matrix", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    const chave = req.query.arcada;
    if (!chaveArcadaValida(chave)) { res.status(400).json({ error: "Identificação da arcada inválida." }); return; }
    try { res.json({ estudos: await listarEstudos(exec, emp, inteiro(req.params.clientId), chave) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/estudos-matrix", express.json({ limit: "200kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    const b = (req.body ?? {}) as { arcada?: unknown; nome?: unknown; estudo?: unknown };
    if (!chaveArcadaValida(b.arcada)) { res.status(400).json({ error: "Identificação da arcada inválida." }); return; }
    try {
      const r = await gravarEstudo(exec, emp, inteiro(req.params.clientId), req.collaborator?.professionalId ?? null, b.arcada, texto(b.nome, 80), b.estudo);
      res.status(r.repetido ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });
  // Linha Única 3D (estudo sintético): casos por clínica e versões que só crescem. O servidor recalcula a validação; sem cobrança, sem envio.
  router.get("/odonto/linha-unica/casos", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ casos: await listarCasos(exec, emp) }); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/linha-unica/casos/:chave/versoes", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    if (!chaveCasoValida(req.params.chave)) { res.status(400).json({ error: "Identificação do caso inválida." }); return; }
    try { res.json({ versoes: await listarVersoes(exec, emp, req.params.chave) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/linha-unica/casos/:chave/versoes", express.json({ limit: "200kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    if (!chaveCasoValida(req.params.chave)) { res.status(400).json({ error: "Identificação do caso inválida." }); return; }
    const b = (req.body ?? {}) as { nome?: unknown };
    try {
      const r = await gravarVersao(exec, emp, req.collaborator?.professionalId ?? null, req.params.chave, texto(b.nome, 80), req.body);
      res.status(r.repetido ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });
  // PAX-MASTER-05, frente B: anamnese odontológica (separada da médica), autorização por finalidade e categoria, derivados e captura guiada.
  // Sem pré-marcação, sem IA, sem envio externo. Recusar nunca bloqueia o atendimento nem a foto comum.
  const jsonPequeno = express.json({ limit: "20kb" });
  const profissional = (req: Request): number | null => req.collaborator?.professionalId ?? null;
  router.get("/odonto/clientes/:clientId/anamnese", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await lerAnamnese(exec, emp, inteiro(req.params.clientId))); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/anamnese", jsonPequeno, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { const r = await gravarAnamnese(exec, emp, profissional(req), inteiro(req.params.clientId), (req.body ?? {}).respostas); res.status(r.repetido ? 200 : 201).json(r); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/clientes/:clientId/consentimentos", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ itens: await catalogoConsentimento(exec, emp, inteiro(req.params.clientId)) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/consentimentos", jsonPequeno, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { const r = await decidirConsentimento(exec, emp, profissional(req), inteiro(req.params.clientId), req.body ?? {}); res.status(r.repetido ? 200 : 201).json(r); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/consentimentos/revogar", jsonPequeno, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await revogarConsentimento(exec, emp, profissional(req), inteiro(req.params.clientId), req.body ?? {})); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/clientes/:clientId/consentimentos/derivados", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ derivados: await derivadosDoCliente(exec, emp, inteiro(req.params.clientId)) }); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/consentimentos/pendencias-exclusao", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ pendencias: await pendenciasDeExclusao(exec, emp) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/consentimentos/derivados/:id/exclusao", jsonPequeno, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await marcarDerivadoExcluido(exec, emp, profissional(req), inteiro(req.params.id), (req.body ?? {}).nota)); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/clientes/:clientId/captura-guiada", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ passos: await roteiroCapturaGuiada(exec, emp, inteiro(req.params.clientId)) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/clientes/:clientId/captura-guiada", brutoFoto, async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const clientId = inteiro(req.params.clientId), vista = String(req.query.vista ?? "");
      await exigirAutorizacaoCaptura(exec, emp, clientId, vista);
      const r = await registrarFotoClinica(exec, armazenamento(), emp, { clientId, vista, dataFoto: String(req.query.dataFoto ?? ""), nomeOrigem: texto(req.query.nomeOrigem, 200), bytes: corpo(req), criadoPor: profissional(req) });
      res.status(r.duplicado ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });
  // PAX-MASTER-05, frente C: contratos versionados das 3 IAs. Nenhum provedor é configurado nesta fase: toda execução responde "nao_executado".
  router.get("/odonto/ia/contratos", (req, res) => { if (empresa(req, res) === null) return; res.json({ contratos: listarContratos() }); });
  router.post("/odonto/ia/:papel/executar", express.json({ limit: "200kb" }), async (req, res) => {
    if (empresa(req, res) === null) return;
    const papel = req.params.papel as PapelIA;
    if (!(PAPEIS_IA as readonly string[]).includes(papel)) { res.status(404).json({ error: "Papel de IA desconhecido." }); return; }
    const r = await executarIA(papel, req.body, deps?.provedorIA ?? null);
    // E1: a saída EXECUTADA fica gravada pelo servidor (papel + hash canônico) para o manifesto referenciar. Sem provedor não há o que gravar: nada de resultado inventado.
    if (r.estado === "executado") {
      const emp = empresa(req, res); if (emp === null) return;
      const chave = (req.body as { casoChave?: unknown } | undefined)?.casoChave;
      try { await registrarSaidaIA(exec, emp, String(chave), papel, r, req.body); } catch (e) { falha(res, e); return; }
    }
    res.status(r.estado === "entrada_invalida" ? 422 : r.estado === "falha_provedor" ? 502 : r.estado === "saida_invalida" ? 502 : 200).json(r);
  });
  // PX-ODONTO-08 (E1), item 4: manifesto único versionado. O servidor lê, mede e sela; a saída só é permitida se tudo for relido e conferir.
  router.post("/odonto/manifestos", express.json({ limit: "20kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { const r = await montarManifesto(exec, armazenamento(), emp, profissional(req), req.body); res.status(r.repetido ? 200 : 201).json(r); } catch (e) { falha(res, e); }
  });
  // PX-E1-24F: rodada de 3 inferências. O escopo (clínica, ordem, dente, revisão) é do SERVIDOR: o corpo só aponta a ordem e o dente, que são conferidos no banco.
  // A fixture visual é SINTÉTICA e gerada no servidor; do corpo só entram campos de uma lista fechada (dente do defeito, ruído, oclusão). Nada aqui libera fabricação.
  router.post("/odonto/ia/rodadas", express.json({ limit: "4kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    const b = (req.body ?? {}) as Record<string, unknown>;
    const casoChave = texto(b.casoChave, 120), fdi = inteiro(b.fdi);
    if (!casoChave || fdi < 11 || fdi > 85) { res.status(400).json({ error: "Informe casoChave e fdi (dente de 11 a 85)." }); return; }
    const v = (b.variante ?? {}) as Record<string, unknown>;
    const variante: VarianteVisual = { ...VARIANTE_BASE, ...(v.defeitoFdi === 21 ? { defeitoFdi: 21 as const } : {}), ...(typeof v.ruido === "number" && v.ruido >= 0 && v.ruido <= 1 ? { ruido: v.ruido } : {}), ...(v.oclusao === true ? { oclusao: true } : {}) };
    try {
      const dentes = await lerEscopo(exec, emp, casoChave, fdi);
      const pacote = gerarPacoteSintetico(casoChave, fdi, dentes, variante);
      const r = await executarRodada({ exec, ...(deps?.transporteIADuble ? { transporteDuble: deps.transporteIADuble } : {}), ...(deps?.permitirOrigemLocalIA ? { permitirOrigemLocal: true } : {}) }, { empresaId: emp, profissionalId: profissional(req), casoChave, fdi, pacote, testeCego: b.testeCego === true });
      res.status(r.estado === "consolidada" ? 200 : r.estado === "bloqueada" ? 403 : 409).json(r);
    } catch (e) { falha(res, e); }
  });
  router.get("/odonto/ia/rodadas/:id", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await lerRodada(exec, emp, inteiro(req.params.id))); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/ia/chamadas/:id/reconciliar", express.json({ limit: "2kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await reconciliarChamada(exec, emp, inteiro(req.params.id), String((req.body as { motivo?: unknown } | undefined)?.motivo ?? ""))); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/manifestos/:id", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await lerManifesto(exec, emp, inteiro(req.params.id))); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/manifestos/:id/conferir-saida", express.json({ limit: "2kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try {
      const r = await conferirSaida(exec, armazenamento(), emp, inteiro(req.params.id), (req.body as { fdi?: unknown } | undefined)?.fdi);
      res.status(r.saidaPermitida ? 200 : 409).json(r);
    } catch (e) { falha(res, e); }
  });
  // PAX-MASTER-05, frente E: cronômetro por etapa (cada clínica só vê o próprio) e agregado do PAX Invest (só dono da plataforma, com grupo mínimo). Só dado sintético.
  router.get("/odonto/metricas/parametros", async (req, res) => {
    if (empresa(req, res) === null) return;
    try { res.json(await lerParametros(exec)); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/metricas/coortes", express.json({ limit: "20kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { const r = await fixarCoorte(exec, emp, req.body ?? {}); res.status(r.repetido ? 200 : 201).json(r); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/metricas/marcos", express.json({ limit: "20kb" }), async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { const r = await marcarTempo(exec, emp, req.collaborator?.professionalId ?? null, req.body ?? {}); res.status(r.repetido ? 200 : 201).json(r); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/metricas/casos/:casoChave", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json(await cronometroDoCaso(exec, emp, req.params.casoChave)); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/metricas/agregado", async (req, res) => {
    if (empresa(req, res) === null) return;
    if (req.tenantContext?.isPlatformOwner !== true) { res.status(403).json({ error: "O agregado do PAX Invest é restrito ao dono da plataforma." }); return; }
    try { res.json(await agregadoPaxInvest(exec)); } catch (e) { falha(res, e); }
  });
  router.get("/odonto/consumo", async (req, res) => {
    const emp = empresa(req, res); if (emp === null) return;
    try { res.json({ consumo: await resumoConsumo(exec, emp) }); } catch (e) { falha(res, e); }
  });
  router.post("/odonto/planejamento/periodontal", express.json({ limit: "20kb" }), (req, res) => {
    if (empresa(req, res) === null) return;
    const m = req.body as Partial<ToothMeasure>;
    const campos: Array<keyof ToothMeasure> = ["probingMm", "boneSoundingMm", "crownLengthMm", "crownWidthMm", "targetLengthMm"];
    const ok = typeof m.tooth === "string" && campos.every((c) => typeof m[c] === "number" && Number.isFinite(m[c] as number) && (m[c] as number) >= 0 && (m[c] as number) <= 20);
    if (!ok) { res.status(400).json({ error: "Medidas incompletas ou fora de 0 a 20 mm." }); return; }
    res.json(planTooth(m as ToothMeasure));
  });
  return router;
}

export default criarRotasOdonto();
