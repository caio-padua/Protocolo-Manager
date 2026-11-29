import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import adminDriveRouter from "../routes/admin-drive";
import adminSheetsRouter from "../routes/admin-sheets";
import { requirePlatformOwner } from "../middleware/tenantContext.js";
import { requireCollaborator } from "../routes/collaborator.js";

type RouterLayer = { handle: unknown; route?: unknown };
type RouterWithStack = { stack: RouterLayer[] };

function middlewareFrom(router: unknown): unknown[] {
  return (router as RouterWithStack).stack
    .filter((layer) => !layer.route)
    .slice(0, 2)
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

describe("rotas administrativas externas", () => {
  it("protege Drive e Planilhas com sessão de colaborador e autoridade global", () => {
    const guards = [requireCollaborator, requirePlatformOwner];
    expect(middlewareFrom(adminDriveRouter)).toEqual(guards);
    expect(middlewareFrom(adminSheetsRouter)).toEqual(guards);
  });

  it("nega pessoa sem sessão autenticada", () => {
    const { res, next } = runPlatformOwnerGuard({
      authenticated: false,
      isPlatformOwner: true,
    });
    expect(res.status).toHaveBeenCalledWith(403);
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
