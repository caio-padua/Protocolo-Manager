/**
 * CONSOLIDAÇÃO DA BASE — o separador de dentes do servidor agora é o MESMO núcleo geométrico (compileScan) do Estúdio Matrix (cópia literal do motor do DRESTEVES).
 * Regra permanente: STL REAL do cliente 1924 (exames 5 e 6, empresa 5). Dado sintético só aparece em testes de regra pura, rotulados "sintético isolado".
 * Determinístico = contas exatas (assinaturas, somas, triângulos, ids). Semântico = o que o texto de avisos afirma e NÃO afirma (lateralidade, raiz).
 * Saída privada (por dente, sem dado pessoal) em generated-artifacts/odonto-motor/ (fora do Git).
 */
import { describe, expect, it, beforeAll } from "vitest";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../lib/odonto/odonto-servico";
import { lerStlBinario, type MalhaLida } from "../lib/odonto/segmentacao-arcada";
import { lerArcadaReal, type ArcadaReal } from "../lib/odonto-ia/arcada-real";
import { separarDentes } from "../lib/odonto-ia/lente-real";
import { arcadaDoNomeDoArquivo, ID_DENTE_MOTOR, ID_DENTE_PINTURA, indicesDoDenteNoMapa, regiaoDoDenteMotor, separarArcadaMotor, type SeparacaoMotor } from "../lib/odonto-ia/separador-motor-dresteves";

const RAIZ = path.resolve(__dirname, "../../../..");
const MOTOR_LIB = path.join(RAIZ, "artifacts/padcom/src/motor-dresteves/lib");
const FONTE_LIB = path.join(RAIZ, "generated-artifacts/lovable-transferencia/src-tar/caio-padua-DRESTEVES-b396066/src/lib");
const SAIDA = path.join(RAIZ, "generated-artifacts/odonto-motor");
/** As 5 assinaturas dos módulos centrais (10 primeiros caracteres do hash Git), como estão no documento de transferência do DRESTEVES. */
const ASSINATURAS: Record<string, string> = { "arch-compiler.ts": "3cefdcf290", "tooth-reconstruction.ts": "d479605ea4", "arch-teeth.ts": "fe676abd27", "tooth-fill.ts": "352b3234d0", "tissue-projection.ts": "15634d8d78" };
const gitHash = (txt: string) => { const b = Buffer.from(txt, "utf8"); return createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest("hex"); };
const normalizar = (txt: string) => txt.replaceAll("@/motor-dresteves/", "@/");

const exec = (q: any) => db.execute(q) as any;
const EMPRESA = 5;
type Lido = { mal: MalhaLida; motor: SeparacaoMotor; antigo: ArcadaReal };
let sup: Lido | null = null, inf: Lido | null = null, temReal = false;
async function ler(exameId: number, arcada: "superior" | "inferior") {
  const f = await lerArquivoExame(exec, armazenamentoPadrao(), EMPRESA, exameId), mal = lerStlBinario(f.bytes);
  return { nome: f.nome, mal, motor: separarArcadaMotor(mal, arcada), antigo: lerArcadaReal(mal, arcada) };
}
beforeAll(async () => {
  try { sup = await ler(5, "superior"); inf = await ler(6, "inferior"); temReal = true; } catch (e) { temReal = false; console.warn("STL real indisponível:", String(e).slice(0, 160)); }
}, 280_000);

describe("determinístico: os 5 módulos centrais são o motor do DRESTEVES", () => {
  for (const [arquivo, assinatura] of Object.entries(ASSINATURAS)) {
    it(`${arquivo}: hash cru e hash só com o prefixo de importação normalizado`, () => {
      const copia = readFileSync(path.join(MOTOR_LIB, arquivo), "utf8"), cru = gitHash(copia), norm = gitHash(normalizar(copia));
      console.log(`ASSINATURA ${arquivo} cru=${cru.slice(0, 10)} normalizado=${norm.slice(0, 10)} esperado=${assinatura}`);
      expect(norm.slice(0, 10)).toBe(assinatura);
      if (existsSync(path.join(FONTE_LIB, arquivo))) expect(gitHash(readFileSync(path.join(FONTE_LIB, arquivo), "utf8")).slice(0, 10)).toBe(assinatura);
    });
  }
});

