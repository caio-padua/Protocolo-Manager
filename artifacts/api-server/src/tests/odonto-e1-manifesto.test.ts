import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { aplicarEloE1 } from "./helpers/protetico-e1";
import { caixa, glbMinimo, hexaedro, stlAscii, stlBinario, type Tri, type V3 } from "./helpers/stl-sintetico";
import { criarRotasProtetico } from "../routes/protetico";
import { criarRotasOdonto } from "../routes/odonto";
import { registrarExame, registrarResultado3d, type ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";
import { MAX_TRIANGULOS_MEDIDA, medirMargem, triangulosDoStl } from "../lib/odonto/espessura-stl";
import { lerGlb } from "../lib/odonto/glb-leitura";
import type { PapelIA, Provedor } from "../lib/odonto-ia/contratos";

/**
 * PX-ODONTO-08 (E1), item 4: manifesto único versionado (4 STL, 2 GLB, 3 papéis) calculado no servidor.
 * Banco PostgreSQL descartável, armazenamento em memória, 100% sintético (caso Anderson, dentes 11 e 21, duas clínicas, um laboratório vinculado).
 * Os "provedores de IA" são DUBLÊS de teste, identificados como tal. Nenhuma rede, nenhum custo, nenhum dado clínico real.
 */
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const canon = (v: unknown): string => (v === null || typeof v !== "object" ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canon).join(",")}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`);

// ---------- peças geométricas de verdade conhecida ----------
const ARCADA = caixa([0, 0, 0], [60, 40, 15]);
const ESTUDO = caixa([10, 10, 2], [20, 15, 8]);
const PROJETO = caixa([25, 15, 3], [8, 6, 0.6]); // centro (29, 18, 3,3)
const PECA = caixa([25.2, 15, 3], [8, 6, 0.6]); // 0,2 mm de folga em x: arquivo diferente do projeto, dentro das tolerâncias
const centrada = (d: V3, centro: V3 = [29, 18, 3.3], invertido = false) => caixa([centro[0] - d[0] / 2, centro[1] - d[1] / 2, centro[2] - d[2] / 2], d, invertido);

/** Refaz o GLB com o bloco JSON alterado (tamanhos e preenchimento recalculados), para provar cada recusa pelo motivo certo. */
const reempacotar = (g: Buffer, mut: (j: any) => void): Buffer => {
  const tj = g.readUInt32LE(12), j = JSON.parse(g.toString("utf8", 20, 20 + tj)); mut(j);
  let nj = Buffer.from(JSON.stringify(j)); nj = Buffer.concat([nj, Buffer.alloc(((nj.length + 3) & ~3) - nj.length, 0x20)]);
  const resto = g.subarray(20 + tj), cab = Buffer.from(g.subarray(0, 20));
  cab.writeUInt32LE(nj.length, 12); cab.writeUInt32LE(20 + nj.length + resto.length, 8);
  return Buffer.concat([cab, nj, resto]);
};

describe("medida da margem e leitura de GLB (determinístico, sem banco)", () => {
  it("placa de 0,6 mm: o servidor mede 0,6 mm no menor eixo, sem amostra descartada", () => {
    const m = medirMargem(triangulosDoStl(stlBinario(caixa([0, 0, 0], [8, 6, 0.6])))!, 48);
    expect(m.medidaMm).toBeCloseTo(0.6, 3); expect(m.eixo).toBe(2); expect(m.amostrasDescartadas).toBe(0); expect(m.amostrasBorda).toBeGreaterThanOrEqual(20);
  });
  it("STL ASCII e STL binário da mesma peça dão a mesma medida", () => {
    const t = caixa([0, 0, 0], [8, 6, 0.6]);
    expect(medirMargem(triangulosDoStl(stlAscii(t))!, 48).medidaMm).toBeCloseTo(medirMargem(triangulosDoStl(stlBinario(t))!, 48).medidaMm!, 3);
  });
  it("cunha de 0,2 a 1,0 mm: a margem é a borda MAIS FINA (cerca de 0,208 mm), não a média", () => {
    const V: V3[] = [[0, 0, 0], [8, 0, 0], [8, 6, 0], [0, 6, 0], [0, 0, 0.2], [8, 0, 1], [8, 6, 1], [0, 6, 0.2]];
    const m = medirMargem(triangulosDoStl(stlBinario(hexaedro(V)))!, 48);
    expect(m.medidaMm).toBeCloseTo(0.2083, 2); expect(m.espessuraMaximaMm!).toBeGreaterThan(0.95);
  });
  it("sólido invertido (normais para dentro) tem a mesma espessura: quem recusa a inversão é a checagem de volume, não esta", () => {
    expect(medirMargem(triangulosDoStl(stlBinario(caixa([0, 0, 0], [8, 6, 0.6], true)))!, 48).medidaMm).toBeCloseTo(0.6, 3);
  });
  it("malha aberta (tampa removida): raios com número ímpar de cruzamentos são descartados e contados, nunca somados", () => {
    const t = caixa([0, 0, 0], [8, 6, 0.6]).filter((_, i) => i !== 2 && i !== 3);
    const m = medirMargem(triangulosDoStl(stlBinario(t))!, 48);
    expect(m.medidaMm).toBeNull(); expect(m.amostrasDescartadas).toBeGreaterThan(0); expect(m.motivo).toMatch(/nenhum raio/);
  });
  it("limites: grade fora de 4 a 512, STL vazio e STL acima do teto de triângulos não são medidos", () => {
    const t = triangulosDoStl(stlBinario(caixa()))!;
    expect(medirMargem(t, 2).motivo).toMatch(/grade/); expect(medirMargem(t, 1000).motivo).toMatch(/grade/); expect(medirMargem(t, 4.5).motivo).toMatch(/grade/);
    expect(medirMargem(new Float64Array(0), 48).motivo).toMatch(/sem triângulos/);
    expect(medirMargem(new Float64Array((MAX_TRIANGULOS_MEDIDA + 1) * 9), 48).motivo).toMatch(/acima do limite/);
    expect(triangulosDoStl(Buffer.from("isto não é um STL"))).toBeNull();
  });
  it("GLB válido: camadas pelos nomes dos nós e caixa pelos limites declarados", () => {
    const g = lerGlb(glbMinimo(PROJETO, ["gengiva", "lente"]));
    expect(g.valido).toBe(true); expect(g.camadas).toEqual(["gengiva", "lente"]); expect(g.temTransformacao).toBe(false);
    expect(g.caixa!.min).toEqual([25, 15, 3]); expect(g.caixa!.max[0]).toBeCloseTo(33, 4);
  });
  it("GLB inválido: truncado, versão 1, assinatura errada, sem limites, nó com transformação", () => {
    const ok = glbMinimo(PROJETO, ["a", "b"]);
    expect(lerGlb(ok.subarray(0, ok.length - 4)).motivo).toMatch(/tamanho declarado/);
    const v1 = Buffer.from(ok); v1.writeUInt32LE(1, 4); expect(lerGlb(v1).motivo).toMatch(/versão 1/);
    expect(lerGlb(Buffer.from("não sou glb, mas tenho bytes suficientes para passar do cabeçalho")).motivo).toMatch(/assinatura/);
    expect(lerGlb(Buffer.alloc(10)).valido).toBe(false);
    expect(lerGlb(glbMinimo(PROJETO, ["a"], { transformacao: true })).temTransformacao).toBe(true);
    expect(lerGlb(reempacotar(ok, (j) => { delete j.accessors[0].min; delete j.accessors[0].max; })).motivo).toMatch(/sem limites/);
    expect(lerGlb(reempacotar(ok, (j) => { j.asset.version = "1.0"; })).motivo).toMatch(/asset\.version/);
    expect(lerGlb(reempacotar(ok, (j) => { j.meshes = []; })).motivo).toMatch(/POSITION/);
    expect(lerGlb(reempacotar(ok, () => {})).valido).toBe(true); // o reempacotador em si não estraga um GLB bom
  });
});

// ---------- banco descartável ----------
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const armazenamento: ArmazenamentoOdonto = {
  gravar: async (c, b) => { memoria.set(c, b); },
  ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; },
};
const exec = (q: Parameters<typeof dialect.sqlToQuery>[0]) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params); };
let sessao: { empresaId: number; dono?: boolean } | null = { empresaId: 1 };
const como = (empresaId: number, dono = false) => { sessao = { empresaId, dono }; };
let provedorAtual: Provedor | undefined;
const app = express(); app.use(express.json());
const mig = (f: string) => readFileSync(new URL(`../../../../scripts/migrations/${f}`, import.meta.url), "utf8");
const LAB = 1, AURORA = 2, BETA = 3;
const n = async (consulta: string, p: unknown[] = []) => Number((await pg.pool.query(consulta, p)).rows[0].n);
const parametro = (chave: string, valor: number) => pg.pool.query("UPDATE odonto_manifesto_parametros SET valor = $2, ativo = true WHERE chave = $1", [chave, valor]);

// ---------- fixtures das 3 IAs (dublês) ----------
const h = (c: string) => c.repeat(64);
const segmentacao = () => ({ versaoContrato: 1, papel: "visao", naoVisto: [22], segmentos: [
  { fdi: 11, tipo: "dente", confianca: 0.93, origem: "observado", vista: "frontal-oclusao", caixa2d: { x: 0.4, y: 0.4, largura: 0.1, altura: 0.2 } },
  { fdi: 21, tipo: "papila", confianca: 0.41, origem: "inferido", vista: "frontal-oclusao", caixa2d: { x: 0.5, y: 0.55, largura: 0.02, altura: 0.04 } }] });
const proposta = (fdi: number, variante: string) => ({ fdi, confiancaDeclarada: 70, justificativa: `Espessura incisal de 0,6 mm (${variante}).`, receita: [{ campo: "espessuraIncisalMm", valorMm: 0.6, unidade: "mm" }] });
const projeto = (variante = "a", fdis = [11, 21]) => ({ versaoContrato: 1, papel: "projeto", propostas: fdis.map((f) => proposta(f, variante)) });
const auditoria = (variante = "a") => ({ versaoContrato: 1, papel: "auditoria", parecer: "com_ressalva", achados: [11, 21].map((fdi) => ({ fdi, severidade: "atencao", descricao: `Papila inferida com confiança baixa (${variante}).`, evidencia: ["segmentos[1].origem = inferido"] })) });
const entradaDe = (papel: PapelIA, casoChave: string) => {
  const base = { versaoContrato: 1, casoChave, sintetico: true };
  if (papel === "visao") return { ...base, vistas: [{ id: "frontal-oclusao", sha256: h("a"), formato: "jpg" }] };
  if (papel === "projeto") return { ...base, dentes: [11, 21], segmentacao: segmentacao() };
  return { ...base, projeto: projeto() };
};
let variante = "a";
const duble = (id = "duble-e1", ehDuble = true): Provedor => Object.assign(async (_e: unknown, c: { papel: string }) => (c.papel === "visao" ? segmentacao() : c.papel === "projeto" ? projeto(variante) : auditoria(variante)), ehDuble ? { identificacao: id, duble: true } : { identificacao: id });
const rodarIA = (ordem: string, papel: PapelIA) => request(app).post(`/odonto/ia/${papel}/executar`).send(entradaDe(papel, ordem));

// ---------- cenário completo: 6 arquivos + remessa + 3 IAs ----------
interface Opcoes { fdi?: number; stl2?: Tri[]; stl3?: Tri[]; stl4?: Tri[]; glb1?: Buffer; glb2?: Buffer; glb1Exame?: "extra"; mesmoConteudo34?: boolean; papeis?: PapelIA[]; remessa?: boolean; provedor?: Provedor }
interface Cenario { tag: string; ordem: string; fdi: number; casoId: number | null; ids: { stl1: number; stl2: number; stl3: number; stl4: number; glb1: number; glb2: number }; bytes: Record<string, Buffer>; outroExame: number }
const exame = async (nome: string, bytes: Buffer) => (await registrarExame(exec, armazenamento, AURORA, { clientId: 1, nomeArquivo: nome, bytes })).id;
async function cenario(tag: string, o: Opcoes = {}): Promise<Cenario> {
  const fdi = o.fdi ?? 11, ordem = `OS-E1-${tag}`;
  const cab = (x: string) => `PAX sintetico ${tag} ${x}`;
  const b: Record<string, Buffer> = {
    stl1: stlBinario(ARCADA, cab("stl1")), stl2: stlBinario(o.stl2 ?? ESTUDO, cab("stl2")),
    stl3: stlBinario(o.stl3 ?? PROJETO, o.mesmoConteudo34 ? cab("igual") : cab("stl3")), stl4: stlBinario(o.stl4 ?? (o.mesmoConteudo34 ? PROJETO : PECA), o.mesmoConteudo34 ? cab("igual") : cab("stl4")),
  };
  const ids = { stl1: await exame(`${tag}-stl1.stl`, b.stl1!), stl2: await exame(`${tag}-stl2.stl`, b.stl2!), stl3: await exame(`${tag}-stl3.stl`, b.stl3!), stl4: await exame(`${tag}-stl4.stl`, b.stl4!), glb1: 0, glb2: 0 };
  const outroExame = await exame(`${tag}-extra.stl`, stlBinario(caixa([40, 20, 4], [8, 6, 0.6]), cab("extra")));
  b.glb1 = o.glb1 ?? glbMinimo(ARCADA, ["arcada"]); b.glb2 = o.glb2 ?? glbMinimo(PROJETO, ["gengiva", "lente"]);
  ids.glb1 = (await registrarResultado3d(exec, armazenamento, AURORA, o.glb1Exame === "extra" ? outroExame : ids.stl1, "glb", b.glb1)).id;
  ids.glb2 = (await registrarResultado3d(exec, armazenamento, AURORA, ids.stl3, "glb", b.glb2)).id;
  let casoId: number | null = null;
  como(AURORA);
  if (o.remessa !== false) {
    const outro = fdi === 11 ? 21 : 11;
    const p21 = await exame(`${tag}-dente-${outro}.stl`, stlBinario(caixa([36, 15, 3], [8, 6, 0.6]), cab("vizinho")));
    const pecas = fdi === 48 ? [{ fdi: 48, exameId: ids.stl4 }] : [{ fdi, exameId: ids.stl4, dependeDe: [outro] }, { fdi: outro, exameId: p21, dependeDe: [fdi] }];
    const r = await request(app).post("/protetico/remessas").send({ laboratorioEmpresaId: LAB, ordemRef: ordem, clienteRef: "Anderson M. (sintético)", servico: "Lente de contato", pecas });
    expect(r.status).toBe(201); casoId = r.body.casoId;
  }
  provedorAtual = o.provedor ?? duble();
  for (const papel of o.papeis ?? (["visao", "projeto", "auditoria"] as PapelIA[])) { const r = await rodarIA(ordem, papel); expect(r.body.estado).toBe("executado"); }
  return { tag, ordem, fdi, casoId, ids, bytes: b, outroExame };
}
const corpo = (c: Cenario, extra: object = {}) => ({ clientId: 1, ordemRef: c.ordem, fdi: c.fdi, slots: c.ids, ...extra });
const montar = (c: Cenario, extra: object = {}) => request(app).post("/odonto/manifestos").send(corpo(c, extra));
const conferir = (id: number, fdi: number) => request(app).post(`/odonto/manifestos/${id}/conferir-saida`).send({ fdi });
const falhas = (m: any): string[] => (m.verificacoes as Array<{ codigo: string; ok: boolean | null }>).filter((v) => v.ok === false).map((v) => v.codigo).sort();
const codigos = (r: any): string[] => (r.body.bloqueios as Array<{ codigo: string }>).map((x) => x.codigo);
const caminho = async (tabela: "odonto_exames" | "odonto_resultados_3d", id: number): Promise<string> => (await pg.pool.query(`SELECT storage_path FROM ${tabela} WHERE id = $1`, [id])).rows[0].storage_path;

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE IF NOT EXISTS paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')"); // PM-MED-01: a visibilidade do cofre consulta o vínculo PaxCare
  await pg.pool.query("CREATE TABLE empresas (id serial PRIMARY KEY, nome text)");
  await pg.pool.query("INSERT INTO empresas (nome) VALUES ('Laboratório Anderson (sintético)'),('Clínica Aurora (sintética)'),('Clínica Beta (sintética)')");
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (2,'Anderson M. (sintético, Aurora)'),(3,'Cliente Beta sintético')");
  await pg.pool.query(mig("odonto-atlas-projetos.sql"));
  await pg.pool.query(mig("20261214_odonto_motor.sql"));
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
  await pg.pool.query(mig("20261220_pax_protetico.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220b_pax_protetico_workspace.sql").split("DO $$")[0]);
  await pg.pool.query(mig("20261220d_dentalworks_licenca_espessura_atalhos.sql").split("DO $$")[0]);
  await pg.pool.query("DO $$" + mig("20261220e_dentalworks_atalhos_ampliados.sql").split("DO $$")[1]);
  await pg.pool.query(mig("20261220f_dentalworks_jornada_anderson.sql"));
  await pg.pool.query(mig("pax-master-05-dentalworks-aceite.sql"));
  await aplicarEloE1(pg.pool, { criarExamesMinimos: false });
  await pg.pool.query(mig("pax-odonto-e1-manifesto.sql"));
  await pg.pool.query(mig("pax-odonto-e1-manifesto.sql")); // repetível
  await pg.pool.query(mig("pax-odonto-e1-r3.sql")); // R3: colunas de perfil/contrato/finalidade/entrada (aditivas); o perfil legado continua como no E1
  await pg.pool.query(mig("pax-odonto-e1-r3.sql")); // repetível
  await pg.pool.query(`INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem, perfis) VALUES (${LAB},'base','Base','x','ativo',1,'{}')`);
  await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (${LAB},0,'Recebido'),(${LAB},1,'Ajuste e aprovação'),(${LAB},2,'Na fresadora'),(${LAB},3,'Pronto')`);
  await parametro("aceita_duble_homologacao", 1); // homologação sintética: os dublês de teste contam como presentes (cada teste de bloqueio desliga e religa)
  app.use((req, _res, next) => {
    (req as any).tenantContext = sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: sessao.dono === true, perfilPlataforma: "admin" };
    (req as any).collaborator = { professionalId: 7 };
    next();
  });
  app.use(criarRotasProtetico({ exec, armazenamento }));
  app.use(criarRotasOdonto({ exec, armazenamento, get provedorIA() { return provedorAtual; } }));
  como(1, true);
  expect((await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: LAB, clinicaEmpresaId: AURORA })).status).toBe(201);
}, 120_000);
afterAll(async () => { await pg?.stop(); });

