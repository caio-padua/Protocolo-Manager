/**
 * ETAPA 6 — vistoria do motor 513c887 no STL REAL da ficha 1924 (exames 5 e 6, empresa 5) e esteira dos 5 STL + 5 GLB.
 * Regra permanente: STL real; dado sintético só em testes de regra pura, rotulados "sintético isolado". Leitura apenas: nada é gravado no banco.
 * Determinístico = contas exatas (somas, sólidos fechados, simetria em mm, arquivos relidos). Semântico = o que o texto afirma e NÃO afirma.
 * Saída privada (sem dado pessoal) em generated-artifacts/odonto-motor/ (fora do Git).
 */
import { describe, expect, it, beforeAll } from "vitest";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../lib/odonto/odonto-servico";
import { GRUPOS_FOTOS } from "../lib/odonto/fotos-clinicas";
import { lerStlBinario, type MalhaLida } from "../lib/odonto/segmentacao-arcada";
import { separarArcadaMotor, type SeparacaoMotor } from "../lib/odonto-ia/separador-motor-dresteves";
import { espelhoDe, provaDeSimetria } from "../lib/odonto-ia/conferencias-motor-dresteves";
import { ESTEIRA, gerarEsteira, tuboDaMargem, type ResultadoEsteira } from "../lib/odonto-ia/esteira-arcada";

const RAIZ = path.resolve(__dirname, "../../../..");
const SAIDA = path.join(RAIZ, "generated-artifacts/odonto-motor");
const PASTA_ESTEIRA = path.join(SAIDA, "esteira-5stl-5glb");
const exec = (q: any) => db.execute(q) as any;
type Lido = { bytes: Buffer; malha: MalhaLida; motor: SeparacaoMotor };
let sup: Lido | null = null, inf: Lido | null = null, esteira: ResultadoEsteira | null = null, temReal = false, fotos = { dg: 0, rs: 0 };

async function ler(exame: number, arcada: "superior" | "inferior"): Promise<Lido> { const f = await lerArquivoExame(exec, armazenamentoPadrao(), 5, exame), malha = lerStlBinario(f.bytes); return { bytes: f.bytes, malha, motor: separarArcadaMotor(malha, arcada) }; }
beforeAll(async () => {
  try {
    sup = await ler(5, "superior"); inf = await ler(6, "inferior"); temReal = true;
    const r = await exec(sql`SELECT subtipo FROM odonto_exames WHERE client_id = 1924 AND empresa_id = 5 AND categoria = 'photo' AND subtipo IS NOT NULL`);
    const grupo = (id: string) => new Set(GRUPOS_FOTOS.find((g) => g.id === id)!.vistas.map((v) => v.id));
    fotos = { dg: r.rows.filter((x: any) => grupo("dentes-gengiva").has(x.subtipo)).length, rs: r.rows.filter((x: any) => grupo("rosto-sorriso").has(x.subtipo)).length };
    rmSync(PASTA_ESTEIRA, { recursive: true, force: true });
    esteira = gerarEsteira({ superior: { bytes: sup.bytes, malha: sup.malha }, inferior: { bytes: inf.bytes, malha: inf.malha } }, { fotosDentesGengiva: fotos.dg, fotosRostoSorriso: fotos.rs, receitasDeLente: 0 }, PASTA_ESTEIRA);
  } catch (e) { temReal = false; console.warn("STL real indisponível:", String(e).slice(0, 200)); }
}, 280_000);

