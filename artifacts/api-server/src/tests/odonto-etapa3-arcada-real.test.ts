/**
 * ETAPA 3 — Construir na arcada real. Regra permanente: o trabalho roda no STL e nas fotos REAIS do cliente 1924 (banco de desenvolvimento + armazenamento).
 * Dado sintético aparece SOMENTE nos testes unitários isolados (rotulados "sintético isolado").
 * Determinístico = números e regras exatas. Semântico = texto enviado à IA e texto de motivos, sem alucinar.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { lerArquivoExame } from "../lib/odonto/odonto-servico";
import { formatoDaImagem, GRUPOS_FOTOS } from "../lib/odonto/fotos-clinicas";
import { lerStlBinario } from "../lib/odonto/segmentacao-arcada";
import { ID_DENTE, ID_DENTE_QUALQUER_ARCADA, lerArcadaReal, LARGURA_MAX_UM_DENTE_MM, LARGURA_MIN_UM_DENTE_MM, type ArcadaReal } from "../lib/odonto-ia/arcada-real";
import { analisarPixels, lerFotosDentesGengiva, medirFotosSemVista, VISTAS_DENTES_GENGIVA, VISTAS_NA_PALETA, type FotosReais, type FotoLida } from "../lib/odonto-ia/fotos-reais";
import { validarReceita } from "../lib/odonto-ia/lente-real";
import { CORES_PINTURA, promptPintura, TEXTO_REFERENCIA_REAL } from "../lib/odonto-ia/pintura-ia";
import { malhaDeTriangulos, medirDenteReal } from "../../etapa3-arcada-real/regua-dente-real";

const exec = (q: any) => db.execute(q) as any;
const EMPRESA = 5, CLIENTE = 1924, EXAME_STL = 5;
let arc: ArcadaReal, inf: ArcadaReal, semVista: FotoLida[], fotos: FotosReais, receitas: Record<string, unknown> | undefined, temReal = false;
beforeAll(async () => {
  try {
    const mal = lerStlBinario((await lerArquivoExame(exec, armazenamentoPadrao(), EMPRESA, EXAME_STL)).bytes);
    arc = lerArcadaReal(mal);
    inf = lerArcadaReal(lerStlBinario((await lerArquivoExame(exec, armazenamentoPadrao(), EMPRESA, 6)).bytes), "inferior");
    semVista = await medirFotosSemVista(exec, armazenamentoPadrao(), EMPRESA, CLIENTE);
    fotos = await lerFotosDentesGengiva(exec, armazenamentoPadrao(), EMPRESA, CLIENTE);
    receitas = (await exec(sql`SELECT medidas FROM odonto_estudos_reais WHERE client_id = ${CLIENTE} AND estado = 'consolidado' ORDER BY data_estudo DESC, numero DESC LIMIT 1`)).rows[0]?.medidas?.receitas;
    temReal = true;
  } catch { temReal = false; }
}, 120_000);

describe("determinístico (sintético isolado): regras puras", () => {
  it("identificador de dente: só 11, 21 ou A<n>; FDI numérico presumido (12, 13) é inválido", () => {
    for (const ok of ["11", "21", "A2", "A12"]) expect(ID_DENTE.test(ok)).toBe(true);
    for (const ruim of ["12", "13", "A", "A123", "a2", "11 ", "A2;"]) expect(ID_DENTE.test(ruim)).toBe(false);
  });
  it("classificação de pixels: gengiva rosada e esmalte claro são contados; fundo não", () => {
    const w = 10, h = 10, px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { const esq = i % w < 5, c = esq ? [0xEF, 0xE4, 0xCF] : [0xD4, 0x68, 0x7A]; px.set([c[0]!, c[1]!, c[2]!, 255], i * 4); }
    const r = analisarPixels(px, w, h);
    expect(r.pixelsEsmalte).toBeGreaterThan(0); expect(r.pixelsGengivaPerto).toBeGreaterThan(0);
    const vazio = analisarPixels(new Uint8Array(w * h * 4).fill(0), w, h);
    expect(vazio.pixelsEsmalte).toBe(0); expect(vazio.pixelsGengivaPerto).toBe(0);
  });
  it("soldagem de vértices não perde triângulo (os índices da face interna continuam valendo)", () => {
    const tri: any = [[[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0], [0, 1, 0]]];
    const m = malhaDeTriangulos(tri); expect(m.triangulos.length).toBe(6); expect(m.vertices.length / 3).toBe(4);
  });
  it("sem receita gravada: os quatro medidores ficam NAO_MEDIDO, com motivo, e nenhum é ENCAIXA", () => {
    const reg: any = { fdi: 0, tris: [], labiais: [], zMin: 0, zMax: 1, yFrente: 0 };
    const r = medirDenteReal("A9", reg, null, "");
    expect(r.temLente).toBe(false); expect(r.status).toBe("NAO_MEDIDO");
    expect(r.medidores.map((m) => m.nome)).toEqual(["FOLGA", "ENTRADA", "BERCO", "BORDA"]);
    for (const m of r.medidores) { expect(m.status).toBe("NAO_MEDIDO"); expect(m.motivo.length).toBeGreaterThan(3); expect(m.numero).toBeNull(); }
  });
});

describe.runIf(true)("determinístico (REAL): STL da ficha 1924", () => {
  it("o STL real foi lido (235.075 triângulos) e a arcada saiu do arquivo, não de lista fixa", () => {
    if (!temReal) throw new Error("banco/armazenamento de desenvolvimento indisponível: teste real NÃO executado");
    expect(arc.seg.dente.length).toBe(235075);
    expect(arc.dentes.length).toBeGreaterThan(2);
  });
  it("saiu do limite fixo [11, 21]: há dentes automáticos além dos dois manuais", () => {
    const auto = arc.dentes.filter((d) => d.origem === "automatica"), man = arc.dentes.filter((d) => d.origem === "manual");
    expect(man.map((d) => d.id).sort()).toEqual(["11", "21"]);
    expect(auto.length).toBeGreaterThanOrEqual(5);
    expect(arc.dentes.length).toBe(man.length + auto.length);
  });
  it("nenhum grupo largo (dentes unidos) ou incerto é tratado como um dente; todos aparecem em naoSeparados com motivo", () => {
    for (const d of arc.dentes.filter((x) => x.origem === "automatica")) { expect(d.larguraMm).toBeLessThanOrEqual(LARGURA_MAX_UM_DENTE_MM); expect(d.fdiConfirmado).toBe(false); }
    expect(arc.naoSeparados.length).toBeGreaterThanOrEqual(1);
    for (const n of arc.naoSeparados) expect(n.motivo.length).toBeGreaterThan(10);
    expect(arc.naoSeparados.some((n) => n.larguraMm > LARGURA_MAX_UM_DENTE_MM)).toBe(true);
  });
  it("isolamento: nenhum triângulo pertence a dois dentes automáticos", () => {
    const visto = new Set<number>(); let dup = 0;
    for (const d of arc.dentes) for (const i of d.indicesTriangulos ?? []) { if (visto.has(i)) dup++; visto.add(i); }
    expect(dup).toBe(0);
  });
});

describe.runIf(true)("determinístico (REAL): ARCADA INFERIOR (lower.stl, exame 6) — as duas arcadas entram", () => {
  it("regra de ids: B<n> vale para a arcada inferior; o id antigo do contrato superior continua recusando B", () => {
    for (const ok of ["11", "21", "A2", "B1", "B12"]) expect(ID_DENTE_QUALQUER_ARCADA.test(ok)).toBe(true);
    for (const ruim of ["B", "B123", "b1", "C1", "37"]) expect(ID_DENTE_QUALQUER_ARCADA.test(ruim)).toBe(false);
    expect(ID_DENTE.test("B1")).toBe(false);
  });
  it("o STL inferior real (170.106 triângulos) é separado: vários dentes, todos com largura de um dente, sem FDI confirmado", () => {
    if (!temReal) throw new Error("banco/armazenamento de desenvolvimento indisponível: teste real NÃO executado");
    expect(inf.seg.dente.length).toBe(170106); expect(inf.seg.valida).toBe(true);
    expect(inf.dentes.length).toBeGreaterThanOrEqual(8);
    for (const d of inf.dentes) { expect(d.id).toMatch(/^B\d{1,2}$/); expect(d.origem).toBe("automatica"); expect(d.fdiConfirmado).toBe(false); expect(d.larguraMm).toBeGreaterThanOrEqual(LARGURA_MIN_UM_DENTE_MM); expect(d.larguraMm).toBeLessThanOrEqual(LARGURA_MAX_UM_DENTE_MM); expect(d.regiao.tris.length).toBeGreaterThan(1000); }
  });
  it("pedaço de dente (largura abaixo do mínimo) e grupo incerto ficam em naoSeparados com motivo, nunca como dente", () => {
    expect(inf.naoSeparados.length).toBeGreaterThanOrEqual(1);
    for (const n of inf.naoSeparados) expect(n.motivo.length).toBeGreaterThan(10);
    expect(inf.naoSeparados.some((n) => n.larguraMm < LARGURA_MIN_UM_DENTE_MM)).toBe(true);
    expect(inf.dentes.some((d) => inf.naoSeparados.some((n) => n.id === d.id))).toBe(false);
  });
  it("isolamento: nenhum triângulo pertence a dois dentes da arcada inferior", () => {
    const visto = new Set<number>(); let dup = 0;
    for (const d of inf.dentes) for (const i of d.indicesTriangulos ?? []) { if (visto.has(i)) dup++; visto.add(i); }
    expect(dup).toBe(0);
  });
  it("as duas arcadas somam dentes distintos (ids sem repetição) e a arcada inferior não tem corte manual 11/21", () => {
    const ids = [...arc.dentes, ...inf.dentes].map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(16);
    expect(inf.dentes.some((d) => d.origem === "manual")).toBe(false);
  });
  it("dente inferior sem receita: NAO_MEDIDO nos quatro medidores, nenhuma lente inventada", () => {
    const b = inf.dentes[0]!;
    expect(receitas?.[b.id]).toBeUndefined();
    const r = medirDenteReal(b.id, b.regiao, null, "");
    expect(r.temLente).toBe(false); expect(r.medidores.every((m) => m.status === "NAO_MEDIDO" && m.numero === null)).toBe(true);
  });
});

describe.runIf(true)("determinístico (REAL): fotos extras gravadas (pacote WhatsApp de 19/12/2026)", () => {
  it("as 27 fotos estão no cliente 1924 com bytes distintos (SHA-256 único) e legíveis no armazenamento", async () => {
    if (!temReal) throw new Error("teste real NÃO executado");
    const q = (await exec(sql`SELECT id, sha256, storage_path, subtipo FROM odonto_exames WHERE empresa_id = ${EMPRESA} AND client_id = ${CLIENTE} AND categoria = 'photo' AND id BETWEEN 69 AND 95 ORDER BY id`)).rows as any[];
    expect(q.length).toBe(27);
    expect(new Set(q.map((r) => r.sha256)).size).toBe(27); expect(new Set(q.map((r) => r.storage_path)).size).toBe(27);
    for (const r of q) expect(formatoDaImagem(await armazenamentoPadrao().ler(r.storage_path))).toBe("jpg");
  }, 120_000);
  it("classificação por leitura visual: 19 aplicadas (vista do catálogo), 8 ficam sem vista em revisão humana; nenhuma vista fora do catálogo", async () => {
    const q = (await exec(sql`SELECT x.id, x.subtipo, p.estado, p.vista_proposta, p.confianca, p.ambigua, p.evidencia, p.recibo->>'metodo' AS metodo FROM odonto_exames x JOIN odonto_fotos_propostas_vista p ON p.exame_id = x.id WHERE x.empresa_id = ${EMPRESA} AND x.client_id = ${CLIENTE} AND x.id BETWEEN 69 AND 95 ORDER BY x.id`)).rows as any[];
    expect(q.length).toBe(27);
    const catalogo = GRUPOS_FOTOS.flatMap((g) => g.vistas.map((v) => v.id));
    const aplicadas = q.filter((r) => r.estado === "aplicada_automatica"), revisao = q.filter((r) => r.estado === "revisao_humana");
    expect(aplicadas.length).toBe(19); expect(revisao.length).toBe(8);
    for (const r of aplicadas) { expect(r.subtipo).toBe(r.vista_proposta); expect(catalogo).toContain(r.subtipo); expect(r.confianca).toBeGreaterThanOrEqual(80); expect(r.ambigua).toBe(false); }
    for (const r of revisao) expect(r.subtipo).toBeNull();
    for (const r of q) { expect(r.metodo).toBe("leitura visual direta"); expect(String(r.evidencia).length).toBeGreaterThan(20); }
  });
  it("foto sem vista NUNCA entra na paleta: a paleta continua sendo só das 3 fotos com vista confirmada", () => {
    expect(fotos.paleta!.fotosUsadas).toBe(3);
    expect(fotos.fotos.every((f) => VISTAS_DENTES_GENGIVA.includes(f.vista))).toBe(true);
    expect(semVista.every((f) => !f.naPaleta)).toBe(true);
  });
});

describe.runIf(true)("determinístico (REAL): fotos do grupo Dentes e gengiva", () => {
  it("lê as fotos com vista confirmada, por caminho; a foto sem vista NÃO é lida", () => {
    if (!temReal) throw new Error("teste real NÃO executado");
    // 3 lateral-direita (exames 10, 12, 13) + 6 frontal-oclusao classificadas por leitura visual (88, 87, 89, 90, 91, 93); a 95 ficou em revisão humana
    expect(fotos.fotos.length).toBe(9); expect(fotos.lidas).toBe(9); expect(fotos.naoLidas).toBe(0);
    expect(new Set(fotos.fotos.map((f) => f.caminho)).size).toBe(9);
    expect(fotos.fotos.filter((f) => f.naPaleta).map((f) => f.exameId)).toEqual([10, 12, 13]);
    for (const f of fotos.fotos.filter((x) => x.vista === "frontal-oclusao")) { expect(f.naPaleta).toBe(false); expect(f.motivoForaPaleta).toMatch(/lábio/); expect(VISTAS_NA_PALETA).not.toContain(f.vista); }
    expect(fotos.semVistaNaoUsadas).toContain(11); expect(fotos.semVistaNaoUsadas.length).toBe(9); // 11 (antiga) + as 8 em revisão humana
    for (const f of fotos.fotos) { expect(VISTAS_DENTES_GENGIVA).toContain(f.vista); expect(f.sha256).toMatch(/^[0-9a-f]{64}$/); expect(f.largura).toBeGreaterThan(500); expect(f.pixelsEsmalte).toBeGreaterThan(0); }
  });
  it("a paleta nasce das fotos reais e difere do padrão fixo do código", () => {
    expect(fotos.paleta).not.toBeNull();
    expect(fotos.paleta!.fotosUsadas).toBe(3);
    expect(fotos.paleta!.gumColor).toMatch(/^#[0-9A-F]{6}$/); expect(fotos.paleta!.toothColor).toMatch(/^#[0-9A-F]{6}$/);
    expect(fotos.paleta!.gumColor).not.toBe(CORES_PINTURA.gumColor);
    expect(fotos.paleta!.aviso).toMatch(/lábio/); expect(fotos.paleta!.aviso).toMatch(/alinhadas/);
  });
});

describe.runIf(true)("determinístico (REAL): régua no dente real (ponte 2B)", () => {
  const dente = (id: string) => arc.dentes.find((d) => d.id === id)!;
  const rec = (id: string) => { const v = validarReceita(receitas?.[id]); return v.ok ? v.receita : null; };
  it("dente 21 com receita gravada: FOLGA, ENTRADA e BERCO calculam; BORDA = NAO_MEDIDO por fronteira ausente; nada é verde sem cálculo", () => {
    if (!temReal) throw new Error("teste real NÃO executado");
    const r = medirDenteReal("21", dente("21").regiao, rec("21"), "");
    expect(r.temLente).toBe(true);
    const por = Object.fromEntries(r.medidores.map((m) => [m.nome, m]));
    for (const n of ["FOLGA", "ENTRADA", "BERCO"]) { expect(por[n]!.numero).not.toBeNull(); expect(por[n]!.status).not.toBe("NAO_MEDIDO"); }
    expect(por.BORDA!.status).toBe("NAO_MEDIDO"); expect(por.BORDA!.motivo).toBe("fronteira_ausente"); expect(por.BORDA!.numero).toBeNull();
    expect(r.status).not.toBe("ENCAIXA");
    expect(r.declaracoes.join(" ")).toMatch(/por construção/);
  }, 120_000);
  it("dente automático sem receita: NAO_MEDIDO nos quatro, nenhuma lente inventada", () => {
    const a = arc.dentes.find((d) => d.origem === "automatica")!;
    expect(rec(a.id)).toBeNull();
    const r = medirDenteReal(a.id, a.regiao, rec(a.id), "");
    expect(r.temLente).toBe(false); expect(r.medidores.every((m) => m.status === "NAO_MEDIDO" && m.numero === null)).toBe(true);
  });
});

describe("semântico: o texto enviado à IA e os motivos não alucinam", () => {
  it("sem fotos de referência, o texto é o mesmo de antes (não menciona fotografias reais)", () => {
    const t = promptPintura("frente");
    expect(t).not.toContain("REAL clinical photographs"); expect(t).toContain("Do not remove or add any tooth.");
  });
  it("com fotos de referência: usa só como tom e textura; proíbe copiar enquadramento, dedos, lábios, pele e dente inventado", () => {
    const t = promptPintura("frente", "", { gumColor: "#E89B90", gumName: "real gingival tone", toothColor: "#DDD0C6", toothName: "real enamel tone" }, true);
    expect(t).toContain(TEXTO_REFERENCIA_REAL.trim());
    for (const palavra of ["ONLY as reference", "never copy their framing", "fingers", "lips", "skin", "never add any tooth", "NOT aligned"]) expect(t).toContain(palavra);
    expect(t).toContain("#E89B90"); expect(t).toContain("#DDD0C6"); expect(t).not.toContain(CORES_PINTURA.gumColor);
  });
  it("o motivo do grupo não separado diz a verdade (vários dentes unidos) e o FDI automático nunca é dado como confirmado", () => {
    if (!temReal) throw new Error("teste real NÃO executado");
    expect(arc.naoSeparados.some((n) => /vários dentes unidos|incerto/.test(n.motivo))).toBe(true);
    expect(arc.avisos.join(" ")).toMatch(/provisório e não confirmado/);
  });
  it("o texto da evidência diz a verdade: foto de nuca ou sem vista no catálogo fica indefinida e a evidência explica; lado anatômico traz o aviso de espelhamento", async () => {
    const q = (await exec(sql`SELECT exame_id, vista_proposta, evidencia FROM odonto_fotos_propostas_vista WHERE exame_id BETWEEN 69 AND 95`)).rows as any[];
    const por = new Map(q.map((r) => [Number(r.exame_id), r]));
    for (const id of [76, 77, 78, 82]) { expect(por.get(id).vista_proposta).toBe("indefinida"); expect(por.get(id).evidencia).toMatch(/não existe vista do catálogo|não é perfil/); }
    for (const id of [70, 73, 81, 83, 86]) expect(por.get(id).evidencia).toMatch(/espelhou/);
  });
  it("as fotos extras (sem vista) são declaradas como não usadas, e o texto do motivo diz que a vista não foi confirmada", () => {
    if (!temReal) throw new Error("teste real NÃO executado");
    expect(semVista.every((f) => f.vista === "sem vista confirmada")).toBe(true);
  });
  it("a foto sem vista é declarada como não usada, não lida nem classificada por palpite", () => {
    if (!temReal) throw new Error("teste real NÃO executado");
    expect(fotos.fotos.some((f) => f.exameId === 11)).toBe(false);
    expect(fotos.semVistaNaoUsadas).toContain(11);
  });
});