describe("prova com 6 arquivos sintéticos (caso Anderson, dente 11)", () => {
  it("monta o manifesto: 4 STL + 2 GLB + 3 papéis, tudo medido e conferido pelo servidor, sem nenhum bloqueio", async () => {
    const c = await cenario("ok");
    const r = await montar(c);
    expect(r.status).toBe(201); expect(r.body.versao).toBe(1); expect(r.body.repetido).toBe(false);
    expect(falhas(r.body)).toEqual([]); expect(r.body.semBloqueios).toBe(true); expect(r.body.seloSha256).toMatch(/^[0-9a-f]{64}$/);
    for (const k of ["stl1", "stl2", "stl3", "stl4", "glb1", "glb2"]) expect(r.body.slots[k].sha256).toBe(sha(c.bytes[k]!)); // hash calculado FORA do sistema
    expect(new Set(Object.values(r.body.slots).map((s: any) => s.sha256)).size).toBe(6);
    expect(r.body.slots.stl4.margem.medidaMm).toBeCloseTo(0.6, 3);
    expect(r.body.slots.glb2.camadas).toEqual(["gengiva", "lente"]);
    expect(Object.keys(r.body.papeis).sort()).toEqual(["auditoria", "projeto", "visao"]);
    for (const p of ["visao", "projeto", "auditoria"]) expect(r.body.papeis[p]).toMatchObject({ estado: "presente", duble: true, provedor: "duble-e1" });
    expect(r.body.pecaVersao).toBe(1); expect(r.body.pecaSha256).toBe(sha(c.bytes.stl4!));
    const dets = (r.body.verificacoes as any[]).map((v) => v.codigo);
    for (const k of ["escala_stl4_vs_stl3", "posicao_stl4_vs_stl3", "orientacao_stl4_vs_stl3", "margem_lente", "peca_ativa", "glb1_vs_stl1", "glb2_na_arcada", "na_arcada_stl4", "proveniencia_glb1", "proveniencia_glb2"]) expect(dets).toContain(k);
  });
  it("saída permitida quando nada mudou; o pedido fica registrado; repetir o manifesto não cria versão nova", async () => {
    const c = await cenario("ok2");
    const m = await montar(c); expect(m.status).toBe(201);
    const s = await conferir(m.body.id, 11);
    expect(s.status).toBe(200); expect(s.body).toMatchObject({ saidaPermitida: true, bloqueios: [], diferencas: [], fdiManifesto: 11, fdiPedido: 11 });
    expect(await n("SELECT count(*) AS n FROM odonto_manifesto_conferencias WHERE manifesto_id = $1 AND permitido", [m.body.id])).toBe(1);
    const again = await montar(c); expect(again.status).toBe(200); expect(again.body).toMatchObject({ repetido: true, id: m.body.id });
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem])).toBe(1);
    const lido = await request(app).get(`/odonto/manifestos/${m.body.id}`); expect(lido.status).toBe(200); expect(lido.body.seloSha256).toBe(m.body.seloSha256);
  });
  it("duas gravações simultâneas do mesmo manifesto: uma cria, a outra reconhece como repetida; só uma linha", async () => {
    const c = await cenario("corrida");
    const [a, b] = await Promise.all([montar(c), montar(c)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]); expect(a.body.id).toBe(b.body.id);
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem])).toBe(1);
  });
});

