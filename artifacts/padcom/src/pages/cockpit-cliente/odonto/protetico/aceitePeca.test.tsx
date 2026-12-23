import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AceitePeca } from "./secoes/AceitePeca";
import type { CasoProtetico } from "./proteticoApi";

const base = { id: 9, clienteRef: "Sintético", dente: "11", servico: "Lente", etapaOrdem: 2 } as unknown as CasoProtetico;
const html = (aceite: CasoProtetico["aceite"] | undefined, somenteLeitura = false) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><AceitePeca caso={{ ...base, aceite } as CasoProtetico} somenteLeitura={somenteLeitura} empresaRef={null} /></QueryClientProvider>);

describe("tela do aceite da peça", () => {
  it("etapa que não pede aceite (ou servidor antigo sem o campo): nada aparece", () => {
    expect(html(null)).toBe(""); expect(html(undefined)).toBe("");
  });
  it("pendente: avisa em palavras, mostra os dois botões com o texto exato e deixa Recusar desabilitado sem motivo", () => {
    const h = html("pendente");
    expect(h).toContain('data-estado="pendente"'); expect(h).toContain("o protético ainda não aceitou a peça");
    expect(h).toContain("Aceitar peça"); expect(h).toContain("Recusar peça"); expect(h).toContain("Para recusar, escreva o motivo.");
    expect(h).toMatch(/data-testid="recusar-peca"[^>]*disabled=""/); expect(h).not.toMatch(/data-testid="aceitar-peca"[^>]*disabled=""/);
    expect(h).toContain("CASO SINTÉTICO"); expect(h).toContain('data-testid="linha-unica"');
  });
  it("aceito: mostra o estado e lembra que recusa nova revoga", () => {
    const h = html("aceito"); expect(h).toContain('data-estado="aceito"'); expect(h).toContain("Uma recusa nova revoga o aceite");
  });
  it("somente leitura (prévia do CEO): os dois botões ficam desabilitados e o texto explica", () => {
    const h = html("pendente", true);
    expect(h).toMatch(/data-testid="aceitar-peca"[^>]*disabled=""/); expect(h).toMatch(/data-testid="recusar-peca"[^>]*disabled=""/);
  });
});
