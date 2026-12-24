import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AceitePeca } from "./secoes/AceitePeca";
import { chaveAceite, registrarAceitePeca, type CasoProtetico, type SituacaoAceite } from "./proteticoApi";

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

// ---------- PX-ODONTO-08 (E1): uma linha por dente ----------
const hash = (c: string) => c.repeat(64);
const situacao = (extra: Partial<SituacaoAceite> = {}): SituacaoAceite => ({
  etapaExigeAceite: true, etapa: "Ajuste e aprovação", aceito: false, pendente: true, porPeca: true, vinculado: true, clinicaNome: "Clínica Aurora (sintética)", ordemRef: "OS-2026-0001",
  pecas: [
    { fdi: 11, versao: 1, sha256: hash("a"), hashCurto: "aaaaaaaaaaaa", estado: "pendente", valido: false, dependeDe: [21] },
    { fdi: 21, versao: 2, sha256: hash("b"), hashCurto: "bbbbbbbbbbbb", estado: "obsoleto", valido: false, dependeDe: [11] },
    { fdi: 12, versao: 1, sha256: hash("c"), hashCurto: "cccccccccccc", estado: "aceito", valido: true, dependeDe: [] },
  ], ...extra,
});
const htmlComPecas = (s: SituacaoAceite, somenteLeitura = false) => {
  const qc = new QueryClient(); qc.setQueryData(chaveAceite(null, 9), s);
  return renderToStaticMarkup(<QueryClientProvider client={qc}><AceitePeca caso={{ ...base, aceite: "pendente" } as CasoProtetico} somenteLeitura={somenteLeitura} empresaRef={null} /></QueryClientProvider>);
};

describe("aceite por dente (E1)", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("mostra uma linha por dente com versão, início do hash, situação em palavras e os botões com o texto exato", () => {
    const h = htmlComPecas(situacao());
    expect(h).toContain('data-testid="pecas-por-dente"'); expect(h).toContain("ordem OS-2026-0001"); expect(h).toContain("Clínica Aurora (sintética)");
    for (const f of [11, 21, 12]) { expect(h).toContain(`data-testid="peca-dente-${f}"`); expect(h).toContain(`Aceitar dente ${f}`); expect(h).toContain(`Recusar dente ${f}`); }
    expect(h).toContain("aaaaaaaaaaaa"); expect(h).toContain("v2"); expect(h).toContain("depende de 21");
    expect(h).toMatch(/data-testid="peca-dente-11"[^>]*data-estado="pendente"/); expect(h).toMatch(/data-testid="peca-dente-21"[^>]*data-estado="obsoleto"/); expect(h).toMatch(/data-testid="peca-dente-12"[^>]*data-estado="aceito"/);
    expect(h).toContain("Obsoleto: chegou versão nova, aceite de novo"); expect(h).toContain("Aceito nesta versão e neste arquivo");
    expect(h).toContain("1 de 3 dentes aceitos na versão ativa.");
  });
  it("etapa por dente: os botões gerais somem e o aviso explica; Recusar dente fica desabilitado sem motivo", () => {
    const h = htmlComPecas(situacao());
    expect(h).not.toContain('data-testid="aceitar-peca"'); expect(h).not.toContain('data-testid="recusar-peca"'); expect(h).toContain('data-testid="aceite-por-dente-aviso"');
    expect(h).toMatch(/data-testid="recusar-dente-11"[^>]*disabled=""/); expect(h).not.toMatch(/data-testid="aceitar-dente-11"[^>]*disabled=""/);
  });
  it("etapa que não é por dente: a tabela informa, mas os botões gerais continuam", () => {
    const h = htmlComPecas(situacao({ porPeca: false }));
    expect(h).toContain('data-por-peca="nao"'); expect(h).toContain('data-testid="aceitar-peca"'); expect(h).not.toContain('data-testid="aceite-por-dente-aviso"');
  });
  it("sem peças vinculadas (ordem antiga): nenhuma tabela, comportamento de antes", () => {
    const h = htmlComPecas(situacao({ vinculado: false, porPeca: false, pecas: [] }));
    expect(h).not.toContain('data-testid="pecas-por-dente"'); expect(h).toContain('data-testid="aceitar-peca"');
  });
  it("somente leitura (prévia do CEO): os botões por dente ficam desabilitados", () => {
    const h = htmlComPecas(situacao(), true);
    for (const f of [11, 21, 12]) { expect(h).toMatch(new RegExp(`data-testid="aceitar-dente-${f}"[^>]*disabled=""`)); expect(h).toMatch(new RegExp(`data-testid="recusar-dente-${f}"[^>]*disabled=""`)); }
  });
  it("o pedido de aceite leva dente, versão e hash exatamente como mostrados; sem eles segue o formato antigo", async () => {
    const chamadas: Array<{ url: string; corpo: any }> = [];
    vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => { chamadas.push({ url, corpo: JSON.parse(init.body ?? "{}") }); return { ok: true, json: async () => ({}) }; });
    await registrarAceitePeca(9, { decisao: "aceita", caso: { a: 1 }, fdi: 11, versao: 2, sha256: hash("a") });
    await registrarAceitePeca(9, { decisao: "recusada", nota: "Margem fina", fdi: 21, versao: 3, sha256: hash("b") });
    await registrarAceitePeca(9, { decisao: "aceita", caso: { a: 1 } });
    expect(chamadas.map((c) => c.url)).toEqual(["/api/protetico/casos/9/aceite", "/api/protetico/casos/9/aceite", "/api/protetico/casos/9/aceite"]);
    expect(chamadas[0]!.corpo).toMatchObject({ decisao: "aceita", fdi: 11, versao: 2, sha256: hash("a") });
    expect(chamadas[1]!.corpo).toMatchObject({ decisao: "recusada", nota: "Margem fina", fdi: 21, versao: 3, sha256: hash("b") });
    expect(chamadas[2]!.corpo).not.toHaveProperty("fdi");
  });
});
