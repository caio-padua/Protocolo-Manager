import { Router, type IRouter, type Request, type Response } from "express";
import { db } from "@workspace/db";
import { sessionEmpresaId } from "../lib/exam-tenant";
import type { ArmazenamentoOdonto, Executor } from "../lib/odonto/odonto-servico";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { criarRemessa, criarVinculo, listarVinculos, novaVersaoDaPeca } from "../lib/protetico/pecas";
import {
  ErroProtetico, avancarEtapa, casoValido, entradaEstoque, exigirModulo, historicoDoCaso, iniciarForno, mudarStatusEquipamento, panorama, registrarCaso, rotuloValido,
  salvarAtalho, salvarEspessura, trocarRotulo,
} from "../lib/protetico/servico";
import { historicoDeAceites, registrarAceite, situacaoDoAceite } from "../lib/protetico/aceite";

// PAX DentalWorks (Coroa). Empresa SEMPRE da sessão. Dono da plataforma pode LER outra empresa (?empresaId=, prévia do CEO); nunca gravar nela.
// Toda rota exige o módulo base contratado; máquinas, estoque e financeiro exigem o próprio módulo (assinatura da empresa consultada) e perfil permitido.
export function criarRotasProtetico(deps?: { exec: Executor; armazenamento?: ArmazenamentoOdonto }): IRouter {
  const router: IRouter = Router();
  const exec: Executor = deps?.exec ?? ((q) => db.execute(q) as unknown as Promise<{ rows: any[] }>);
  let arm = deps?.armazenamento;
  const armazenamento = (): ArmazenamentoOdonto => (arm ??= armazenamentoPadrao());
  const sessao = (req: Request, res: Response): number | null => {
    const id = sessionEmpresaId(req);
    if (id === null) res.status(401).json({ error: "Sessão obrigatória." });
    return id;
  };
  const falha = (res: Response, e: unknown): void => {
    if (e instanceof ErroProtetico) { res.status(e.status).json({ error: e.message, ...(e.extra ?? {}) }); return; }
    res.status(500).json({ error: "Falha interna no módulo do laboratório." });
  };
  const perfilDe = (req: Request): string => String(req.tenantContext?.perfilPlataforma ?? "");
  const inteiro = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : -1; };
  // Gravação só na empresa da sessão. O dono da plataforma que escolheu uma clínica (x-empresa-id ou ?empresaId=) só LÊ:
  // o tenantContext já trocou a empresa da sessão para a escolhida, então comparar "pedida" com "propria" não basta.
  const gravavel = (req: Request, res: Response, propria: number): boolean => {
    const pedida = req.query.empresaId === undefined ? propria : inteiro(req.query.empresaId);
    if (pedida !== propria || req.tenantContext.empresaSelecionadaPeloDono === true) { res.status(403).json({ error: "Gravação só na própria empresa." }); return false; }
    return true;
  };

  router.get("/protetico/panorama", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    try {
      let alvo = propria;
      if (req.query.empresaId !== undefined && req.tenantContext.isPlatformOwner) {
        const n = inteiro(req.query.empresaId);
        if (n < 0) { res.status(400).json({ error: "empresaId inválido." }); return; }
        alvo = n;
      }
      const perfil = perfilDe(req);
      await exigirModulo(exec, alvo, perfil, "base");
      res.json(await panorama(exec, alvo, new Date(), perfil));
    } catch (e) { falha(res, e); }
  });

  router.post("/protetico/casos/:id/avancar", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Caso inválido." }); return; }
    const esperada = (req.body as { etapaEsperada?: unknown } | undefined)?.etapaEsperada;
    if (esperada !== undefined && (typeof esperada !== "number" || !Number.isInteger(esperada) || esperada < 0)) { res.status(400).json({ error: "etapaEsperada inválida." }); return; }
    try { await exigirModulo(exec, propria, perfilDe(req), "base"); res.json(await avancarEtapa(exec, propria, id, esperada)); } catch (e) { falha(res, e); }
  });

  // Aceite da peça pelo protético (trava de etapa). Registros só se acrescentam; o servidor recalcula a validação da linha enviada.
  router.get("/protetico/casos/:id/aceite", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Caso inválido." }); return; }
    try {
      let alvo = propria;
      if (req.query.empresaId !== undefined && req.tenantContext.isPlatformOwner) {
        const n = inteiro(req.query.empresaId);
        if (n < 0) { res.status(400).json({ error: "empresaId inválido." }); return; }
        alvo = n;
      }
      await exigirModulo(exec, alvo, perfilDe(req), "base");
      res.json({ situacao: await situacaoDoAceite(exec, alvo, id), registros: await historicoDeAceites(exec, alvo, id) });
    } catch (e) { falha(res, e); }
  });
  router.post("/protetico/casos/:id/aceite", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Caso inválido." }); return; }
    try {
      await exigirModulo(exec, propria, perfilDe(req), "base");
      const b = (req.body ?? {}) as Record<string, unknown>;
      const r = await registrarAceite(exec, b.fdi === undefined ? null : armazenamento(), propria, id, req.collaborator?.professionalId ?? null, b);
      res.status("repetido" in r && r.repetido === true ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });

  // PX-ODONTO-08 (E1): elo clínica -> laboratório. O vínculo é criado só pelo dono da plataforma; a remessa e as novas versões, só pela clínica dona do arquivo.
  router.get("/protetico/vinculos", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    try { res.json({ vinculos: await listarVinculos(exec, propria) }); } catch (e) { falha(res, e); }
  });
  router.post("/protetico/vinculos", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (req.tenantContext.isPlatformOwner !== true) { res.status(403).json({ error: "Só o dono da plataforma cria vínculo entre clínica e laboratório." }); return; }
    const b = (req.body ?? {}) as Record<string, unknown>;
    try { res.status(201).json(await criarVinculo(exec, b.laboratorioEmpresaId, b.clinicaEmpresaId)); } catch (e) { falha(res, e); }
  });
  router.post("/protetico/remessas", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    try {
      const r = await criarRemessa(exec, armazenamento(), propria, req.collaborator?.professionalId ?? null, (req.body ?? {}) as Record<string, unknown>);
      res.status(r.repetido ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });
  router.post("/protetico/casos/:id/pecas/:fdi/versoes", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id), fdi = inteiro(req.params.fdi);
    if (id < 0 || fdi < 0) { res.status(400).json({ error: "Caso ou dente inválido." }); return; }
    try {
      const r = await novaVersaoDaPeca(exec, armazenamento(), propria, req.collaborator?.professionalId ?? null, id, fdi, (req.body ?? {}) as Record<string, unknown>);
      res.status(r.repetido ? 200 : 201).json(r);
    } catch (e) { falha(res, e); }
  });

  router.post("/protetico/casos", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    try {
      await exigirModulo(exec, propria, perfilDe(req), "base");
      res.status(201).json(await registrarCaso(exec, propria, casoValido((req.body ?? {}) as Record<string, unknown>)));
    } catch (e) { falha(res, e); }
  });

  router.put("/protetico/equipamentos/:id", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Equipamento inválido." }); return; }
    const b = (req.body ?? {}) as Record<string, unknown>;
    try { await exigirModulo(exec, propria, perfilDe(req), "maquinas"); res.json(await mudarStatusEquipamento(exec, propria, id, b.status, b.casoId)); } catch (e) { falha(res, e); }
  });

  router.post("/protetico/estoque/:id/entrada", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Item inválido." }); return; }
    try { await exigirModulo(exec, propria, perfilDe(req), "estoque"); res.json(await entradaEstoque(exec, propria, id, (req.body ?? {}).quantidade)); } catch (e) { falha(res, e); }
  });

  router.post("/protetico/forno/:id/iniciar", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Lote inválido." }); return; }
    try { await exigirModulo(exec, propria, perfilDe(req), "maquinas"); res.json(await iniciarForno(exec, propria, id)); } catch (e) { falha(res, e); }
  });

  router.put("/protetico/rotulos/:chave", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    try { await exigirModulo(exec, propria, perfilDe(req), "base"); res.json(await trocarRotulo(exec, propria, String(req.params.chave), rotuloValido((req.body ?? {}).valor))); } catch (e) { falha(res, e); }
  });

  router.get("/protetico/casos/:id/historico", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    const id = inteiro(req.params.id);
    if (id < 0) { res.status(400).json({ error: "Caso inválido." }); return; }
    try {
      let alvo = propria;
      if (req.query.empresaId !== undefined && req.tenantContext.isPlatformOwner) {
        const n = inteiro(req.query.empresaId);
        if (n < 0) { res.status(400).json({ error: "empresaId inválido." }); return; }
        alvo = n;
      }
      await exigirModulo(exec, alvo, perfilDe(req), "base");
      res.json(await historicoDoCaso(exec, alvo, id));
    } catch (e) { falha(res, e); }
  });

  router.put("/protetico/atalhos/:slot", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    try { await exigirModulo(exec, propria, perfilDe(req), "base"); res.json(await salvarAtalho(exec, propria, req.params.slot, (req.body ?? {}) as Record<string, unknown>)); } catch (e) { falha(res, e); }
  });

  router.put("/protetico/espessuras", async (req, res) => {
    const propria = sessao(req, res); if (propria === null) return;
    if (!gravavel(req, res, propria)) return;
    try { await exigirModulo(exec, propria, perfilDe(req), "base"); res.json(await salvarEspessura(exec, propria, (req.body ?? {}) as Record<string, unknown>)); } catch (e) { falha(res, e); }
  });

  return router;
}

export default criarRotasProtetico();