describe("determinístico (sintético isolado): regras puras", () => {
  it("ids: M<fdi> válido; 11/21/A<n> continuam válidos; FDI presumido solto (12, 13), M09, M59 e texto com sujeira são inválidos", () => {
    for (const ok of ["M11", "M18", "M48", "M35"]) { expect(ID_DENTE_MOTOR.test(ok)).toBe(true); expect(ID_DENTE_PINTURA.test(ok)).toBe(true); }
    for (const ok of ["11", "21", "A2", "A12"]) { expect(ID_DENTE_MOTOR.test(ok)).toBe(false); expect(ID_DENTE_PINTURA.test(ok)).toBe(true); }
    for (const ruim of ["12", "13", "M09", "M59", "M1", "M111", "m11", "M11;", "B3"]) expect(ID_DENTE_PINTURA.test(ruim)).toBe(false);
  });
  it("arcada pelo nome do arquivo: upper/lower/superior/inferior; ambíguo ou desconhecido = null (nunca chuta)", () => {
    expect(arcadaDoNomeDoArquivo("upper.stl")).toBe("superior"); expect(arcadaDoNomeDoArquivo("Lower.STL")).toBe("inferior");
    expect(arcadaDoNomeDoArquivo("scan_superior_v2.stl")).toBe("superior"); expect(arcadaDoNomeDoArquivo("scan-inferior.stl")).toBe("inferior");
    expect(arcadaDoNomeDoArquivo("upper_lower.stl")).toBeNull(); expect(arcadaDoNomeDoArquivo("mordida.stl")).toBeNull(); expect(arcadaDoNomeDoArquivo("uppercase.stl")).toBeNull();
  });
  it("malha vazia ou sem dentes não inventa dente: lança erro ou devolve zero dentes com a conta fechada", () => {
    const vazia: MalhaLida = { n: 0, pos: new Float32Array(0) };
    let r: SeparacaoMotor | null = null, erro: unknown = null; try { r = separarArcadaMotor(vazia, "superior"); } catch (e) { erro = e; }
    if (r) { expect(r.dentes).toHaveLength(0); expect(r.emDentes).toBe(0); } else expect(String(erro).length).toBeGreaterThan(0);
  });
  it("mapa gravado de outro STL (tamanho diferente) é recusado, nunca usado", () => {
    const mal: MalhaLida = { n: 3, pos: new Float32Array(27) };
    expect(() => regiaoDoDenteMotor(mal, new Uint8Array(5), ["M11"], "M11")).toThrow(/não é do STL lido/);
  });
});

