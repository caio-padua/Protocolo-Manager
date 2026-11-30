import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import adminDriveRouter from "../routes/admin-drive";
import adminSheetsRouter from "../routes/admin-sheets";
import adminPlanilhaTempRouter from "../routes/admin-planilha-temp";
import slackPadaxorRouter from "../routes/slack-padaxor";
import empresasRouter from "../routes/empresas";
import agendaCalendarsRouter from "../routes/agenda-calendars";
import provaDeValorRouter from "../routes/prova-de-valor";
import adminPreviewRouter from "../routes/admin-preview";
import googleDriveRouter from "../routes/google-drive";
import taskCardsRouter from "../routes/task-cards";
import validationCodesRouter from "../routes/validation-codes";
import avatarsRouter from "../routes/avatares";
import demoGaleriaRouter from "../routes/demo-galeria";
import dominiosRouter from "../routes/dominios";
import cadastrosRouter from "../routes/cadastros";
import cadastrosAtributosRouter from "../routes/cadastros-atributos";
import cadastrosSinapsesRouter from "../routes/cadastros-sinapses";
import clientServiceAddressesRouter from "../routes/client-service-addresses";
import dashboardRouter from "../routes/dashboard";
import cadernosJuridicosRouter from "../routes/cadernos-juridicos";
import catalogOptionsRouter from "../routes/catalog-options";
import documentTemplatesRouter from "../routes/document-templates";
import motorRouter from "../routes/motor";
import treinoRouter from "../routes/treino";
import mensagensCatalogoRouter from "../routes/mensagens-catalogo";
import brandRouter from "../routes/brand";
import clientRegistrationRouter from "../routes/client-registration";
import clientPhotoRouter from "../routes/client-photo";
import nursingAssessmentsRouter from "../routes/nursing-assessments";
import sncrRouter from "../routes/sncr";
import { requireCeoInstance, requirePlatformOwner } from "../middleware/tenantContext.js";
import { requireCollaborator } from "../routes/collaborator.js";

type RouterLayer = { handle: unknown; route?: unknown };
type RouterWithStack = { stack: RouterLayer[] };

function middlewareFrom(router: unknown): unknown[] {
  return (router as RouterWithStack).stack
    .filter((layer) => !layer.route)
    .map((layer) => layer.handle);
}

function runPlatformOwnerGuard(context: {
  authenticated: boolean;
  isPlatformOwner: boolean;
}) {
  const req = { tenantContext: context } as unknown as Request;
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response;
  const next = vi.fn();
  requirePlatformOwner(req, res, next);
  return { res, next };
}

async function runCollaboratorGuardWithoutToken() {
  const req = { headers: {} } as unknown as Request;
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response;
  const next = vi.fn();
  requireCollaborator(req, res, next);
  await new Promise((resolve) => setImmediate(resolve));
  return { res, next };
}