describe("arquivo trocado, apagado ou adulterado bloqueia a saída INTEIRA", () => {
  it("STL2 trocado por outro STL válido no armazenamento: hash diverge e nada sai", async () => {
    const c = await cenario("troca2");
    const m = await montar(c); expect(m.body.semBloqueios).toBe(true);
    memoria.set(await caminho("odonto_exames", c.ids.stl2), stlBinario(caixa([10, 10, 2], [20, 15, 7.5]), "PAX trocado"));
    const s = await conferir(m.body.id, 11);
    expect(s.status).toBe(409); expect(s.body.saidaPermitida).toBe(false);
    expect(codigos(s)).toEqual(expect.arrayContaining(["hash_stl2", "selo_divergente"])); expect(s.body.diferencas.join()).toMatch(/arquivo_trocado:stl2/);
    const novo = await montar(c); expect(novo.status).toBe(201); expect(novo.body.versao).toBe(2); expect(novo.body.semBloqueios).toBe(false); expect(falhas(novo.body)).toEqual(["hash_stl2"]);
    expect(await n("SELECT count(*) AS n FROM odonto_manifesto_conferencias WHERE manifesto_id = $1 AND NOT permitido", [m.body.id])).toBe(1);
  });
  it("STL4 trocado: perde também o vínculo com a peça ativa do laboratório", async () => {
    const c = await cenario("troca4");
    const m = await montar(c);
    memoria.set(await caminho("odonto_exames", c.ids.stl4), stlBinario(caixa([25.2, 15, 3], [8, 6, 0.61]), "PAX trocado"));
    const s = await conferir(m.body.id, 11);
    expect(s.status).toBe(409); expect(codigos(s)).toEqual(expect.arrayContaining(["hash_stl4", "peca_ativa", "selo_divergente"]));
  });
  it("GLB truncado: hash e leitura do GLB falham, saída bloqueada", async () => {
    const c = await cenario("glbtrunc");
    const m = await montar(c);
    memoria.set(await caminho("odonto_resultados_3d", c.ids.glb1), c.bytes.glb1!.subarray(0, c.bytes.glb1!.length - 10));
    const s = await conferir(m.body.id, 11);
    expect(s.status).toBe(409); expect(codigos(s)).toEqual(expect.arrayContaining(["hash_glb1", "glb_glb1"]));
  });
  it("arquivo apagado do armazenamento: indisponível, saída bloqueada (sem erro 500)", async () => {
    const c = await cenario("sumiu");
    const m = await montar(c);
    memoria.delete(await caminho("odonto_exames", c.ids.stl3));
    const s = await conferir(m.body.id, 11);
    expect(s.status).toBe(409); expect(codigos(s)).toContain("arquivo_stl3");
  });
  it("mesmo conteúdo em dois slots (STL3 igual ao STL4): bloqueado por 'arquivos distintos'", async () => {
    const m = await montar(await cenario("igual", { mesmoConteudo34: true }));
    expect(m.status).toBe(201); expect(falhas(m.body)).toEqual(["arquivos_distintos"]); expect(m.body.semBloqueios).toBe(false);
  });
});