describe("determinístico (REAL): o motor no STL da ficha 1924", () => {
  const casos = [["superior", () => sup, 15, 5] as const, ["inferior", () => inf, 16, 6] as const];
  for (const [arcada, get, esperados, exame] of casos) {
    it(`${arcada} (exame ${exame}): ${esperados} dentes, soma fecha, nenhum triângulo em dois dentes, ids M<fdi>, FDI nunca confirmado`, () => {
      if (!temReal) return; const x = get()!, m = x.motor;
      expect(m.dentes.length).toBe(esperados);
      expect(m.gengiva + m.semIdentificacao + m.emDentes + m.descartados).toBe(m.totalTriangulos);
      expect(m.totalTriangulos).toBe(x.mal.n);
      const vistos = new Set<number>(); let soma = 0;
      for (const d of m.dentes) { expect(ID_DENTE_MOTOR.test(d.id)).toBe(true); expect(d.fdiConfirmado).toBe(false); expect(d.raizMedida).toBe(false); soma += d.triangulos; for (const i of d.indicesTriangulos) { expect(vistos.has(i)).toBe(false); vistos.add(i); } }
      expect(soma).toBe(m.emDentes); expect(vistos.size).toBe(m.emDentes);
      const contados = m.dentePorTriangulo.reduce((s, v) => s + (v > 0 ? 1 : 0), 0); expect(contados).toBe(m.emDentes);
      expect(m.lateralidade).toBe("nao_confirmada");
    });
  }
  it("o mapa por triângulo devolve exatamente os índices de cada dente (ida e volta)", () => {
    if (!temReal) return; const m = sup!.motor;
    for (const d of m.dentes) expect(indicesDoDenteNoMapa(m.dentePorTriangulo, m.idPorIndice, d.id)).toEqual(d.indicesTriangulos);
    expect(indicesDoDenteNoMapa(m.dentePorTriangulo, m.idPorIndice, "M99")).toBeNull();
  });
  it("determinismo: rodar de novo dá o MESMO mapa byte a byte", () => {
    if (!temReal) return; const outra = separarArcadaMotor(sup!.mal, "superior");
    expect(createHash("sha256").update(outra.dentePorTriangulo).digest("hex")).toBe(createHash("sha256").update(sup!.motor.dentePorTriangulo).digest("hex"));
  });
  it("região de dente do motor: tem triângulos e mapa de outro tamanho é recusado", () => {
    if (!temReal) return; const m = sup!.motor, id = m.dentes[Math.floor(m.dentes.length / 2)]!.id;
    const r = regiaoDoDenteMotor(sup!.mal, m.dentePorTriangulo, m.idPorIndice, id); expect(r).not.toBeNull(); expect(r!.tris.length).toBe(m.dentes.find((d) => d.id === id)!.triangulos);
    expect(() => regiaoDoDenteMotor(sup!.mal, new Uint8Array(10), m.idPorIndice, id)).toThrow();
  });
});

describe("semântico: o que o texto do motor afirma e NÃO afirma", () => {
  it("avisos dizem que lateralidade não é confirmada e que a raiz é inferida; nenhum dente vem como confirmado", () => {
    if (!temReal) return;
    for (const x of [sup!, inf!]) {
      const t = x.motor.avisos.join(" | ");
      expect(t).toMatch(/lateralidade[\s\S]*não[\s\S]*confirmad/i); expect(t).toMatch(/raiz inferida/i); expect(t).toMatch(/não prova anatomia correta/i);
      expect(t).not.toMatch(/lateralidade (foi )?confirmada|(?<!não é )raiz medida|dente confirmado|aprovad[oa] clinicamente/i);
      for (const d of x.motor.dentes) { expect(d.origemFdi).toMatch(/não confirmado/); expect(d.fdiConfirmado).toBe(false); }
    }
  });
});

