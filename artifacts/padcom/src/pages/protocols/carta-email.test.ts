import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Execute the actual "Enviar Carta" handler from detail.tsx without touching real endpoints.
const source = readFileSync(new URL("./detail.tsx", import.meta.url), "utf8");
const file = ts.createSourceFile("detail.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

let handler = "";
let buttonJsx = "";

function visit(node: ts.Node) {
  if (ts.isJsxElement(node)) {
    const opening = node.openingElement;
    if (opening.tagName.getText(file) === "Button") {
      for (const prop of opening.attributes.properties) {
        if (
          ts.isJsxAttribute(prop) &&
          prop.name.getText(file) === "onClick" &&
          prop.initializer &&
          ts.isJsxExpression(prop.initializer) &&
          prop.initializer.expression
        ) {
          const text = prop.initializer.expression.getText(file);
          if (text.includes("/carta-email")) {
            handler = text;
            buttonJsx = node.getText(file);
          }
        }
      }
    }
  }
  ts.forEachChild(node, visit);
}
visit(file);

async function triggerEnviarCarta(
  fetchMock: ReturnType<typeof vi.fn>,
  token: string | null = "synthetic-collab-token",
) {
  expect(handler).not.toBe("");
  const toast = vi.fn();
  const setCartaEmailLoading = vi.fn();
  const js = ts.transpileModule(
    `const run = ${handler.replaceAll("import.meta.env.BASE_URL", '"/"')}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
  ).outputText;
  const run = new Function(
    "fetch",
    "toast",
    "setCartaEmailLoading",
    "getCollabToken",
    "id",
    `${js}; return run;`,
  )(fetchMock, toast, setCartaEmailLoading, () => token, 55);
  await run();
  return { toast, setCartaEmailLoading, fetchMock };
}

describe("botão Enviar Carta — tratamento de erro e spinner", () => {
  it("exibe 'Cliente sem e-mail cadastrado' no toast e desliga o spinner quando o backend retorna 422", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ sent: false, error: "Cliente sem e-mail cadastrado" }),
    });

    const { toast, setCartaEmailLoading } = await triggerEnviarCarta(fetchMock);

    expect(fetchMock).toHaveBeenCalledWith("/api/protocols/55/carta-email", {
      method: "POST",
      headers: { Authorization: "Bearer synthetic-collab-token" },
    });
    expect(toast).toHaveBeenCalledWith({
      title: "Erro ao enviar carta",
      description: "Cliente sem e-mail cadastrado",
      variant: "destructive",
    });
    expect(setCartaEmailLoading.mock.calls).toEqual([[true], [false]]);
  });

  it("não trava o spinner quando a resposta de erro não é JSON válido", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });

    const { toast, setCartaEmailLoading } = await triggerEnviarCarta(fetchMock);

    expect(toast).toHaveBeenCalledWith({
      title: "Erro ao enviar carta",
      description: "Erro ao enviar Carta de Tratamento",
      variant: "destructive",
    });
    expect(setCartaEmailLoading.mock.calls).toEqual([[true], [false]]);
  });

  it("não trava o spinner quando ocorre falha de rede", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("Falha de conexão"));

    const { toast, setCartaEmailLoading } = await triggerEnviarCarta(fetchMock);

    expect(toast).toHaveBeenCalledWith({
      title: "Erro ao enviar carta",
      description: "Falha de conexão",
      variant: "destructive",
    });
    expect(setCartaEmailLoading.mock.calls).toEqual([[true], [false]]);
  });

  it("exibe toast de sucesso com o destino e desliga o spinner quando o envio funciona", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ sent: true, email: "paciente@exemplo.com" }),
    });

    const { toast, setCartaEmailLoading } = await triggerEnviarCarta(fetchMock);

    expect(toast).toHaveBeenCalledWith({
      title: "Carta enviada!",
      description: "PDF enviado para paciente@exemplo.com.",
    });
    expect(setCartaEmailLoading.mock.calls).toEqual([[true], [false]]);
  });

  it("liga disabled e o spinner Loader2 diretamente ao estado cartaEmailLoading", () => {
    expect(buttonJsx).toContain("disabled={cartaEmailLoading}");
    expect(buttonJsx).toContain("cartaEmailLoading ? <Loader2");
    expect(buttonJsx).toContain('cartaEmailLoading ? "Enviando..." : "Enviar Carta"');
  });
});