describe("dente: 11 trocado por 48 bloqueia a saída inteira", () => {
  it("manifesto de um dente que não está na ordem enviada ao laboratório é recusado (400)", async () => {
    const c = await cenario("fora"); const r = await montar(c, { fdi: 48 });
    expect(r.status).toBe(400); expect(r.body.error).toMatch(/dente 48 não faz parte da ordem/);
  });
  it("saída pedida para o dente 48 com o manifesto do 11: bloqueada, nada sai", async () => {
    const c = await cenario("troca1148"); const m = await montar(c);
    const s = await conferir(m.body.id, 48);
    expect(s.status).toBe(409); expect(s.body).toMatchObject({ saidaPermitida: false, fdiManifesto: 11, fdiPedido: 48 }); expect(codigos(s)).toContain("fdi_diferente");
    expect((await conferir(m.body.id, 99)).status).toBe(400);
  });
  it("dente 48 com arquivos e peça válidos, mas as IAs só foram autorizadas para 11 e 21: papéis por dente bloqueiam", async () => {
    const m = await montar(await cenario("t48", { fdi: 48 }));
    expect(m.status).toBe(201); expect(falhas(m.body)).toEqual(["papel_fdi_auditoria", "papel_fdi_projeto"]); expect(m.body.semBloqueios).toBe(false);
  });
});

