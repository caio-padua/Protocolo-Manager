import { describe, it, expect } from "vitest";
import { pendenciasRps, textoAssinaturaRps, xmlPedidoRps, type RpsEntrada } from "../lib/nfse-sp";

const base: RpsEntrada = {
  inscricaoPrestador: "12345678", cnpjPrestador: "69.410.873/0001-79", serie: "A", numero: 7, dataEmissao: "2026-12-03",
  valorCentavos: 500, codigoServico: "05762", aliquota: 0.02, issRetido: false,
  tomadorDocumento: "123.456.789-09", tomadorNome: "Cliente Teste & Cia", tomadorEmail: null, discriminacao: "Teste <protocolo>",
};
describe("NFS-e São Paulo, fase 1", () => {
  it("texto de assinatura tem 86 caracteres e valor em centavos", () => {
    const t = textoAssinaturaRps(base);
    expect(t).toHaveLength(86);
    expect(t.slice(0, 8)).toBe("12345678");
    expect(t.slice(25, 33)).toBe("20261203");
    expect(t.slice(36, 51)).toBe("000000000000500");
  });
  it("sem CCM aponta pendência e não deixa passar", () => {
    expect(pendenciasRps({ ...base, inscricaoPrestador: "" })).toContain("Inscrição municipal (CCM) do prestador não preenchida.");
    expect(pendenciasRps(base)).toEqual([]);
  });
  it("XML escapa caracteres especiais", () => {
    const x = xmlPedidoRps(base, "ASSIN");
    expect(x).toContain("Cliente Teste &amp; Cia");
    expect(x).toContain("Teste &lt;protocolo&gt;");
    expect(x).toContain("<ValorServicos>5.00</ValorServicos>");
  });
});