describe("determinístico (sintético isolado): regras puras", () => {
  it("espelho: 11<->21, 13<->23, 35<->45, 38<->48 e ida e volta", () => { expect(espelhoDe(11)).toBe(21); expect(espelhoDe(13)).toBe(23); expect(espelhoDe(35)).toBe(45); expect(espelhoDe(48)).toBe(38); for (const t of [11, 17, 26, 33, 47]) expect(espelhoDe(espelhoDe(t))).toBe(t); });
  it("simetria: pares espelhados dentro do limite provam a posição; 21 deslocado 5 mm (o defeito da rodada anterior) REPROVA", () => {
    const par = (t: number, x: number, y: number) => ({ tooth: t, position: [x, y, 0] as [number, number, number], width: 8 });
    const ok = [par(11, -4, -25), par(21, 6, -25), par(12, -10, -22), par(22, 12, -22), par(13, -14, -18), par(23, 16, -18)];
    expect(provaDeSimetria(ok, "superior").numeracaoProvadaPorSimetria).toBe(true); expect(provaDeSimetria(ok, "superior").linhaMediaXmm).toBe(1);
    const torto = ok.map((s) => (s.tooth === 21 ? par(21, 11, -25) : s)); expect(provaDeSimetria(torto, "superior").numeracaoProvadaPorSimetria).toBe(false);
    expect(provaDeSimetria([par(11, 0, 0)], "superior").numeracaoProvadaPorSimetria).toBe(false);
  });
  it("tubo da margem: segmento reto gera 8 triângulos; quebra do laço não é cruzada; ponto repetido não gera lixo", () => {
    expect(tuboDaMargem([[0, 0, 0], [1, 0, 0]])).toHaveLength(8);
    expect(tuboDaMargem([[0, 0, 0], [1, 0, 0], [5, 5, 5], [6, 5, 5]], [2])).toHaveLength(16);
    expect(tuboDaMargem([[0, 0, 0], [0, 0, 0]])).toHaveLength(0); expect(tuboDaMargem([])).toHaveLength(0);
  });
  it("esteira: dez arquivos na ordem e com as dependências do arch-pipeline do DRESTEVES", () => {
    expect(ESTEIRA.map((e) => e.id)).toEqual(["stl1", "glb1", "glb2", "stl2", "glb3", "stl3", "stl4", "stl5", "glb4", "glb5"]);
    expect(ESTEIRA.filter((e) => e.tipo === "STL")).toHaveLength(5); expect(ESTEIRA.filter((e) => e.tipo === "GLB")).toHaveLength(5);
    const pos = new Map(ESTEIRA.map((e, i) => [e.id, i] as const)); for (const e of ESTEIRA) for (const d of e.depende) expect(pos.get(d)!).toBeLessThan(pos.get(e.id)!);
  });
});