describe("peça do laboratório: nova versão invalida o manifesto anterior", () => {
  it("V2 do dente 11: o manifesto da V1 não libera mais; só um manifesto novo, com o STL4 da V2, libera", async () => {
    const c = await cenario("v2");
    const m1 = await montar(c); expect(m1.body.semBloqueios).toBe(true);
    como(AURORA);
    const novoStl4 = await exame("v2-stl4-v2.stl", stlBinario(caixa([25.1, 15, 3], [8, 6, 0.6]), "PAX v2"));
    expect((await request(app).post(`/protetico/casos/${c.casoId}/pecas/11/versoes`).send({ exameId: novoStl4 })).status).toBeLessThan(300);
    const s = await conferir(m1.body.id, 11);
    expect(s.status).toBe(409); expect(codigos(s)).toEqual(expect.arrayContaining(["peca_ativa", "selo_divergente"])); expect(s.body.diferencas.join()).toMatch(/peca_mudou/);
    const m2 = await montar(c); expect(m2.body.versao).toBe(2); expect(falhas(m2.body)).toEqual(["peca_ativa"]);
    const m3 = await montar(c, { slots: { ...c.ids, stl4: novoStl4 } });
    expect(m3.body.versao).toBe(3); expect(falhas(m3.body)).toEqual([]); expect(m3.body.pecaVersao).toBe(2);
    expect(codigos(await conferir(m1.body.id, 11))).toContain("manifesto_obsoleto"); expect(codigos(await conferir(m2.body.id, 11))).toContain("manifesto_obsoleto");
    expect((await conferir(m3.body.id, 11)).status).toBe(200);
  });
  it("ordem que nunca foi enviada ao laboratório: não há peça ativa, então a saída fica bloqueada", async () => {
    const m = await montar(await cenario("semremessa", { remessa: false }));
    expect(m.status).toBe(201); expect(falhas(m.body)).toEqual(["peca_ativa"]); expect((await conferir(m.body.id, 11)).status).toBe(409);
  });
});

