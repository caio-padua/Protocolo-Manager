import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Execute the actual emission handler, without authorizing any real delivery.
const source = readFileSync(new URL("./detail.tsx", import.meta.url), "utf8");
const file = ts.createSourceFile("detail.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let handler = "";
function visit(node: ts.Node) {
  if (ts.isJsxAttribute(node) && node.name.getText(file) === "onClick" &&
      node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression) {
    const text = node.initializer.expression.getText(file);
    if (text.includes("/emit-document")) handler = text;
  }
  ts.forEachChild(node, visit);
}
visit(file);

async function emit(body: Record<string, unknown>, ok = true) {
  expect(handler).not.toBe("");
  const toast = vi.fn();
  const refetch = vi.fn();
  const setEmitirLoading = vi.fn();
  const fetch = vi.fn().mockResolvedValue({ ok, json: async () => body });
  const js = ts.transpileModule(`const run = ${handler.replaceAll("import.meta.env.BASE_URL", '"/"')}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const run = new Function("fetch", "toast", "refetch", "setEmitirLoading", "setEmitirConfirm", "getCollabToken", "id",
    `${js}; return run;`)(fetch, toast, refetch, setEmitirLoading, vi.fn(), () => "synthetic", 123);
  await run();
  return { toast, refetch, setEmitirLoading, fetch };
}

describe("protocol emission warning", () => {
  it.each([true, false])("guides registration without blocking, Drive uploaded=%s", async driveUploaded => {
    const result = await emit({ emailSent: false, emailError: "Cliente sem e-mail cadastrado.", driveUploaded });
    expect(result.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: "E-mail não enviado — falta cadastrar o endereço",
      description: expect.stringContaining("Cadastre o e-mail no cadastro do cliente"),
      variant: "warning",
    }));
    expect(result.toast.mock.calls[0][0].description).toContain(driveUploaded
      ? "Protocolo salvo no Drive." : "O arquivo no Drive também não foi confirmado.");
    expect(result.refetch).toHaveBeenCalledOnce();
    expect(result.setEmitirLoading).toHaveBeenLastCalledWith(false);
    expect(result.fetch).toHaveBeenCalledOnce();
  });

  it("retains other delivery failure reasons and RASP FAP warning", async () => {
    const { toast } = await emit({ emailSent: false, emailError: "Gmail indisponível.", rasFapGenerated: false });
    expect(toast.mock.calls[0][0].description).toBe("Gmail indisponível. O RASP FAP também não foi gerado.");
    expect(toast.mock.calls[0][0].description).not.toContain("Cadastre");
  });

  it("keeps the successful emission result", async () => {
    const { toast } = await emit({ emailSent: true, driveUploaded: true, message: "Concluído." });
    expect(toast).toHaveBeenCalledWith({ title: "Protocolo emitido!", description: "Concluído." });
  });

  it("does not misreport an unsuccessful request as missing registration", async () => {
    const { toast, refetch } = await emit({ error: "Sessão expirada" }, false);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Erro ao emitir", variant: "destructive" }));
    expect(refetch).not.toHaveBeenCalled();
  });
});
