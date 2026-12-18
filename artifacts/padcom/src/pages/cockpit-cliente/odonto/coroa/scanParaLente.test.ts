// Passo 1 da jornada Coroa: scan sintético -> compileScan -> JawScan -> loadDesignedLens -> prepareReview -> bytes -> releitura independente.
// Depende dos GLB de atlas do armazenamento privado (PAXMIND_ATLAS_DIR). Sem eles os testes aparecem como PULADOS, nunca como PASS.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { fonteDeModelo } from "@/motor-dresteves/components/odontogram/anatomy-assets";
import { BASE_REFORM } from "@/motor-dresteves/lib/veneer-reform";
import { gerarArcadaSintetica, malhaDaArcada } from "../prototipo/arcadaSintetica";
import { relerPeca, sha256Hex } from "../atlas/stl4";
import { compilarScan, geometriaDoScan, lenteDoDente } from "./scanParaLente";

const DIR = process.env["PAXMIND_ATLAS_DIR"];
const tem = DIR !== undefined && existsSync(`${DIR}/tooth-11.glb`);
if (tem) fonteDeModelo.bytes = async (id) => { try { return Uint8Array.from(await readFile(`${DIR}/tooth-${id}.glb`)).buffer; } catch { return null; } };
const arc = gerarArcadaSintetica();
const sup = malhaDaArcada(arc, "superior");

describe("adaptador do scan (sem atlas)", () => {
  it("rejeita triângulos incompatíveis e preserva a contagem de triângulos fonte", () => {
    expect(() => geometriaDoScan(new Float32Array(10))).toThrow(/9 números/);
    const sc = compilarScan(sup, "upper"); expect(sc.trianguloscFonte).toBe(3652); expect(sc.scan.geometry.getAttribute("position").count).toBe(3652 * 3);
    expect([...sc.compilacao.solids.keys()]).toEqual(expect.arrayContaining([11, 12, 13, 21, 22, 23]));
    expect(sc.scan.inspections!.size).toBe(sc.compilacao.solids.size);
  });
  it("dente sem lente possível (18 não reconstruído no scan sintético) é recusado com motivo, nunca inventado", async () => {
    const sc = compilarScan(sup, "upper"); const r = await lenteDoDente(sc, 18, 0.5); expect(r.ok).toBe(false);
  });
});
describe.skipIf(!tem)("scan -> lente -> STL por dente (com atlas)", () => {
  it("dente 11: bytes reais, releitura independente, hash estável, e o bloqueio do original é respeitado", async () => {
    const sc = compilarScan(sup, "upper"); const r = await lenteDoDente(sc, 11, 0.5);
    expect(r.ok).toBe(true); if (!r.ok) return;
    const rel = relerPeca(r.stl); console.log("FDI 11", JSON.stringify({ bytes: r.stl.length, tri: rel.triangulos, caixaMm: rel.caixaMm.map((x) => +x.toFixed(2)), volumeMm3: +rel.auditoria.volumeMm3.toFixed(2), arestasInc: rel.auditoria.arestasInconsistentes, abertas: rel.auditoria.arestasAbertas, autoInt: rel.autoInterseccoes, bloqueioMotor: r.bloqueio, coberturaCompleta: r.coberturaCompleta, cabecalho: rel.cabecalho }));
    expect(rel.cabecalho).toContain("FDI 11"); expect(rel.cabecalho).toContain("mm");
    expect(rel.auditoria.orientacaoExterna).toBe(true); expect(rel.auditoria.triangulosDegenerados).toBe(0); expect(typeof rel.autoInterseccoes).toBe("number");
    // a releitura independente concorda com o motor: se o motor bloqueou por autointerseção, a releitura também vê interseções
    if (r.bloqueio?.includes("Autointerseção")) expect(rel.autoInterseccoes).not.toBe(0);
    const r2 = await lenteDoDente(compilarScan(sup, "upper"), 11, 0.5); expect(r2.ok && (await sha256Hex(r2.stl))).toBe(await sha256Hex(r.stl)); // determinístico
  }, 180000);
  it("espessura diferente muda os bytes e o volume; outro dente gera peça distinta", async () => {
    const sc = compilarScan(sup, "upper"); const a = await lenteDoDente(sc, 11, 0.5), b = await lenteDoDente(sc, 11, 0.7), c = await lenteDoDente(sc, 21, 0.5);
    if (!a.ok || !b.ok || !c.ok) throw new Error("lente ausente");
    expect(await sha256Hex(a.stl)).not.toBe(await sha256Hex(b.stl)); expect(await sha256Hex(a.stl)).not.toBe(await sha256Hex(c.stl));
    expect(relerPeca(b.stl).auditoria.volumeMm3).toBeGreaterThan(relerPeca(a.stl).auditoria.volumeMm3);
  }, 180000);
  it("múltiplos dentes superiores e inferiores: relatório por dente (ok, bloqueio, cobertura)", async () => {
    const out: string[] = [];
    for (const [arcada, jaw, lista] of [["superior", "upper", [11, 12, 13, 21, 22, 23]], ["inferior", "lower", [31, 32, 41, 42]]] as const) {
      const sc = compilarScan(malhaDaArcada(arc, arcada), jaw);
      for (const f of lista) { const r = await lenteDoDente(sc, f, 0.5); out.push(r.ok ? `${f}: STL ${r.stl.length} B | motor: ${r.bloqueio ?? "liberado"} | cobertura completa: ${String(r.coberturaCompleta)} | releitura: ${relerPeca(r.stl).motivos.join("; ") || "íntegra"}` : `${f}: SEM LENTE (${r.motivo})`); }
    }
    console.log("MULTIPLOS\n" + out.join("\n")); expect(out.length).toBe(10);
  }, 280000);
  it("modo do original: com BASE_REFORM o STL de estudo nunca é marcado como liberado quando há bloqueio", async () => {
    const r = await lenteDoDente(compilarScan(sup, "upper"), 12, 0.5, BASE_REFORM); expect(r.ok).toBe(true);
    if (r.ok && r.bloqueio !== null) expect(r.digest).toBe("");
  }, 180000);
});