describe("papéis das 3 IAs (visão, projeto, auditoria)", () => {
  it("papel ausente é indicado como ausente e bloqueia; ao rodar a IA que faltava, nasce o manifesto novo e o antigo fica obsoleto", async () => {
    const c = await cenario("semaud", { papeis: ["visao", "projeto"] });
    const m1 = await montar(c);
    expect(m1.body.semBloqueios).toBe(false); expect(falhas(m1.body)).toEqual(["papel_auditoria"]); expect(m1.body.papeis.auditoria).toEqual({ estado: "ausente" });
    expect((m1.body.verificacoes as any[]).find((v) => v.codigo === "papel_auditoria").detalhe).toMatch(/ausente/);
    expect((await conferir(m1.body.id, 11)).status).toBe(409);
    expect((await rodarIA(c.ordem, "auditoria")).body.estado).toBe("executado");
    const m2 = await montar(c); expect(m2.body.versao).toBe(2); expect(m2.body.semBloqueios).toBe(true);
    expect(codigos(await conferir(m1.body.id, 11))).toContain("manifesto_obsoleto"); expect((await conferir(m2.body.id, 11)).status).toBe(200);
  });
  it("sem provedor configurado ou com saída inválida nada é gravado (sem falso sucesso)", async () => {
    const ordem = "OS-E1-sem-provedor"; como(AURORA);
    provedorAtual = undefined;
    expect((await rodarIA(ordem, "visao")).body.estado).toBe("nao_executado");
    provedorAtual = Object.assign(async () => projeto("a", [48, 21]), { identificacao: "duble-48", duble: true });
    const r = await rodarIA(ordem, "projeto"); expect(r.status).toBe(502); expect(r.body.estado).toBe("saida_invalida");
    expect(await n("SELECT count(*) AS n FROM odonto_ia_saidas WHERE caso_chave = $1", [ordem])).toBe(0);
  });
  it("a saída gravada traz papel, provedor, aviso de dublê, dentes autorizados e hash canônico conferido fora do sistema", async () => {
    const c = await cenario("hashia");
    const linhas: any[] = (await pg.pool.query("SELECT * FROM odonto_ia_saidas WHERE caso_chave = $1 ORDER BY papel", [c.ordem])).rows;
    expect(linhas.map((l) => l.papel)).toEqual(["auditoria", "projeto", "visao"]);
    for (const l of linhas) { expect(l.saida_sha256).toBe(sha(Buffer.from(canon(l.saida), "utf8"))); expect(l.duble).toBe(true); expect(l.provedor_identificacao).toBe("duble-e1"); }
    expect(linhas.find((l) => l.papel === "projeto").fdis).toEqual([11, 21]); expect(linhas.find((l) => l.papel === "visao").fdis).toEqual([]);
  });
  it("IA rodada de novo com saída diferente: o manifesto antigo diverge e não libera", async () => {
    const c = await cenario("remexe"); const m = await montar(c);
    variante = "b"; const r = await rodarIA(c.ordem, "projeto"); variante = "a"; expect(r.body.estado).toBe("executado");
    const s = await conferir(m.body.id, 11);
    expect(s.status).toBe(409); expect(codigos(s)).toContain("selo_divergente"); expect(s.body.diferencas).toContain("papel_mudou:projeto");
  });
  it("saída da IA adulterada direto no banco: o hash recalculado não confere com o gravado e bloqueia", async () => {
    const c = await cenario("adulterada"); const m = await montar(c);
    await pg.pool.query("ALTER TABLE odonto_ia_saidas DISABLE TRIGGER odonto_ia_saidas_so_acrescenta");
    try { await pg.pool.query(`UPDATE odonto_ia_saidas SET saida = jsonb_set(saida, '{parecer}', '"aprovada"') WHERE caso_chave = $1 AND papel = 'auditoria'`, [c.ordem]); }
    finally { await pg.pool.query("ALTER TABLE odonto_ia_saidas ENABLE TRIGGER odonto_ia_saidas_so_acrescenta"); }
    const s = await conferir(m.body.id, 11);
    expect(s.status).toBe(409); expect(codigos(s)).toEqual(expect.arrayContaining(["papel_auditoria", "selo_divergente"]));
  });
  it("dublê só vale com o parâmetro do banco ligado; provedor real declarado vale com o parâmetro desligado", async () => {
    const c = await cenario("duble"); const m = await montar(c); expect(m.body.semBloqueios).toBe(true);
    await parametro("aceita_duble_homologacao", 0);
    try {
      const s = await conferir(m.body.id, 11);
      expect(s.status).toBe(409); expect(codigos(s)).toEqual(expect.arrayContaining(["papel_duble_visao", "papel_duble_projeto", "papel_duble_auditoria"]));
      const m0 = await montar(c); // mudou só o parâmetro: o registro novo nasce em nova versão e nunca devolve a conclusão velha
      expect(m0.status).toBe(201); expect(m0.body.versao).toBe(2); expect(falhas(m0.body)).toEqual(["papel_duble_auditoria", "papel_duble_projeto", "papel_duble_visao"]);
      const real = await cenario("real", { provedor: duble("provedor-teste-declarado-real", false) });
      const mr = await montar(real); expect(mr.status).toBe(201); expect(falhas(mr.body)).toEqual([]);
      expect((await conferir(mr.body.id, 11)).status).toBe(200);
    } finally { await parametro("aceita_duble_homologacao", 1); }
    const m1 = await montar(c); expect(m1.status).toBe(201); expect(m1.body.versao).toBe(3); expect(falhas(m1.body)).toEqual([]);
    expect((await conferir(m1.body.id, 11)).status).toBe(200);
    expect(codigos(await conferir(m.body.id, 11))).toContain("manifesto_obsoleto");
  });
});