describe("rotas administrativas externas", () => {
  it("protege Drive e Planilhas com sessão de colaborador e autoridade global", () => {
    const guards = [requireCollaborator, requirePlatformOwner];
    expect(middlewareFrom(adminDriveRouter)).toEqual(guards);
    expect(middlewareFrom(adminSheetsRouter)).toEqual(guards);
  });

  it("protege administração de planilhas e Slack antes da trava da instância", () => {
    const guards = [requireCollaborator, requirePlatformOwner, requireCeoInstance];
    expect(middlewareFrom(adminPlanilhaTempRouter)).toEqual(guards);
    expect(middlewareFrom(slackPadaxorRouter)).toEqual(guards);
  });

  it("protege empresas, agendas compartilhadas, métricas e prévia clínica", () => {
    const guards = [requireCollaborator, requirePlatformOwner];
    expect(middlewareFrom(empresasRouter)).toEqual(guards);
    expect(middlewareFrom(agendaCalendarsRouter)).toEqual(guards);
    expect(middlewareFrom(provaDeValorRouter)).toEqual(guards);
    expect(middlewareFrom(adminPreviewRouter)).toEqual(guards);
    expect(middlewareFrom(dominiosRouter)).toEqual(guards);
  });

  it("exige colaborador no Drive e limita o restante ao proprietário ou à clínica", () => {
    const guards = middlewareFrom(googleDriveRouter);
    expect(guards[0]).toBe(requireCollaborator);
    expect(guards).toHaveLength(2);
    expect(typeof guards[1]).toBe("function");
  });

  it("protege cartões clínicos e códigos de validação com autenticação nominal", () => {
    expect(middlewareFrom(taskCardsRouter)).toEqual([requireCollaborator]);
    expect(middlewareFrom(validationCodesRouter)).toEqual([requireCollaborator]);
  });

  it("protege a galeria de demonstração que pode enviar mensagens reais", () => {
    expect(middlewareFrom(demoGaleriaRouter)).toEqual([requireCollaborator, requirePlatformOwner]);
  });

  it("exige autoridade global para alterar catálogos clínicos compartilhados", () => {
    for (const router of [cadastrosRouter, cadastrosAtributosRouter, cadastrosSinapsesRouter]) {
      const guards = middlewareFrom(router);
      expect(guards).toHaveLength(1);
      expect(typeof guards[0]).toBe("function");
      const gate = guards[0] as (req: Request, res: Response, next: () => void) => void;
      const readNext = vi.fn();
      gate({ method: "GET" } as Request, {} as Response, readNext);
      expect(readNext).toHaveBeenCalledOnce();

      const writeRes = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      } as unknown as Response;
      gate({
        method: "POST",
        tenantContext: { authenticated: true, isPlatformOwner: false },
      } as unknown as Request, writeRes, vi.fn());
      expect(writeRes.status).toHaveBeenCalledWith(403);
    }
  });

  it("protege endereços por clínica e restringe painéis globais e emissão jurídica", () => {
    expect(middlewareFrom(clientServiceAddressesRouter)).toEqual([requireCollaborator]);
    const globalOwnerGuards = [requireCollaborator, requirePlatformOwner];
    expect(middlewareFrom(dashboardRouter)).toEqual(globalOwnerGuards);
    expect(middlewareFrom(cadernosJuridicosRouter)).toEqual(globalOwnerGuards);
  });

  it("protege a alteração dos catálogos e modelos clínicos compartilhados", () => {
    for (const router of [catalogOptionsRouter, documentTemplatesRouter]) {
      const guards = middlewareFrom(router);
      expect(guards).toHaveLength(1);
      const gate = guards[0] as (req: Request, res: Response, next: () => void) => void;
      const readNext = vi.fn();
      gate({ method: "GET" } as Request, {} as Response, readNext);
      expect(readNext).toHaveBeenCalledOnce();
    }
    const routes = (motorRouter as RouterWithStack).stack;
    const simulation = routes.find((layer) => (layer as any).route?.path === "/motor/craniotomia/simular");
    const weight = routes.find((layer) => (layer as any).route?.path === "/motor/axonio/:id/peso");
    expect(simulation).toBeDefined();
    expect(weight).toBeDefined();
    expect(middlewareFrom(motorRouter)).toEqual([requireCollaborator]);
    expect((simulation as any).route.stack.map((layer: RouterLayer) => layer.handle)).toEqual([expect.any(Function)]);
    expect((weight as any).route.stack.map((layer: RouterLayer) => layer.handle)).toEqual([requirePlatformOwner, expect.any(Function)]);
  });

  it("exige colaborador para treino e restringe os catálogos de treino ao proprietário", () => {
    expect(middlewareFrom(treinoRouter)).toEqual([requireCollaborator]);
    const routes = (treinoRouter as RouterWithStack).stack;
    for (const path of ["/treino/catalogo/exercicios", "/treino/protocolos"]) {
      const layer = routes.find((candidate) =>
        (candidate as any).route?.path === path &&
        (candidate as any).route?.methods?.post,
      );
      expect(layer).toBeDefined();
      expect((layer as any).route.stack.map((entry: RouterLayer) => entry.handle)).toEqual([requirePlatformOwner, expect.any(Function)]);
    }
  });

  it("protege edições da mensageria e diagnósticos que consultam provedores", () => {
    const catalogGuard = middlewareFrom(mensagensCatalogoRouter);
    expect(catalogGuard).toHaveLength(1);
    const protectedRoutes = (brandRouter as RouterWithStack).stack.filter((layer) =>
      ["/brand/email-test", "/brand/whatsapp-status"].includes((layer as any).route?.path),
    );
    expect(protectedRoutes).toHaveLength(2);
    for (const layer of protectedRoutes) {
      expect((layer as any).route.stack.map((entry: RouterLayer) => entry.handle))
        .toEqual([requireCollaborator, requirePlatformOwner, expect.any(Function)]);
    }
  });

  it("limita o envio de links de cadastro e foto à clínica do colaborador", () => {
    for (const [router, path] of [
      [clientRegistrationRouter, "/client-registration/send-link/:id"],
      [clientPhotoRouter, "/client-photo/send-link/:id"],
    ] as const) {
      const layer = (router as RouterWithStack).stack.find((candidate) =>
        (candidate as any).route?.path === path &&
        (candidate as any).route?.methods?.post,
      );
      expect(layer).toBeDefined();
      expect((layer as any).route.stack.map((entry: RouterLayer) => entry.handle)[0])
        .toBe(requireCollaborator);
    }
  });

  it("protege avaliações de enfermagem e limita os registros à clínica ativa", () => {
    expect(middlewareFrom(nursingAssessmentsRouter)).toEqual([requireCollaborator]);
  });

  it("protege faixas SNCR e quotas por profissional", () => {
    expect(middlewareFrom(sncrRouter)).toEqual([requireCollaborator]);
  });

  it("mantém público somente o áudio temporário e exige login nas demais rotas de avatar", async () => {
    const [guard] = middlewareFrom(avatarsRouter) as Array<
      (req: Request, res: Response, next: () => void) => void
    >;
    const publicNext = vi.fn();
    guard(
      { method: "GET", path: "/api/avatares/audio-temp/synthetic-key" } as unknown as Request,
      {} as Response,
      publicNext,
    );
    expect(publicNext).toHaveBeenCalledOnce();

    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    const protectedNext = vi.fn();
    guard(
      { method: "GET", path: "/api/avatares" , headers: {} } as unknown as Request,
      res,
      protectedNext,
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(res.status).toHaveBeenCalledWith(401);
    expect(protectedNext).not.toHaveBeenCalled();
  });

  it("nega pessoa sem sessão autenticada", () => {
    const { res, next } = runPlatformOwnerGuard({
      authenticated: false,
      isPlatformOwner: true,
    });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("recusa ausência de token nominal de colaborador com 401", async () => {
    const { res, next } = await runCollaboratorGuardWithoutToken();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("nega colaborador autenticado que não é proprietário da plataforma", () => {
    const { res, next } = runPlatformOwnerGuard({
      authenticated: true,
      isPlatformOwner: false,
    });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("permite somente proprietário da plataforma com sessão autenticada", () => {
    const { res, next } = runPlatformOwnerGuard({
      authenticated: true,
      isPlatformOwner: true,
    });
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
});