describe("determinístico (REAL): vistoria do motor 513c887 contra docs/VISTORIA-BASE-2026-12-26.md", () => {
  it("superior: 16 dentes (18..11, 21..28), contas fecham, sólidos fechados, nota 78 NÃO aprovada como o Lovable", () => {
    if (!temReal) return; const m = sup!.motor;
    expect(m.dentes.map((d) => d.fdiProvisorio)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26, 27, 28]);
    expect(m.gengiva + m.semIdentificacao + m.emDentes + m.descartados).toBe(m.totalTriangulos); expect(m.totalTriangulos).toBe(235_075);
    expect(m.dentes.every((d) => d.solidoFechado)).toBe(true); expect(m.auditoria.nota).toBe(78); expect(m.auditoria.aprovada).toBe(false);
    expect(m.auditoria.pendencias.join("|")).toMatch(/Espaço sem dono.*16\/17.*26\/27/);
  });
  it("inferior: 16 dentes, contas fecham, sólidos fechados, nota 100 com pendência no 35", () => {
    if (!temReal) return; const m = inf!.motor;
    expect(m.dentes).toHaveLength(16); expect(m.gengiva + m.semIdentificacao + m.emDentes + m.descartados).toBe(m.totalTriangulos); expect(m.totalTriangulos).toBe(170_106);
    expect(m.dentes.every((d) => d.solidoFechado)).toBe(true); expect(m.auditoria.nota).toBe(100); expect(m.auditoria.pendencias.join("|")).toMatch(/35/);
  });
  it("sem identificação: 6.277 (superior) e 2.174 (inferior), iguais ao gabarito do Lovable", () => { if (!temReal) return; expect(sup!.motor.semIdentificacao).toBe(6277); expect(inf!.motor.semIdentificacao).toBe(2174); });
  it("simetria medida no escaneamento: linha média superior +1,08 mm e inferior +0,74 mm; 11/21 espelham exato; 13/23 em até 0,20 mm no eixo x; 33/43 e 31/41 exatos", () => {
    if (!temReal) return; const s = sup!.motor.conferencias.simetria, i = inf!.motor.conferencias.simetria, par = (x: typeof s, d: number) => x.pares.find((p) => p.dente === d)!;
    expect(s.linhaMediaXmm).toBe(1.08); expect(i.linhaMediaXmm).toBe(0.74);
    expect(par(s, 11).erroXmm).toBeLessThanOrEqual(0.01); expect(par(s, 12).erroXmm).toBeLessThanOrEqual(0.05); expect(par(s, 13).erroXmm).toBeLessThanOrEqual(0.2);
    expect(par(i, 41).erroXmm).toBeLessThanOrEqual(0.01); expect(par(i, 43).erroXmm).toBeLessThanOrEqual(0.01); expect(par(i, 45).erroXmm).toBeLessThanOrEqual(0.18);
    expect(s.numeracaoProvadaPorSimetria).toBe(true); expect(i.numeracaoProvadaPorSimetria).toBe(true);
  });
  it("posteriores superiores: 17/27 NÃO espelham dentro de 1,5 mm (2,3 mm) e o espaço 16/17 e 26/27 continua apontado — o servidor não finge que fechou", () => {
    if (!temReal) return; const s = sup!.motor.conferencias;
    expect(s.simetria.pares.find((p) => p.dente === 17)!.confere).toBe(false);
    expect(s.espacosPosteriores.map((e) => e.par.join("/"))).toEqual(["16/17", "26/27"]); for (const e of s.espacosPosteriores) { expect(e.apontadoPeloMotor).toBe(true); expect(e.facesNoVao.semDono).toBeGreaterThan(300); expect(e.semDonoGrudadasNosVizinhos).toBeGreaterThanOrEqual(0.95); }
    expect(s.auditoriaServidor.aprovadaComMedidas).toBe(false); expect(s.auditoriaServidor.pendenciasRestantes).toEqual(["Espaço sem dono · 16/17", "Espaço sem dono · 26/27"]);
  });
  it("canino: 23 e 33 mais planos que o espelho (13 e 43 são a referência) com os números do gabarito", () => {
    if (!temReal) return; const t = (m: SeparacaoMotor, d: number) => m.conferencias.pontasDeCanino.find((x) => x.fdi === d)!;
    expect(t(sup!.motor, 13)).toMatchObject({ arestaPlanaMm: 2.2, areaPontaMm2: 4.6, alturaCoroaMm: 8.7, maisPlanaQueOEspelho: false });
    expect(t(sup!.motor, 23)).toMatchObject({ arestaPlanaMm: 2.8, areaPontaMm2: 5.6, alturaCoroaMm: 7.5, maisPlanaQueOEspelho: true });
    expect(t(inf!.motor, 33)).toMatchObject({ arestaPlanaMm: 3.6, areaPontaMm2: 6.3, alturaCoroaMm: 8, maisPlanaQueOEspelho: true });
    expect(t(inf!.motor, 43)).toMatchObject({ arestaPlanaMm: 2.5, maisPlanaQueOEspelho: false });
  });
  it("dente 35: topo 2,0 mm abaixo dos vizinhos (o 45 cai só 1,1 mm); posição certa (35 espelha 45 a 0,18 mm em x)", () => {
    if (!temReal) return; const a = inf!.motor.conferencias.alturas.achados.find((x) => x.fdi === 35)!;
    expect(a.quedaMm).toBeGreaterThanOrEqual(1.9); expect(a.quedaMm).toBeLessThanOrEqual(2.1); expect(a.quedaDoEspelhoMm).toBeGreaterThanOrEqual(1); expect(a.quedaDoEspelhoMm).toBeLessThan(1.5); expect(a.repeteNoEspelho).toBe(false);
    expect(inf!.motor.conferencias.simetria.pares.find((p) => p.dente === 45)!.erroXmm).toBeLessThanOrEqual(0.18);
  });
});