describe("posição, escala, orientação, unidade e margem (cada falha isolada)", () => {
  const caso = async (tag: string, o: Opcoes) => { const m = await montar(await cenario(tag, o)); expect(m.status).toBe(201); expect(m.body.semBloqueios).toBe(false); return m.body; };
  it("STL4 invertido (normais para dentro)", async () => { expect(falhas(await caso("inv", { stl4: caixa([25.2, 15, 3], [8, 6, 0.6], true) }))).toEqual(["normais_stl4"]); });
  it("STL4 com escala errada (1,5 vezes maior, mesmo centro)", async () => { expect(falhas(await caso("esc", { stl4: centrada([12, 9, 0.9]) }))).toEqual(["escala_stl4_vs_stl3"]); });
  it("STL4 deslocado 5 mm do projeto", async () => { expect(falhas(await caso("pos", { stl4: caixa([30, 15, 3], [8, 6, 0.6]) }))).toEqual(["posicao_stl4_vs_stl3"]); });
  it("STL4 girado 90 graus (eixos trocados)", async () => { expect(falhas(await caso("rot", { stl4: centrada([6, 8, 0.6]) }))).toEqual(["escala_stl4_vs_stl3", "orientacao_stl4_vs_stl3"]); });
  it("margem fina de 0,2 mm (mínimo 0,3): só a margem da lente bloqueia, medida no STL4 relido", async () => {
    const m = await caso("fina", { stl4: caixa([25, 15, 3], [8, 6, 0.2]) });
    expect(falhas(m)).toEqual(["margem_lente"]); expect(m.slots.stl4.margem.medidaMm).toBeCloseTo(0.2, 3);
    expect((m.verificacoes as any[]).find((v) => v.codigo === "margem_lente").detalhe).toMatch(/0,200 mm \(mínimo 0,300/);
  });
  it("STL3 fora da arcada original (centro a 100 mm)", async () => { expect(falhas(await caso("fora3", { stl3: caixa([125, 15, 3], [8, 6, 0.6]), stl4: caixa([125.2, 15, 3], [8, 6, 0.6]) }))).toEqual(["na_arcada_stl3", "na_arcada_stl4"]); });
  it("GLB1 em metros em vez de milímetros", async () => { expect(falhas(await caso("metros", { glb1: glbMinimo(ARCADA, ["arcada"], { escala: 0.001 }) }))).toEqual(["glb1_vs_stl1"]); });
  it("GLB2 com nó transformado (posição não verificável)", async () => { expect(falhas(await caso("transf", { glb2: glbMinimo(PROJETO, ["gengiva", "lente"], { transformacao: true }) }))).toEqual(["glb_sem_transformacao_glb2"]); });
  it("GLB2 sem camadas suficientes (mínimo 2)", async () => { expect(falhas(await caso("camada", { glb2: glbMinimo(PROJETO, ["gengiva"]) }))).toEqual(["glb2_camadas"]); });
  it("GLB1 que não deriva de nenhum dos 4 STL do manifesto (proveniência)", async () => { expect(falhas(await caso("prov", { glb1Exame: "extra" }))).toEqual(["proveniencia_glb1"]); });
});

describe("contrato de entrada, isolamento e acesso", () => {
  it("corpo fechado: 'confirmed' do cliente e qualquer campo desconhecido são recusados; slots incompletos também", async () => {
    const c = await cenario("fechado"); como(AURORA);
    const r = await montar(c, { confirmed: true }); expect(r.status).toBe(400); expect(r.body.error).toMatch(/confirmed/);
    expect((await montar(c, { slots: { ...c.ids, stl5: 1 } })).status).toBe(400);
    const { glb2: _g, ...resto } = c.ids; expect((await montar(c, { slots: resto })).status).toBe(400);
    expect((await montar(c, { fdi: 99 })).status).toBe(400); expect((await montar(c, { ordemRef: "x" })).status).toBe(400); expect((await montar(c, { clientId: "1" })).status).toBe(400);
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem])).toBe(0);
  });
  it("sem sessão: 401 nas três rotas", async () => {
    const c = await cenario("sem401"); const m = await montar(c);
    sessao = null;
    try {
      expect((await montar(c)).status).toBe(401); expect((await request(app).get(`/odonto/manifestos/${m.body.id}`)).status).toBe(401); expect((await conferir(m.body.id, 11)).status).toBe(401);
    } finally { como(AURORA); }
  });
  it("outra clínica não lê, não confere e não monta com arquivos alheios (404)", async () => {
    const c = await cenario("alheio"); const m = await montar(c);
    como(BETA);
    expect((await request(app).get(`/odonto/manifestos/${m.body.id}`)).status).toBe(404);
    expect((await conferir(m.body.id, 11)).status).toBe(404);
    expect((await montar(c)).status).toBe(404); // cliente 1 não é da Beta
    expect((await montar(c, { clientId: 2 })).status).toBe(404); // cliente da Beta, arquivos da Aurora
    como(AURORA);
  });
  it("parâmetro desativado no banco: nada é calculado e a resposta diz qual parâmetro falta (sem valor assumido)", async () => {
    const c = await cenario("param"); como(AURORA);
    await pg.pool.query("UPDATE odonto_manifesto_parametros SET ativo = false WHERE chave = 'margem_lente_minima_mm'");
    try { const r = await montar(c); expect(r.status).toBe(500); expect(r.body.error).toMatch(/margem_lente_minima_mm/); }
    finally { await pg.pool.query("UPDATE odonto_manifesto_parametros SET ativo = true WHERE chave = 'margem_lente_minima_mm'"); }
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem])).toBe(0);
  });
});