describe("REAL: motor x separador antigo, por dente, e as pendências (tabela privada fora do Git)", () => {
  it("compara dente a dente, mede a fronteira 11/21 e registra dente 35, posição 28, triângulos sem identificação", () => {
    if (!temReal) return;
    const chaveTri = (t: Array<[number, number, number]>) => t.map((v) => v.map((x) => Math.round(x * 1000)).join(",")).sort().join("|");
    const linhas: unknown[] = [], resumo: Record<string, unknown> = {};
    for (const [nome, x] of [["superior", sup!], ["inferior", inf!]] as const) {
      const antigos = x.antigo.dentes.filter((d) => d.origem === "automatica" && d.indicesTriangulos);
      for (const d of x.motor.dentes) {
        const a = new Set(d.indicesTriangulos); let melhor: { id: string; j: number } | null = null;
        for (const o of antigos) { let c = 0; for (const i of o.indicesTriangulos!) if (a.has(i)) c++; const j = c / (a.size + o.indicesTriangulos!.length - c || 1); if (!melhor || j > melhor.j) melhor = { id: o.id, j: Math.round(j * 1e4) / 1e4 }; }
        linhas.push({ arcada: nome, id: d.id, fdiProvisorio: d.fdiProvisorio, fdiConfirmado: false, triangulos: d.triangulos, volumeMm3: d.volumeMm3, raizInferidaMm: d.raizMm, raizMedida: false, solidoFechado: d.solidoFechado, bordasAbertas: d.bordasAbertas, assentoImplante: d.assentoImplante, separadorAntigoMaisParecido: melhor?.id ?? null, jaccardComAntigo: melhor?.j ?? null });
      }
      resumo[nome] = { totalTriangulos: x.motor.totalTriangulos, gengiva: x.motor.gengiva, semIdentificacao: x.motor.semIdentificacao, semIdentificacaoPct: Math.round((x.motor.semIdentificacao / x.motor.totalTriangulos) * 1000) / 10, emDentes: x.motor.emDentes, dentesMotor: x.motor.dentes.length, dentesSeparadorAntigo: antigos.length, naoSeparadosAntigo: x.antigo.naoSeparados.length, ausentesFdiMotor: x.motor.ausentesFdi, auditoria: x.motor.auditoria, segundos: x.motor.segundos, fdiPresentes: x.motor.dentes.map((d) => d.fdiProvisorio) };
    }
    // fronteira 11/21: o corte manual humano (coordenadas) contra o dente 11 e 21 do motor (superior), por coordenada de triângulo
    const man = separarDentes(sup!.mal), m11 = sup!.motor.dentes.find((d) => d.fdiProvisorio === 11), m21 = sup!.motor.dentes.find((d) => d.fdiProvisorio === 21);
    const fronteira: Record<string, unknown> = { motorTem11: !!m11, motorTem21: !!m21, manual11: man[11].tris.length, manual21: man[21].tris.length, motor11: m11?.triangulos ?? null, motor21: m21?.triangulos ?? null };
    if (m11 && m21) {
      const p = sup!.mal.pos, tri = (i: number) => [[p[i * 9]!, p[i * 9 + 1]!, p[i * 9 + 2]!], [p[i * 9 + 3]!, p[i * 9 + 4]!, p[i * 9 + 5]!], [p[i * 9 + 6]!, p[i * 9 + 7]!, p[i * 9 + 8]!]] as Array<[number, number, number]>;
      const cx = (idx: number[]) => { let s = 0; for (const i of idx) s += (p[i * 9]! + p[i * 9 + 3]! + p[i * 9 + 6]!) / 3; return Math.round((s / idx.length) * 100) / 100; };
      const cxMan = (tris: Array<[number, number, number]>[]) => Math.round((tris.reduce((s, t) => s + (t[0]![0] + t[1]![0] + t[2]![0]) / 3, 0) / tris.length) * 100) / 100;
      Object.assign(fronteira, { centroXMotor11: cx(m11.indicesTriangulos), centroXMotor21: cx(m21.indicesTriangulos), centroXManual11: cxMan(man[11].tris), centroXManual21: cxMan(man[21].tris) });
      for (const [rotM, ms] of [["11", m11], ["21", m21]] as const) for (const [rotH, mm] of [["11", man[11]], ["21", man[21]]] as const) { const k = new Set(ms.indicesTriangulos.map((i) => chaveTri(tri(i)))); let c = 0; for (const t of mm.tris) if (k.has(chaveTri(t))) c++; fronteira[`jaccardMotor${rotM}_manual${rotH}`] = Math.round((c / (k.size + mm.tris.length - c || 1)) * 1e4) / 1e4; }
    }
    const pend = { dente35Inferior: inf!.motor.dentes.some((d) => d.fdiProvisorio === 35) ? "presente no motor" : "ausente no motor", posicao28Superior: sup!.motor.ausentesFdi.includes(28) || !sup!.motor.dentes.some((d) => d.fdiProvisorio === 28) ? "ausente no motor" : "presente no motor", fronteira11_21: fronteira, lateralidade: "não confirmada (só humano confirma)" };
    mkdirSync(SAIDA, { recursive: true });
    writeFileSync(path.join(SAIDA, "tabela-dentes-privada.json"), JSON.stringify({ aviso: "PRIVADO: não commitar; sem nome nem documento do cliente", geradoEm: new Date().toISOString(), resumo, pendencias: pend, dentes: linhas }, null, 2));
    console.log("RESUMO", JSON.stringify(resumo)); console.log("PENDENCIAS", JSON.stringify(pend));
    expect(linhas.length).toBe(31);
  });
});