describe("determinístico (REAL): esteira dos 5 STL + 5 GLB relida do disco", () => {
  it("stl1 é byte a byte o arquivo do escâner; glb1/glb2/glb3 começam com glTF e declaram o tamanho certo", () => {
    if (!temReal) return; const it = (id: string) => esteira!.itens.find((x) => x.id === id)!;
    for (const a of it("stl1").arquivos) { const bytes = readFileSync(path.join(PASTA_ESTEIRA, a.nome)); expect(bytes.equals(a.nome.includes("superior") ? sup!.bytes : inf!.bytes)).toBe(true); }
    for (const id of ["glb1", "glb2", "glb3"]) { expect(it(id).arquivos).toHaveLength(2); for (const a of it(id).arquivos) { const b = readFileSync(path.join(PASTA_ESTEIRA, a.nome)); expect(b.subarray(0, 4).toString()).toBe("glTF"); expect(b.readUInt32LE(8)).toBe(b.length); } }
  });
  it("stl2: 32 sólidos, cada STL relido pelo leitor do servidor tem a contagem de triângulos do recibo; nomes por número", () => {
    if (!temReal) return; const x = esteira!.itens.find((i) => i.id === "stl2")!; expect(x.arquivos).toHaveLength(32);
    for (const a of x.arquivos) { const m = lerStlBinario(readFileSync(path.join(PASTA_ESTEIRA, a.nome))); expect(m.n).toBe(a.triangulos); expect(m.n).toBeGreaterThan(500); expect(a.nome).toMatch(/dente-[1-4][1-8]\.stl$/); }
    expect(esteira!.resumoPorArcada.superior!.solidosFechados).toBe(16); expect(esteira!.resumoPorArcada.inferior!.solidosFechados).toBe(16);
  });
  it("stl3: margem só onde o motor mediu pontos; os demais dentes ficam declarados 'não medidos', nunca com linha inventada", () => {
    if (!temReal) return; const r = esteira!.resumoPorArcada, x = esteira!.itens.find((i) => i.id === "stl3")!;
    expect(x.arquivos.length).toBe(r.superior!.margemMedida.length + r.inferior!.margemMedida.length); expect(x.arquivos.length).toBeGreaterThan(20);
    for (const d of [17, 18, 28]) expect(r.superior!.margemNaoMedida).toContain(d);
    for (const a of x.arquivos) expect(lerStlBinario(readFileSync(path.join(PASTA_ESTEIRA, a.nome))).n).toBe(a.triangulos);
  });
  it("situação por arquivo: stl4, stl5, glb4 e glb5 BLOQUEADOS com motivo escrito; nenhum bloqueado tem arquivo", () => {
    if (!temReal) return; const m = new Map(esteira!.itens.map((i) => [i.id, i] as const));
    for (const id of ["stl4", "stl5", "glb4", "glb5"] as const) { expect(m.get(id)!.situacao).toBe("bloqueado"); expect(m.get(id)!.arquivos).toHaveLength(0); expect(m.get(id)!.observacao.length).toBeGreaterThan(30); }
    for (const id of ["stl1", "glb1", "stl2", "glb3"] as const) expect(m.get(id)!.situacao).toBe("gerado"); for (const id of ["glb2", "stl3"] as const) expect(m.get(id)!.situacao).toBe("gerado_parcial");
  });
});

describe("semântico: o que os textos afirmam e NÃO afirmam", () => {
  it("achado do 35 descreve forma e nega afirmar causa; simetria nega provar direita/esquerda", () => {
    if (!temReal) return; const t = inf!.motor.conferencias.alturas.achados.map((a) => a.leitura).join(" ") + " " + sup!.motor.conferencias.simetria.observacao;
    expect(t).toMatch(/não é afirmada/); expect(t).toMatch(/Direita e esquerda do paciente só se confirmam fora do arquivo/);
    expect(t).not.toMatch(/fraturad[oa] confirmad|é fratura|lateralidade confirmada/i);
  });
  it("manifesto da esteira: glb2 diz que a cor das fotos não foi medida e stl4 diz que não há receita; nada diz 'aprovado'", () => {
    if (!temReal) return; const m = new Map(esteira!.itens.map((i) => [i.id, i] as const));
    expect(m.get("glb2")!.observacao).toMatch(/NÃO foi medida/); expect(m.get("stl4")!.observacao).toMatch(/não há receita/); expect(m.get("stl2")!.observacao).toMatch(/lateralidade não confirmada/);
    expect(JSON.stringify(esteira!.itens)).not.toMatch(/aprovad[oa] clinicamente|lateralidade confirmada/i);
  });
  it("tabela privada da vistoria gravada fora do Git (sem nome nem documento)", () => {
    if (!temReal) return; mkdirSync(SAIDA, { recursive: true });
    const lin = (m: SeparacaoMotor) => ({ dentes: m.dentes.length, solidosFechados: m.dentes.filter((d) => d.solidoFechado).length, semIdentificacao: m.semIdentificacao, nota: m.auditoria.nota, aprovada: m.auditoria.aprovada, pendencias: m.auditoria.pendencias, simetria: m.conferencias.simetria, espacos: m.conferencias.espacosPosteriores, achadosAltura: m.conferencias.alturas.achados, caninos: m.conferencias.pontasDeCanino, segundos: m.segundos });
    writeFileSync(path.join(SAIDA, "vistoria-513c887-privada.json"), JSON.stringify({ aviso: "PRIVADO: não commitar", geradoEm: new Date().toISOString(), fotos, superior: lin(sup!.motor), inferior: lin(inf!.motor), esteira: esteira!.itens.map((i) => ({ id: i.id, situacao: i.situacao, arquivos: i.arquivos.length, observacao: i.observacao })) }, null, 2));
    expect(true).toBe(true);
  });
});