describe("registro que só se acrescenta e migração repetível", () => {
  it("manifesto, conferência e saída de IA não se alteram nem se apagam (clínica real)", async () => {
    for (const t of ["odonto_manifestos", "odonto_manifesto_conferencias", "odonto_ia_saidas"]) {
      expect(await n(`SELECT count(*) AS n FROM ${t}`)).toBeGreaterThan(0);
      await expect(pg.pool.query(t === "odonto_manifestos" ? `UPDATE ${t} SET sem_bloqueios = NOT sem_bloqueios` : t === "odonto_ia_saidas" ? `UPDATE ${t} SET duble = NOT duble` : `UPDATE ${t} SET permitido = NOT permitido`)).rejects.toThrow(/so se acrescenta/);
      await expect(pg.pool.query(`DELETE FROM ${t}`)).rejects.toThrow(/so se acrescenta/);
    }
  });
  it("registro de teste sintético (empresa a partir de 990000) pode ser limpo; o de clínica não", async () => {
    await pg.pool.query("INSERT INTO odonto_ia_saidas (empresa_id, caso_chave, papel, saida, saida_sha256, provedor_identificacao, duble) VALUES (990001, 'lixo', 'visao', '{}', $1, 'duble', true)", [h("c")]);
    await pg.pool.query("DELETE FROM odonto_ia_saidas WHERE empresa_id = 990001");
    expect(await n("SELECT count(*) AS n FROM odonto_ia_saidas WHERE empresa_id = 990001")).toBe(0);
  });
  it("reaplicar a migração mantém os 13 parâmetros e não desfaz o valor já editado", async () => {
    await pg.pool.query(mig("pax-odonto-e1-manifesto.sql"));
    await pg.pool.query(mig("pax-odonto-e1-r3.sql"));
    expect(await n("SELECT count(*) AS n FROM odonto_manifesto_parametros WHERE chave NOT IN ('perfil_exp_habilitado','glb_recusar_invalido_no_envio','glb_max_bytes','glb_max_json_bytes','glb_max_nos','glb_max_acessores','glb_max_vertices','superficie_amostras_max','superficie_triangulos_max','superficie_celulas_mapa','tolerancia_superficie_glb1_mm','tolerancia_superficie_glb2_mm','tolerancia_cobertura_glb3_mm','tolerancia_cobertura_glb4_mm','glb3_excesso_max_mm','glb4_excesso_max_mm')")).toBe(13);
    expect(await n("SELECT count(*) AS n FROM odonto_manifesto_parametros")).toBe(29);
    expect(await n("SELECT valor AS n FROM odonto_manifesto_parametros WHERE chave = 'aceita_duble_homologacao'")).toBe(1);
  });
});
