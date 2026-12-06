import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { requireCollaborator } from "../routes/collaborator";
import { requirePlatformOwner } from "../middleware/tenantContext";
import { visibleIntegrationsForActor } from "../routes/integrations";
import integrationsRouter from "../routes/integrations";
import settingsRouter from "../routes/settings";
import assinaturasRouter from "../routes/assinaturas";

type RouteStack = {
  stack: Array<{
    route?: {
      path: string;
      methods?: Record<string, boolean>;
      stack: Array<{ handle: unknown }>;
    };
  }>;
};

function routeHandlers(
  router: unknown,
  path: string,
  method: string,
): unknown[] {
  const route = (router as RouteStack).stack.find(
    (layer) =>
      layer.route?.path === path &&
      layer.route.methods?.[method.toLowerCase()] === true,
  )?.route;
  if (!route) throw new Error(`Rota não encontrada: ${method} ${path}`);
  return route.stack.map((layer) => layer.handle);
}

describe("administração central da ZapSign", () => {
  it("restringe leitura e alteração da credencial legada ao proprietário", () => {
    const expected = [requireCollaborator, requirePlatformOwner, expect.any(Function)];
    expect(routeHandlers(settingsRouter, "/settings/esignature", "get")).toEqual(expected);
    expect(routeHandlers(settingsRouter, "/settings/esignature", "put")).toEqual(expected);
  });

  it("restringe as operações da integração ZapSign sem bloquear outras integrações", () => {
    const paths = [
      ["/integrations/:provider", "get"],
      ["/integrations/:provider/credentials", "put"],
      ["/integrations/:provider/reveal", "post"],
      ["/integrations/:provider/toggle", "post"],
      ["/integrations/:provider/custom", "post"],
      ["/integrations/:provider/custom/:slug", "delete"],
    ] as const;

    for (const [path, method] of paths) {
      const handlers = routeHandlers(integrationsRouter, path, method);
      expect(handlers[0]).toBe(requireCollaborator);
      expect(handlers).toHaveLength(3);

      const guard = handlers[1] as (
        req: Request,
        res: Response,
        next: () => void,
      ) => void;
      const next = vi.fn();
      const forbidden = {
        status: vi.fn().mockReturnThis(),
        json: vi.fn(),
      } as unknown as Response;
      guard(
        {
          params: { provider: "zapsign" },
          tenantContext: { authenticated: true, isPlatformOwner: false },
        } as unknown as Request,
        forbidden,
        next,
      );
      expect(forbidden.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();

      const unrelatedNext = vi.fn();
      guard(
        { params: { provider: "asaas" } } as unknown as Request,
        {} as Response,
        unrelatedNext,
      );
      expect(unrelatedNext).toHaveBeenCalledOnce();
    }
  });

  it("oculta ZapSign da lista genérica para clínicas e preserva outras integrações", () => {
    const rows = [
      { provider: "zapsign" },
      { provider: "asaas" },
      { provider: "telegram" },
    ];
    expect(visibleIntegrationsForActor(rows, false)).toEqual([
      { provider: "asaas" },
      { provider: "telegram" },
    ]);
    expect(visibleIntegrationsForActor(rows, true)).toEqual(rows);
  });

  it("protege alterações globais de ativação, modelos, cláusulas e fila de notificações", () => {
    const ownerOnly = [requireCollaborator, requirePlatformOwner, expect.any(Function)];
    expect(routeHandlers(assinaturasRouter, "/assinaturas/toggles", "put")).toEqual(ownerOnly);
    expect(routeHandlers(assinaturasRouter, "/assinaturas/clausulas", "post")).toEqual(ownerOnly);
    expect(routeHandlers(assinaturasRouter, "/assinaturas/clausulas/:codigo", "delete")).toEqual(ownerOnly);
    expect(routeHandlers(assinaturasRouter, "/assinaturas/templates", "post")).toEqual(ownerOnly);
    expect(routeHandlers(assinaturasRouter, "/assinaturas/processar-notificacoes", "post")).toEqual(ownerOnly);
  });
});
