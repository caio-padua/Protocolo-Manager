import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { casoAnderson, construirDente, parearPorVizinhanca, superficieSintetica } from "@workspace/linha-unica";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { aplicarEloE1 } from "./helpers/protetico-e1";
import { montarManifesto as montarManifestoE1Antigo } from "./helpers/manifesto-e1-antigo";
import { duasCamadas } from "../lib/odonto-ia/duas-camadas";
import { particaoPorCentroide } from "../lib/odonto-ia/canal-visual-e1";
import { lerGlb } from "../lib/odonto/glb-leitura";
import { caixa, caixaGrade, cunha, glbBruto, glbMinimo, jsonGlb, mapearVertices, stlBinario, type Tri, type V3 } from "./helpers/stl-sintetico";
import { paraGlb } from "../lib/odonto-4d/glb";
import { criarRotasProtetico } from "../routes/protetico";
import { criarRotasOdonto } from "../routes/odonto";
import { registrarExame, registrarResultado3d, type ArmazenamentoOdonto } from "../lib/odonto/odonto-servico";
import { montarManifesto } from "../lib/odonto/manifesto";
import { hashDe } from "../lib/odonto/manifesto-tipos";
import type { PapelIA, Provedor } from "../lib/odonto-ia/contratos";

/**
 * PX-ODONTO-08-R3, item 1: perfil EXP (4 STL + 4 GLB) e perfil LEGADO preservado.
 * Banco PostgreSQL descartável, armazenamento em memória, 100% sintético (caso Anderson; dentes 11, 21, 46 e 48; duas clínicas; dois laboratórios).
 * Provedores de IA = DUBLÊS declarados. Nenhuma rede, nenhum custo, nenhum dado clínico real.
 */
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const canon = (v: unknown): string => (v === null || typeof v !== "object" ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(canon).join(",")}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`);

/** Linha Única do caso Anderson com o 46 acrescentado (isolado, sem papila com os vizinhos): o aceite por dente só vale para dente que está na linha enviada. */
const linhaCom46 = () => {
  const base = casoAnderson(); const d46 = construirDente({ fdi: 46, uInicio: 30, larguraMm: 10, alturaCoroaMm: 8, vPapilaMm: 3.5 }, superficieSintetica);
  const par = parearPorVizinhanca([...base.dentes, d46], superficieSintetica, base.parametros);
  return { ...base, dentes: par.dentes, papilas: par.papilas };
};
const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const armazenamento: ArmazenamentoOdonto = {
  gravar: async (c, b) => { memoria.set(c, b); },
  ler: async (c) => { const b = memoria.get(c); if (!b) throw new Error("ausente"); return b; },
};
/** Barreira de teste no limite do banco: segura a GRAVAÇÃO do aceite até que N pedidos tenham chegado nela. Assim todos já leram o mesmo estado e passaram pelas conferências ("já está vigente?") antes de qualquer um gravar: a corrida deixa de depender de sorte de tempo. */
let barreira: { padrao: RegExp; esperados: number; chegaram: number; liberar: () => void; espera: Promise<void> } | null = null;
const criarBarreira = (padrao: RegExp, esperados: number) => { let liberar!: () => void; const espera = new Promise<void>((r) => { liberar = r; }); barreira = { padrao, esperados, chegaram: 0, liberar, espera }; };
const exec = async (q: Parameters<typeof dialect.sqlToQuery>[0]) => {
  const c = dialect.sqlToQuery(q);
  if (barreira && barreira.padrao.test(c.sql)) { barreira.chegaram++; if (barreira.chegaram >= barreira.esperados) barreira.liberar(); await barreira.espera; }
  return pg.pool.query(c.sql, c.params);
};
let sessao: { empresaId: number; dono?: boolean } | null = { empresaId: 1 };
const como = (empresaId: number, dono = false) => { sessao = { empresaId, dono }; };
let provedorAtual: Provedor | undefined;
const app = express(); app.use(express.json());
const mig = (f: string) => readFileSync(new URL(`../../../../scripts/migrations/${f}`, import.meta.url), "utf8");
const LAB = 1, AURORA = 2, BETA = 3, LAB2 = 4;
const CLIENTE: Record<number, number> = { [AURORA]: 1, [BETA]: 2 };
const n = async (consulta: string, p: unknown[] = []) => Number((await pg.pool.query(consulta, p)).rows[0].n);
const parametro = (chave: string, valor: number) => pg.pool.query("UPDATE odonto_manifesto_parametros SET valor = $2, ativo = true WHERE chave = $1", [chave, valor]);

// ---------- IAs (dublês) com dentes variáveis ----------
const h = (c: string) => c.repeat(64);
const seg = (dentes: number[], variante = "a") => ({
  versaoContrato: 1, papel: "visao", naoVisto: [22],
  segmentos: [
    { fdi: dentes[0], tipo: "dente", confianca: variante === "a" ? 0.93 : 0.92, origem: "observado", vista: "frontal-oclusao", caixa2d: { x: 0.4, y: 0.4, largura: 0.1, altura: 0.2 } },
    { fdi: dentes[1] ?? dentes[0], tipo: "papila", confianca: 0.41, origem: "inferido", vista: "frontal-oclusao", caixa2d: { x: 0.5, y: 0.55, largura: 0.02, altura: 0.04 } },
    ...dentes.slice(2).map((fdi) => ({ fdi, tipo: "dente", confianca: 0.9, origem: "observado", vista: "frontal-oclusao", caixa2d: { x: 0.1, y: 0.4, largura: 0.1, altura: 0.2 } })),
  ],
});
const propostaIA = (fdi: number, variante: string) => ({ fdi, confiancaDeclarada: 70, justificativa: `Espessura incisal de 0,6 mm (${variante}).`, receita: [{ campo: "espessuraIncisalMm", valorMm: 0.6, unidade: "mm" }] });
const projetoIA = (dentes: number[], variante = "a") => ({ versaoContrato: 1, papel: "projeto", propostas: dentes.map((f) => propostaIA(f, variante)) });
const auditoriaIA = (dentes: number[], variante = "a") => ({ versaoContrato: 1, papel: "auditoria", parecer: "com_ressalva", achados: dentes.map((fdi) => ({ fdi, severidade: "atencao", descricao: `Papila inferida com confiança baixa (${variante}).`, evidencia: ["segmentos[1].origem = inferido"] })) });
let dentesIA = [11, 21], varianteIA = "a";
const dubleIA = (id = "duble-r3", modelo: string | null = "modelo-sintetico-1"): Provedor => Object.assign(
  async (_e: unknown, c: { papel: string }) => (c.papel === "visao" ? seg(dentesIA, varianteIA) : c.papel === "projeto" ? projetoIA(dentesIA, varianteIA) : auditoriaIA(dentesIA, varianteIA)),
  { identificacao: id, duble: true, ...(modelo ? { modelo } : {}) });
const entradaIA = (papel: PapelIA, casoChave: string, dentes: number[], opcoes: { segmentacao?: unknown; projeto?: unknown } = {}) => {
  const base = { versaoContrato: 1, casoChave, sintetico: true };
  if (papel === "visao") return { ...base, vistas: [{ id: "frontal-oclusao", sha256: h("a"), formato: "jpg" }] };
  if (papel === "projeto") return { ...base, dentes, segmentacao: opcoes.segmentacao ?? seg(dentes) };
  return { ...base, projeto: opcoes.projeto ?? projetoIA(dentes) };
};
const rodarIA = (ordem: string, papel: PapelIA, dentes: number[], opcoes: { segmentacao?: unknown; projeto?: unknown } = {}) => request(app).post(`/odonto/ia/${papel}/executar`).send(entradaIA(papel, ordem, dentes, opcoes));
async function rodarIAs(emp: number, ordem: string, dentes: number[], papeis: PapelIA[] = ["visao", "projeto", "auditoria"]) {
  como(emp); dentesIA = dentes; provedorAtual = dubleIA();
  for (const p of papeis) { const r = await rodarIA(ordem, p, dentes); expect(r.body.estado).toBe("executado"); }
}

// ---------- geometria de verdade conhecida ----------
const desloca = (t: Tri[], dx: number): Tri[] => mapearVertices(t, ([x, y, z]) => [x + dx, y, z]);
const ARCADA = caixa([0, 0, 0], [60, 40, 15]);
const ESTUDO = caixa([10, 10, 2], [20, 15, 8]);
const PROJETO = caixa([25, 15, 3], [8, 6, 0.6]);
const PECA = caixa([25.2, 15, 3], [8, 6, 0.6]);
type Slot = "stl1" | "stl2" | "stl3" | "stl4" | "glb1" | "glb2" | "glb3" | "glb4";
const STLS = ["stl1", "stl2", "stl3", "stl4"] as const, GLBS = ["glb1", "glb2", "glb3", "glb4"] as const, OITO: Slot[] = [...STLS, ...GLBS];
const PAI: Record<string, "stl1" | "stl2" | "stl3" | "stl4"> = { glb1: "stl1", glb2: "stl2", glb3: "stl3", glb4: "stl4" };

/** PX-E1-24G: GLB2 de verdade = PARTIÇÃO das faces do STL2 em dente + gengiva (cubo de teste dividido por centroide; nunca em dente real). Antes do 24G o teste usava duas etiquetas sobre a MESMA malha. */
const glb2Particionado = (estudo: Tri[]): Buffer => { const p = particaoPorCentroide(estudo as never, 6); return duasCamadas(p.dente as never, p.gengiva as never, ["dente", "gengiva"]); };
/** Papéis declarados no envio autenticado (só quando o arquivo tem mesmo duas malhas reais). */
const papeisDe = (g: "glb2" | "glb4", b: Buffer) => { const m = lerGlb(b, { incluirTriangulos: true, exigirSuperficies: true }).malhas?.length ?? 0; return m === 2 ? { camadasPapeis: g === "glb2" ? [{ malha: 0, papel: "dente" as const }, { malha: 1, papel: "gengiva" as const }] : [{ malha: 0, papel: "peca" as const }, { malha: 1, papel: "contexto" as const }] } : {}; };
/** Cada GLB é gerado a partir da geometria do STL pai: GLB1 leve (12 triângulos x 108 do STL1), GLB2 em camadas, GLB3 com margens/implante a mais, GLB4 com gengiva a mais. */
function arquivosDe(tag: string, fdi: number, dx: number, troca: Partial<Record<Slot, Buffer>> = {}): Record<Slot, Buffer> {
  const cab = (x: string) => `PAX sintetico ${tag} ${fdi} ${x}`;
  const stl3 = desloca(PROJETO, dx), stl4 = desloca(PECA, dx);
  return {
    stl1: stlBinario(caixaGrade([0, 0, 0], [60, 40, 15], 3), cab("stl1")), stl2: stlBinario(desloca(ESTUDO, dx), cab("stl2")), stl3: stlBinario(stl3, cab("stl3")), stl4: stlBinario(stl4, cab("stl4")),
    glb1: paraGlb(ARCADA, "arcada"), glb2: glb2Particionado(desloca(ESTUDO, dx)),
    glb3: paraGlb([...stl3, ...caixa([34 + dx, 15, 3], [2, 2, 0.6])], "projeto-margens-implante"), glb4: duasCamadas(stl4, caixa([20 + dx, 10, 2.5], [30, 16, 1]), ["peca", "contexto"]),
    ...troca,
  };
}
interface ArquivosDente { fdi: number; ids: Record<Slot, number>; bytes: Record<Slot, Buffer>; exames: Record<"stl1" | "stl2" | "stl3" | "stl4", number> }
interface Cenario { tag: string; emp: number; clientId: number; ordem: string; casoId: number | null; dentes: Record<number, ArquivosDente> }
const exame = async (emp: number, clientId: number, nome: string, bytes: Buffer) => (await registrarExame(exec, armazenamento, emp, { clientId, nomeArquivo: nome, bytes })).id;
const DX: Record<number, number> = { 11: 0, 21: 0, 46: 15, 48: -8 };
interface OpcoesDente { troca?: Partial<Record<Slot, Buffer>>; semFinalidade?: Slot[]; }
async function gravarDente(tag: string, emp: number, clientId: number, fdi: number, o: OpcoesDente = {}): Promise<ArquivosDente> {
  const bytes = arquivosDe(tag, fdi, DX[fdi] ?? 0, o.troca);
  const exames = { stl1: await exame(emp, clientId, `${tag}-${fdi}-stl1.stl`, bytes.stl1), stl2: await exame(emp, clientId, `${tag}-${fdi}-stl2.stl`, bytes.stl2), stl3: await exame(emp, clientId, `${tag}-${fdi}-stl3.stl`, bytes.stl3), stl4: await exame(emp, clientId, `${tag}-${fdi}-stl4.stl`, bytes.stl4) };
  const ids = { ...exames } as Record<Slot, number>;
  for (const g of GLBS) ids[g] = (await registrarResultado3d(exec, armazenamento, emp, exames[PAI[g]!], "glb", bytes[g], o.semFinalidade?.includes(g) ? {} : { finalidade: g, ...(g === "glb2" || g === "glb4" ? papeisDe(g, bytes[g]) : {}) })).id;
  return { fdi, ids, bytes, exames };
}
interface OpcoesCenario { emp?: number; dentes?: number[]; ordem?: string; lab?: number; remessa?: boolean; papeis?: PapelIA[]; porDente?: Record<number, OpcoesDente> }
async function cenario(tag: string, o: OpcoesCenario = {}): Promise<Cenario> {
  const emp = o.emp ?? AURORA, clientId = CLIENTE[emp]!, dentes = o.dentes ?? [11, 21], ordem = o.ordem ?? `OS-R3-${tag}`;
  const por: Record<number, ArquivosDente> = {};
  for (const fdi of dentes) por[fdi] = await gravarDente(tag, emp, clientId, fdi, o.porDente?.[fdi] ?? {});
  let casoId: number | null = null;
  como(emp);
  if (o.remessa !== false) {
    const pecas = dentes.map((fdi) => ({ fdi, exameId: por[fdi]!.exames.stl4, ...((fdi === 11 && dentes.includes(21)) ? { dependeDe: [21] } : (fdi === 21 && dentes.includes(11)) ? { dependeDe: [11] } : {}) }));
    const r = await request(app).post("/protetico/remessas").send({ laboratorioEmpresaId: o.lab ?? LAB, ordemRef: ordem, clienteRef: "Anderson M. (sintético)", servico: "Lente de contato", pecas });
    expect(r.status).toBe(201); casoId = r.body.casoId;
  }
  await rodarIAs(emp, ordem, dentes, o.papeis);
  como(emp);
  return { tag, emp, clientId, ordem, casoId, dentes: por };
}
const corpoExp = (c: Cenario, fdi: number, extra: object = {}) => ({ clientId: c.clientId, ordemRef: c.ordem, fdi, perfil: "exp", slots: c.dentes[fdi]!.ids, ...extra });
const montarExp = (c: Cenario, fdi: number, extra: object = {}) => { como(c.emp); return request(app).post("/odonto/manifestos").send(corpoExp(c, fdi, extra)); };
const conferir = (emp: number, id: number, fdi: number) => { como(emp); return request(app).post(`/odonto/manifestos/${id}/conferir-saida`).send({ fdi }); };
const falhas = (m: any): string[] => (m.verificacoes as Array<{ codigo: string; ok: boolean | null }>).filter((v) => v.ok === false).map((v) => v.codigo).sort();
const codigos = (r: any): string[] => (r.body.bloqueios as Array<{ codigo: string }>).map((x) => x.codigo);
const caminho = async (tabela: "odonto_exames" | "odonto_resultados_3d", id: number): Promise<string> => (await pg.pool.query(`SELECT storage_path FROM ${tabela} WHERE id = $1`, [id])).rows[0].storage_path;
const caminhoDe = (s: Slot, id: number) => caminho(s.startsWith("stl") ? "odonto_exames" : "odonto_resultados_3d", id);
/** Muda UM byte do cabeçalho/texto de gerador sem estragar a geometria: o arquivo continua válido, mas o hash muda. */
const alterarUmByte = (b: Buffer): Buffer => { const c = Buffer.from(b); const i = c.indexOf("PAX"); c[i] = "Q".charCodeAt(0); return c; };
/** Cenário legado (6 posições, GLB do E1 sem finalidade). */
async function cenarioLegado(tag: string, emp = AURORA) {
  const clientId = CLIENTE[emp]!, ordem = `OS-R3L-${tag}`, fdi = 11;
  const d = await gravarDente(tag, emp, clientId, fdi, { semFinalidade: ["glb1", "glb2", "glb3", "glb4"] });
  como(emp);
  const outro = await exame(emp, clientId, `${tag}-21-viz.stl`, stlBinario(caixa([36, 15, 3], [8, 6, 0.6]), `PAX sintetico ${tag} viz`));
  const r = await request(app).post("/protetico/remessas").send({ laboratorioEmpresaId: LAB, ordemRef: ordem, clienteRef: "Anderson M. (sintético)", servico: "Lente de contato", pecas: [{ fdi, exameId: d.exames.stl4, dependeDe: [21] }, { fdi: 21, exameId: outro, dependeDe: [fdi] }] });
  expect(r.status).toBe(201);
  await rodarIAs(emp, ordem, [11, 21]);
  como(emp);
  const slots = { stl1: d.ids.stl1, stl2: d.ids.stl2, stl3: d.ids.stl3, stl4: d.ids.stl4, glb1: d.ids.glb1, glb2: d.ids.glb2 };
  return { d, ordem, fdi, emp, clientId, slots, casoId: r.body.casoId as number, corpo: { clientId, ordemRef: ordem, fdi, slots } };
}
/** Refaz o GLB com o bloco JSON alterado (tamanhos e preenchimento recalculados). */
const reempacotar = (g: Buffer, mut: (j: any) => void): Buffer => {
  const tj = g.readUInt32LE(12), j = JSON.parse(g.toString("utf8", 20, 20 + tj)); mut(j);
  let nj = Buffer.from(JSON.stringify(j)); nj = Buffer.concat([nj, Buffer.alloc(((nj.length + 3) & ~3) - nj.length, 0x20)]);
  const resto = g.subarray(20 + tj), cab = Buffer.from(g.subarray(0, 20));
  cab.writeUInt32LE(nj.length, 12); cab.writeUInt32LE(20 + nj.length + resto.length, 8);
  return Buffer.concat([cab, nj, resto]);
};
/** GLB com DOIS nós de nomes diferentes apontando para a MESMA malha: duas etiquetas, uma só camada real. */
function glbDuasEtiquetas(tris: Tri[]): Buffer {
  const pos = new Float32Array(tris.length * 9), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  tris.forEach((t, i) => t.forEach((v, j) => v.forEach((c, k) => { pos[i * 9 + j * 3 + k] = c; min[k] = Math.min(min[k]!, c); max[k] = Math.max(max[k]!, c); })));
  const bin = Buffer.from(pos.buffer);
  return glbBruto(jsonGlb({ scenes: [{ nodes: [0, 1] }], nodes: [{ mesh: 0, name: "dente" }, { mesh: 0, name: "gengiva" }], buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: tris.length * 3, type: "VEC3", min, max }] }), bin);
}

beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE empresas (id serial PRIMARY KEY, nome text)");
  await pg.pool.query("INSERT INTO empresas (nome) VALUES ('Laboratório Anderson (sintético)'),('Clínica Aurora (sintética)'),('Clínica Beta (sintética)'),('Laboratório Dois (sintético)')");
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
  await pg.pool.query(mig("pax-odonto-e1-r3.sql"));
  await pg.pool.query(mig("pax-odonto-e1-r3.sql")); // repetível
  await pg.pool.query(mig("pax-e1-24f-rodadas.sql")); await pg.pool.query(mig("pax-e1-24g-identidade-orcamento.sql")); // 24G: camadas com papel no GLB
  await pg.pool.query(mig("pax-e1-24h-vinculo-peca.sql")); // 24H: vínculo da peça reconstruída (o manifesto EXP o revalida)
  // PM-MED-01: a visibilidade do cofre consulta o vínculo PaxCare; o banco descartável precisa da tabela (vazia)
  await pg.pool.query("CREATE TABLE IF NOT EXISTS paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')");
  for (const lab of [LAB, LAB2]) {
    await pg.pool.query(`INSERT INTO protetico_modulos (empresa_id, chave, nome, descricao, estado, ordem, perfis) VALUES (${lab},'base','Base','x','ativo',1,'{}')`);
    await pg.pool.query(`INSERT INTO protetico_etapas (empresa_id, ordem, rotulo) VALUES (${lab},0,'Recebido'),(${lab},1,'Ajuste e aprovação'),(${lab},2,'Na fresadora'),(${lab},3,'Pronto')`);
    await pg.pool.query("UPDATE protetico_etapas SET exige_aceite = true, exige_peca_vinculada = true WHERE empresa_id = $1 AND ordem = 1", [lab]); // aceite POR DENTE ligado na etapa de aprovação
  }
  await parametro("aceita_duble_homologacao", 1);
  await parametro("perfil_exp_habilitado", 1);
  await pg.pool.query("INSERT INTO odonto_manifesto_perfil_empresa (empresa_id, perfil, ativo) VALUES (2, 'exp', true)"); // só a Aurora está autorizada
  app.use((req, _res, next) => {
    (req as any).tenantContext = sessao === null ? { authenticated: false } : { authenticated: true, empresaId: sessao.empresaId, isPlatformOwner: sessao.dono === true, perfilPlataforma: "admin" };
    (req as any).collaborator = { professionalId: 7 };
    next();
  });
  app.use(criarRotasProtetico({ exec, armazenamento }));
  app.use(criarRotasOdonto({ exec, armazenamento, get provedorIA() { return provedorAtual; } }));
  como(1, true);
  for (const [lab, cli] of [[LAB, AURORA], [LAB, BETA], [LAB2, AURORA]] as const) expect((await request(app).post("/protetico/vinculos").send({ laboratorioEmpresaId: lab, clinicaEmpresaId: cli })).status).toBe(201);
}, 120_000);
afterAll(async () => { await pg?.stop(); });

// =====================================================================================================================
describe("R3 item 1 — contrato do perfil (estrito: nem uma posição a mais, nem a menos)", () => {
  it("DEPOIS: o perfil exp com 8 arquivos reais e distintos (4 STL + 4 GLB) gera manifesto 201, contrato 2, sem bloqueios", async () => {
    const c = await cenario("base");
    const ids = Object.values(c.dentes[11]!.ids);
    expect(new Set(ids).size).toBeGreaterThan(0);
    const hashes = OITO.map((k) => sha(c.dentes[11]!.bytes[k]));
    expect(new Set(hashes).size).toBe(8); // oito arquivos de conteúdo diferente
    const r = await montarExp(c, 11);
    expect(r.status).toBe(201);
    expect(r.body.perfil).toBe("exp"); expect(r.body.contratoVersao).toBe(2); expect(r.body.versao).toBe(1);
    expect(Object.keys(r.body.slots).sort()).toEqual([...OITO].sort());
    expect(falhas(r.body)).toEqual([]); expect(r.body.semBloqueios).toBe(true);
    const cod = (r.body.verificacoes as Array<{ codigo: string }>).map((v) => v.codigo);
    for (const k of GLBS) { expect(cod).toContain(`proveniencia_${k}`); expect(cod).toContain(`glb_superficie_${k}`); }
    for (const p of ["visao", "projeto", "auditoria"]) expect(cod).toContain(`papel_entrada_${p}`);
    expect(cod).toContain("papel_cadeia_projeto"); expect(cod).toContain("papel_cadeia_auditoria"); expect(cod).toContain("laboratorio_ativo");
  });
  it("decisões em SEQUÊNCIA no mesmo dente (aceita, recusa, aceita de novo) são todas gravadas (201) e formam uma cadeia: cada registro aponta para o anterior; nenhum é confundido com clique simultâneo", async () => {
    const c = await cenario("aceite-seq", { dentes: [11, 21] });
    como(LAB); expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`)).status).toBe(200);
    const aceita = { decisao: "aceita", caso: casoAnderson(), fdi: 21, versao: 1 }, recusa = { decisao: "recusada", fdi: 21, versao: 1, nota: "recusa em sequência de teste" };
    const r1 = await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send(aceita);
    const r2 = await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send(recusa);
    const r3 = await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send(aceita);
    expect([r1.status, r2.status, r3.status], JSON.stringify([r1.body, r2.body, r3.body])).toEqual([201, 201, 201]);
    const linhas = (await pg.pool.query("SELECT id, decisao, anterior_id FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 21 ORDER BY id", [c.casoId])).rows;
    expect(linhas.map((l: { decisao: string }) => l.decisao)).toEqual(["aceita", "recusada", "aceita"]);
    expect(linhas.map((l: { anterior_id: number }) => Number(l.anterior_id))).toEqual([0, Number(linhas[0].id), Number(linhas[1].id)]);
    // repetir a última decisão não acumula
    const r4 = await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send(aceita); expect(r4.status).toBe(200); expect(r4.body.repetido).toBe(true);
    expect(await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 21", [c.casoId])).toBe(3);
  });
  it("selo EXP calculado à mão pelo teste (sem usar a biblioteca) é igual ao selo do servidor: oito arquivos, papéis com ligação de entrada, finalidade e origem dos GLB e laboratório", async () => {
    const c = await cenario("golden-exp"); const r = await montarExp(c, 11); expect(r.status).toBe(201);
    const d = c.dentes[11]!;
    const slots = Object.fromEntries(OITO.map((k) => [k, { id: d.ids[k], sha256: sha(d.bytes[k]) }]));
    const linhas = (await pg.pool.query("SELECT DISTINCT ON (papel) papel, entrada_sha256, contrato_versao, modelo, origem_sha256 FROM odonto_ia_saidas WHERE empresa_id = $1 AND caso_chave = $2 ORDER BY papel, id DESC", [c.emp, c.ordem])).rows;
    const PA: PapelIA[] = ["visao", "projeto", "auditoria"];
    const saidaSha = (papel: PapelIA) => sha(Buffer.from(canon(papel === "visao" ? seg([11, 21]) : papel === "projeto" ? projetoIA([11, 21]) : auditoriaIA([11, 21])), "utf8"));
    const glbLinhas = Object.fromEntries(await Promise.all(GLBS.map(async (k) => [k, (await pg.pool.query("SELECT finalidade, origem_sha256 FROM odonto_resultados_3d WHERE id = $1", [d.ids[k]])).rows[0]] as const)));
    const esperado = {
      clientId: c.clientId, ordemRef: c.ordem, fdi: 11, slots,
      papeis: Object.fromEntries(PA.map((p) => [p, { saidaSha256: saidaSha(p), duble: true, provedor: "duble-r3" }])),
      peca: { versao: 1, sha256: sha(d.bytes.stl4) },
      exp: {
        perfil: "exp", contratoVersao: 2,
        glbs: Object.fromEntries(GLBS.map((k) => [k, { finalidade: glbLinhas[k]!.finalidade, origemSha256: glbLinhas[k]!.origem_sha256, paiSha256: sha(d.bytes[PAI[k]!]) }])),
        papeisVinculo: Object.fromEntries(PA.map((p) => { const l = linhas.find((x: { papel: string }) => x.papel === p)!; return [p, { entradaSha256: l.entrada_sha256, contratoVersao: Number(l.contrato_versao), modelo: l.modelo, origemSha256: l.origem_sha256 }]; })),
        pecaLab: { casoId: c.casoId, laboratorioEmpresaId: LAB, vinculoAtivo: true },
      },
    };
    expect(r.body.seloSha256).toBe(sha(Buffer.from(canon(esperado), "utf8")));
    for (const k of GLBS) { expect(glbLinhas[k]!.finalidade).toBe(k); expect(glbLinhas[k]!.origem_sha256).toBe(sha(d.bytes[PAI[k]!])); } // a origem gravada no envio é o hash do STL-pai de verdade
  });
  it("os 4 GLB reabrem e alinham: cada GLB lido de volta tem caixa e superfície conferidas contra o STL do seu próprio pai (resumo gravado)", async () => {
    const c = await cenario("reabre");
    const r = await montarExp(c, 11);
    expect(r.status).toBe(201);
    for (const k of GLBS) {
      const s = r.body.slots[k];
      expect(s.finalidade).toBe(k); expect(s.origemSha256).toBe(sha(c.dentes[11]!.bytes[PAI[k]!]));
      expect(s.superficie.maximoMm).toBeLessThanOrEqual(k === "glb4" || k === "glb3" ? 60 : 0.5);
    }
    expect(r.body.slots.glb1.superficie.maximoMm).toBeCloseTo(0, 6); // GLB1 leve: 12 triângulos que cobrem a mesma superfície dos 108 do STL1
    expect(r.body.slots.glb2.camadasReais).toBe(2);
    expect(r.body.slots.glb3.superficie.maximoStlParaGlbMm).toBeCloseTo(0, 6); // GLB3 contém o STL3 e tem margens/implante a mais
    expect(r.body.slots.glb3.superficie.maximoGlbParaStlMm).toBeGreaterThan(0.5); // o excesso do GLB3 é medido, não escondido
  });
  it("8 posições SEM perfil são recusadas (400) e nada é gravado; perfil desconhecido também", async () => {
    const c = await cenario("semperfil");
    const antes = await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem]);
    como(AURORA);
    const a = await request(app).post("/odonto/manifestos").send({ clientId: c.clientId, ordemRef: c.ordem, fdi: 11, slots: c.dentes[11]!.ids });
    expect(a.status).toBe(400); expect(a.body.error).toMatch(/Posição desconhecida em slots: "glb3"/);
    const b = await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { perfil: "exp2" }));
    expect(b.status).toBe(400); expect(b.body.error).toMatch(/Perfil desconhecido/);
    const d = await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { perfil: "legado" }));
    expect(d.status).toBe(400); // legado com 8 posições: nunca se adivinha o perfil pelo número de posições
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem])).toBe(antes);
  });
  it("exp exige EXATAMENTE 8 posições: com 7, com 9 e com posição de nome estranho é 400", async () => {
    const c = await cenario("oito");
    const ids = c.dentes[11]!.ids; como(AURORA);
    for (const k of OITO) {
      const { [k]: _fora, ...sete } = ids;
      const r = await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { slots: sete }));
      expect(r.status, `sem ${k}`).toBe(400); expect(r.body.error).toMatch(new RegExp(`posição ${k}`));
    }
    expect((await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { slots: { ...ids, glb5: 1 } }))).status).toBe(400);
    expect((await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { slots: { ...ids, stl5: 1 } }))).status).toBe(400);
    expect((await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { aprovado: true }))).status).toBe(400); // campo "aprovado" de quem envia nunca entra
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem])).toBe(0);
  });
  it("pacote incoerente: o mesmo arquivo em duas posições do mesmo tipo é recusado (400) antes de qualquer cálculo", async () => {
    const c = await cenario("dup"); const ids = c.dentes[11]!.ids; como(AURORA);
    for (const [a, b] of [["stl1", "stl2"], ["stl3", "stl4"], ["glb1", "glb2"], ["glb3", "glb4"]] as const) {
      const r = await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { slots: { ...ids, [b]: ids[a] } }));
      expect(r.status, `${a}=${b}`).toBe(400); expect(r.body.error).toMatch(/Pacote incoerente/);
    }
  });
  it("sem downgrade: depois de um manifesto exp, o mesmo dente não volta ao legado removendo posições (409) e nada é gravado", async () => {
    const c = await cenario("down"); const m = await montarExp(c, 11); expect(m.status).toBe(201);
    const ids = c.dentes[11]!.ids; como(AURORA);
    const r = await request(app).post("/odonto/manifestos").send({ clientId: c.clientId, ordemRef: c.ordem, fdi: 11, slots: { stl1: ids.stl1, stl2: ids.stl2, stl3: ids.stl3, stl4: ids.stl4, glb1: ids.glb1, glb2: ids.glb2 } });
    expect(r.status).toBe(409); expect(r.body.error).toMatch(/não é permitido/);
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1 AND fdi = 11", [c.ordem])).toBe(1);
  });
  it("interruptor global desligado ou clínica não autorizada: 403, nada é calculado (a Beta não está autorizada)", async () => {
    const c = await cenario("beta", { emp: BETA });
    const r = await montarExp(c, 11); expect(r.status).toBe(403); expect(r.body.error).toMatch(/não está autorizado/);
    await pg.pool.query("INSERT INTO odonto_manifesto_perfil_empresa (empresa_id, perfil, ativo) VALUES (3, 'exp', true)");
    await parametro("perfil_exp_habilitado", 0);
    try {
      expect((await montarExp(c, 11)).status).toBe(403); // global desligado vence a autorização da clínica
      const a = await cenario("globaloff"); expect((await montarExp(a, 11)).status).toBe(403);
    } finally { await parametro("perfil_exp_habilitado", 1); }
    expect((await montarExp(c, 11)).status).toBe(201);
    await pg.pool.query("UPDATE odonto_manifesto_perfil_empresa SET ativo = false WHERE empresa_id = 3");
    expect((await montarExp(c, 11)).status).toBe(403);
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE empresa_id = 3")).toBe(1);
  });
  it("repetir o mesmo pedido devolve o mesmo manifesto (200, repetido) e não cria versão nova", async () => {
    const c = await cenario("rep"); const a = await montarExp(c, 11), b = await montarExp(c, 11);
    expect(a.status).toBe(201); expect(b.status).toBe(200); expect(b.body.repetido).toBe(true); expect(b.body.id).toBe(a.body.id); expect(b.body.seloSha256).toBe(a.body.seloSha256);
  });
  it("duas abas montando ao mesmo tempo o mesmo manifesto exp: uma grava (201), a outra recebe o mesmo registro (200); só existe uma linha", async () => {
    const c = await cenario("conc");
    como(AURORA);
    const [a, b] = await Promise.all([montarExp(c, 11), montarExp(c, 11)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]); expect(a.body.id).toBe(b.body.id);
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1 AND fdi = 11", [c.ordem])).toBe(1);
  });
});

// =====================================================================================================================
describe("R3 item 1 — o perfil LEGADO continua IDENTICO ao E1 (golden independente + cópia congelada do E1)", () => {
  it("selo legado calculado à mão pelo teste (sem usar a biblioteca) é igual ao selo do servidor, e as chaves são exatamente as do E1", async () => {
    const L = await cenarioLegado("gold");
    const r = await request(app).post("/odonto/manifestos").send(L.corpo);
    expect(r.status).toBe(201); expect(r.body.perfil).toBe("legado"); expect(r.body.contratoVersao).toBe(1);
    const sha4 = (k: keyof typeof L.slots) => sha(L.d.bytes[k]);
    const saidaSha = (papel: PapelIA) => sha(Buffer.from(canon(papel === "visao" ? seg([11, 21]) : papel === "projeto" ? projetoIA([11, 21]) : auditoriaIA([11, 21])), "utf8"));
    const esperado = {
      clientId: L.clientId, ordemRef: L.ordem, fdi: 11,
      slots: Object.fromEntries((Object.keys(L.slots) as Array<keyof typeof L.slots>).map((k) => [k, { id: L.slots[k], sha256: sha4(k) }])),
      papeis: Object.fromEntries((["visao", "projeto", "auditoria"] as PapelIA[]).map((p) => [p, { saidaSha256: saidaSha(p), duble: true, provedor: "duble-r3" }])),
      peca: { versao: 1, sha256: sha(L.d.bytes.stl4) },
    };
    expect(r.body.seloSha256).toBe(sha(Buffer.from(canon(esperado), "utf8")));
    expect(Object.keys(L.slots).sort()).toEqual(["glb1", "glb2", "stl1", "stl2", "stl3", "stl4"]);
    expect(Object.keys(r.body.slots).sort()).toEqual(["glb1", "glb2", "stl1", "stl2", "stl3", "stl4"]);
    for (const p of ["visao", "projeto", "auditoria"]) expect(Object.keys(r.body.papeis[p]).sort()).toEqual(["duble", "estado", "fdis", "gravadoSha256", "provedor", "saidaSha256"]); // nenhum campo novo no legado
    const cod = (r.body.verificacoes as Array<{ codigo: string }>).map((v) => v.codigo);
    expect(cod.some((x) => /^glb_superficie|^glb_caixa|^proveniencia_glb[34]|^papel_entrada|^papel_cadeia|^laboratorio_ativo|^perfil_exp/.test(x))).toBe(false); // nenhuma verificação do exp vaza para o legado
    expect(cod).toContain("proveniencia_glb1"); expect(cod).toContain("glb2_camadas");
  });
  it("mesmos dados, E1 congelado primeiro e código novo depois: o novo reconhece o registro do E1 como REPETIDO (mesmo selo e mesmas verificações)", async () => {
    const L = await cenarioLegado("e1antes");
    const velho = await montarManifestoE1Antigo(exec, armazenamento, L.emp, 7, L.corpo);
    expect(velho.repetido).toBe(false);
    const novo = await request(app).post("/odonto/manifestos").send(L.corpo);
    expect(novo.status).toBe(200); expect(novo.body.repetido).toBe(true); expect(novo.body.id).toBe(velho.id); expect(novo.body.seloSha256).toBe(velho.seloSha256);
    expect(novo.body.perfil).toBe("legado"); expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [L.ordem])).toBe(1);
  });
  it("mesmos dados, código novo primeiro e E1 congelado depois: o E1 reconhece o registro do novo como REPETIDO", async () => {
    const L = await cenarioLegado("e1depois");
    const novo = await request(app).post("/odonto/manifestos").send(L.corpo); expect(novo.status).toBe(201);
    const velho = await montarManifestoE1Antigo(exec, armazenamento, L.emp, 7, L.corpo);
    expect(velho.repetido).toBe(true); expect(velho.id).toBe(novo.body.id); expect(velho.seloSha256).toBe(novo.body.seloSha256);
  });
  it("legado recusa posições do exp (glb3, glb4) e continua aceitando 6 posições com GLB do E1 (sem finalidade)", async () => {
    const L = await cenarioLegado("recusa"); como(AURORA);
    const r = await request(app).post("/odonto/manifestos").send({ ...L.corpo, slots: { ...L.slots, glb3: L.d.ids.glb3 } });
    expect(r.status).toBe(400); expect(r.body.error).toMatch(/Posição desconhecida em slots: "glb3"/);
    expect((await request(app).post("/odonto/manifestos").send(L.corpo)).status).toBe(201);
  });
  it("conferir saída do legado sem mudança: permitida, classificação 'nenhuma'", async () => {
    const L = await cenarioLegado("conf"); const m = await request(app).post("/odonto/manifestos").send(L.corpo);
    const r = await conferir(L.emp, m.body.id, 11);
    expect(r.status).toBe(200); expect(r.body.saidaPermitida).toBe(true); expect(r.body.classificacao).toBe("nenhuma"); expect(r.body.perfil).toBe("legado");
  });
});

// =====================================================================================================================
describe("R3 item 1 — falha em CADA UM dos 8 slots (montar e conferir saída), um de cada vez", () => {
  it("arquivo alterado depois do selo: cada um dos 8 slots, sozinho, bloqueia a saída inteira; a classificação diz se foi só visual ou troca da peça; restaurado, volta a liberar", async () => {
    const c = await cenario("oito-falhas"); const m = await montarExp(c, 11); expect(m.status).toBe(201); expect(m.body.semBloqueios).toBe(true);
    const base = await conferir(AURORA, m.body.id, 11); expect(base.status).toBe(200); expect(base.body.saidaPermitida).toBe(true);
    for (const k of OITO) {
      const cam = await caminhoDe(k, c.dentes[11]!.ids[k]), original = memoria.get(cam)!;
      memoria.set(cam, alterarUmByte(original));
      try {
        const r = await conferir(AURORA, m.body.id, 11);
        expect(r.status, k).toBe(409); expect(r.body.saidaPermitida, k).toBe(false);
        expect(codigos(r), k).toContain(`hash_${k}`); expect(codigos(r), k).toContain("selo_divergente");
        expect((r.body.diferencas as string[]).some((d) => d.startsWith(`arquivo_trocado:${k} `)), k).toBe(true);
        expect(r.body.classificacao, k).toBe(k === "stl4" ? "troca_da_peca" : k.startsWith("glb") ? "somente_visual" : "outra");
        for (const outro of OITO.filter((x) => x !== k)) expect(codigos(r), `${k} não pode acusar ${outro}`).not.toContain(`hash_${outro}`);
        if (k.startsWith("stl")) expect(codigos(r), k).toContain(`proveniencia_glb${k.slice(3)}`); // o STL pai mudou: o GLB filho perde a origem
      } finally { memoria.set(cam, original); }
    }
    const volta = await conferir(AURORA, m.body.id, 11); expect(volta.status).toBe(200); expect(volta.body.saidaPermitida).toBe(true);
  });
  it("arquivo sumido do armazenamento: cada um dos 8 slots, sozinho, vira 'arquivo indisponível' e bloqueia", async () => {
    const c = await cenario("sumiu"); const m = await montarExp(c, 11);
    for (const k of OITO) {
      const cam = await caminhoDe(k, c.dentes[11]!.ids[k]), original = memoria.get(cam)!; memoria.delete(cam);
      try { const r = await conferir(AURORA, m.body.id, 11); expect(r.status, k).toBe(409); expect(codigos(r), k).toContain(`arquivo_${k}`); }
      finally { memoria.set(cam, original); }
    }
  });
  it("na montagem: STL do slot trocado por outro STL válido da mesma clínica quebra a origem do GLB filho (um por STL)", async () => {
    const c = await cenario("troca-stl"); const outra = await cenario("troca-stl-b", { dentes: [11, 21] });
    const ids = c.dentes[11]!.ids;
    for (const k of STLS) {
      const r = await montarExp(c, 11, { slots: { ...ids, [k]: outra.dentes[11]!.ids[k] } });
      expect(r.status, k).toBe(201); expect(r.body.semBloqueios, k).toBe(false);
      expect(falhas(r.body), k).toContain(`proveniencia_glb${k.slice(3)}`);
    }
  });
  it("na montagem: GLB do slot trocado por GLB de mesma finalidade de OUTRO dente/ordem, ou por GLB sem finalidade, bloqueia (um por GLB)", async () => {
    const c = await cenario("troca-glb"); const outra = await cenario("troca-glb-b"); const ids = c.dentes[11]!.ids;
    const semFin = await cenario("troca-glb-c", { porDente: { 11: { semFinalidade: ["glb1", "glb2", "glb3", "glb4"] } } });
    for (const k of GLBS) {
      const a = await montarExp(c, 11, { slots: { ...ids, [k]: outra.dentes[11]!.ids[k] } });
      expect(a.status, k).toBe(201); expect(falhas(a.body), `outro ${k}`).toContain(`proveniencia_${k}`);
      const b = await montarExp(c, 11, { slots: { ...ids, [k]: semFin.dentes[11]!.ids[k] } });
      expect(b.status, k).toBe(201); expect(falhas(b.body), `sem finalidade ${k}`).toContain(`proveniencia_${k}`);
      expect((b.body.verificacoes as any[]).find((v) => v.codigo === `proveniencia_${k}`).detalhe).toMatch(/sem finalidade/);
    }
  });
  it("na montagem: posição trocada de lugar (o GLB de uma finalidade na posição de outra) é recusada pela finalidade gravada", async () => {
    const c = await cenario("cruzado"); const ids = c.dentes[11]!.ids;
    const r = await montarExp(c, 11, { slots: { ...ids, glb1: ids.glb2, glb2: ids.glb1 } });
    expect(r.status).toBe(201); expect(falhas(r.body)).toEqual(expect.arrayContaining(["proveniencia_glb1", "proveniencia_glb2"]));
    expect((r.body.verificacoes as any[]).find((v) => v.codigo === "proveniencia_glb1").detalhe).toMatch(/finalidade glb2, não para glb1/);
  });
  it("arquivo de outra clínica em qualquer um dos 8 slots: 404, nada gravado (isolamento por empresa)", async () => {
    const c = await cenario("dona"); const beta = await cenario("dona-beta", { emp: BETA, dentes: [11, 21] });
    for (const k of OITO) {
      const r = await montarExp(c, 11, { slots: { ...c.dentes[11]!.ids, [k]: beta.dentes[11]!.ids[k] } });
      expect(r.status, k).toBe(404);
    }
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1", [c.ordem])).toBe(0);
  });
});

// =====================================================================================================================
describe("R3 item 1 — geometria dos GLB: a caixa igual não basta (superfície, espelho, unidade, camadas)", () => {
  it("vértice interior deslocado 1,5 mm no GLB2 (caixa idêntica): a caixa passa e a SUPERFÍCIE reprova", async () => {
    const grade = caixaGrade([10, 10, 2], [20, 15, 8], 4);
    const mexido = mapearVertices(grade, (v) => (v[2] === 10 && v[0] > 10 && v[0] < 30 && v[1] > 10 && v[1] < 25 ? [v[0], v[1], v[2] - 1.5] as V3 : v));
    const bom = glb2Particionado(grade), ruim = glb2Particionado(mexido);
    const cBom = await cenario("sup-bom", { porDente: { 11: { troca: { stl2: stlBinario(grade, "PAX sintetico grade-bom"), glb2: bom } } } });
    const cRuim = await cenario("sup-ruim", { porDente: { 11: { troca: { stl2: stlBinario(grade, "PAX sintetico grade-ruim"), glb2: ruim } } } });
    const a = await montarExp(cBom, 11), b = await montarExp(cRuim, 11);
    expect(a.status).toBe(201); expect(falhas(a.body)).toEqual([]);
    expect(b.status).toBe(201); expect([...falhas(b.body)].sort()).toEqual(["glb2_particao", "glb_superficie_glb2"]); // 24G: a regra mais estrita (partição exata) também reprova o vértice deslocado; a superfície continua reprovando
    expect(b.body.slots.glb2.superficie.maximoMm).toBeGreaterThan(1.4);
    const v = (b.body.verificacoes as any[]).find((x) => x.codigo === "glb_caixa_glb2"); expect(v.ok).toBe(true);
  });
  it("GLB3 espelhado (mesma caixa, forma trocada) reprova pela cobertura do STL3; GLB4 em metros reprova pela caixa e a superfície nem é comparada", async () => {
    const CUNHA = cunha([25, 15, 3], [8, 6, 1]);
    const espelho = mapearVertices(CUNHA, ([x, y, z]) => [2 * 29 - x, y, z] as V3); // espelho em x pelo centro da caixa (29): mesma caixa, forma diferente
    const c3 = await cenario("espelho", { porDente: { 11: { troca: { stl3: stlBinario(CUNHA, "PAX sintetico cunha"), glb3: paraGlb([...espelho], "projeto-espelhado") } } } });
    const r3 = await montarExp(c3, 11);
    expect(r3.status).toBe(201); expect(falhas(r3.body)).toContain("glb_superficie_glb3"); expect((r3.body.verificacoes as any[]).find((x) => x.codigo === "glb_caixa_glb3").ok).toBe(true);
    const metros = paraGlb(mapearVertices(desloca(PECA, 0), ([x, y, z]) => [x / 1000, y / 1000, z / 1000] as V3), "apresentacao-em-metros");
    const c4 = await cenario("metros", { porDente: { 11: { troca: { glb4: metros } } } });
    const r4 = await montarExp(c4, 11);
    expect(r4.status).toBe(201); expect(falhas(r4.body)).toContain("glb_caixa_glb4");
    expect((r4.body.verificacoes as any[]).find((x) => x.codigo === "glb_superficie_glb4").detalhe).toMatch(/Não comparada/); // caixa errada: nem varre a superfície
  });
  it("GLB1 em escala 1000x errada reprova (glb1_vs_stl1); GLB2 com duas etiquetas na mesma malha NÃO conta como duas camadas", async () => {
    const c1 = await cenario("g1escala", { porDente: { 11: { troca: { glb1: paraGlb(mapearVertices(ARCADA, ([x, y, z]) => [x * 1000, y * 1000, z * 1000] as V3), "arcada-escala") } } } });
    const r1 = await montarExp(c1, 11); expect(r1.status).toBe(201); expect(falhas(r1.body)).toContain("glb1_vs_stl1");
    const c2 = await cenario("g2etiq", { porDente: { 11: { troca: { glb2: glbDuasEtiquetas(desloca(ESTUDO, 0)) } } } });
    const r2 = await montarExp(c2, 11); expect(r2.status).toBe(201); expect([...falhas(r2.body)].sort()).toEqual(["glb2_camadas", "glb2_particao"]); // 24G: duas etiquetas na mesma malha também não são partição
    expect(r2.body.slots.glb2.camadasReais).toBe(1); expect(r2.body.slots.glb2.camadas.length).toBe(2);
  });
  it("GLB com limites mínimo/máximo declarados FALSOS: o envio é recusado (422) antes de gravar e de medir consumo; com o parâmetro desligado entra, e o manifesto bloqueia", async () => {
    const base = glbMinimo(desloca(ESTUDO, 0), ["dente", "gengiva"]);
    const falso = reempacotar(base, (j) => { j.accessors[0].max = [30, 25, 40]; }); // declara altura 40 sem ter vértice lá
    const c = await cenario("falso"); const pai = c.dentes[11]!.exames.stl2;
    const antes = { g: await n("SELECT count(*) AS n FROM odonto_resultados_3d"), u: await n("SELECT count(*) AS n FROM odonto_consumo WHERE operacao = 'resultado_3d_glb'") };
    como(AURORA);
    const r = await request(app).post(`/odonto/exames/${pai}/resultados-3d?tipo=glb&finalidade=glb2`).set("Content-Type", "application/octet-stream").send(falso);
    expect(r.status).toBe(422); expect(r.body.error).toMatch(/Nada foi gravado/);
    expect({ g: await n("SELECT count(*) AS n FROM odonto_resultados_3d"), u: await n("SELECT count(*) AS n FROM odonto_consumo WHERE operacao = 'resultado_3d_glb'") }).toEqual(antes);
    await parametro("glb_recusar_invalido_no_envio", 0);
    try {
      const ok = await request(app).post(`/odonto/exames/${pai}/resultados-3d?tipo=glb&finalidade=glb2`).set("Content-Type", "application/octet-stream").send(falso);
      expect(ok.status).toBe(201); // reversível: parâmetro em 0 volta ao comportamento do E1
      const ids = { ...c.dentes[11]!.ids, glb2: ok.body.id };
      const m = await montarExp(c, 11, { slots: ids });
      expect(m.status).toBe(201); expect(m.body.semBloqueios).toBe(false); expect(falhas(m.body)).toContain("glb_glb2");
      expect((m.body.verificacoes as any[]).find((v) => v.codigo === "glb_glb2").detalhe).toMatch(/não batem com os limites declarados/);
    } finally { await parametro("glb_recusar_invalido_no_envio", 1); }
  });
});

// =====================================================================================================================
describe("R3 item 1 — rota de envio do GLB: finalidade, origem recalculada pelo servidor e limites", () => {
  it("finalidade inválida (400), finalidade em tipo que não é glb (400), exame pai que não é STL (400); origem NUNCA vem do cliente", async () => {
    const c = await cenario("envio"); const pai = c.dentes[11]!.exames.stl3; como(AURORA);
    const glb = c.dentes[11]!.bytes.glb3;
    const post = (q: string, corpo: Buffer = glb) => request(app).post(`/odonto/exames/${pai}/resultados-3d?${q}`).set("Content-Type", "application/octet-stream").send(corpo);
    expect((await post("tipo=glb&finalidade=glb9")).status).toBe(400);
    expect((await post("tipo=segmentacao&finalidade=glb3")).status).toBe(400);
    const ok = await post(`tipo=glb&finalidade=glb3&origem=${"f".repeat(64)}&origemSha256=${"e".repeat(64)}`);
    expect(ok.status).toBe(201);
    const l = (await pg.pool.query("SELECT finalidade, origem_sha256 FROM odonto_resultados_3d WHERE id = $1", [ok.body.id])).rows[0];
    expect(l.finalidade).toBe("glb3"); expect(l.origem_sha256).toBe(sha(c.dentes[11]!.bytes.stl3)); // calculado lendo os bytes reais do exame pai
    const naoStl = await exame(AURORA, 1, "r3-nao-stl.stl", stlBinario(caixa([0, 0, 0], [5, 5, 5]), "PAX sintetico nao-stl"));
    const camNaoStl = await caminho("odonto_exames", naoStl), bomStl = memoria.get(camNaoStl)!;
    memoria.set(camNaoStl, Buffer.from("isto não é um STL, é texto simples e comprido o bastante"));
    try {
      const r = await request(app).post(`/odonto/exames/${naoStl}/resultados-3d?tipo=glb&finalidade=glb3`).set("Content-Type", "application/octet-stream").send(glb);
      expect(r.status).toBe(400); expect(r.body.error).toMatch(/não é um STL válido|STL incompleto|sem geometria/);
    } finally { memoria.set(camNaoStl, bomStl); }
    memoria.set(camNaoStl, alterarUmByte(bomStl)); // STL válido, mas diferente do que foi registrado: a origem não pode ser atestada
    try {
      const r = await request(app).post(`/odonto/exames/${naoStl}/resultados-3d?tipo=glb&finalidade=glb3`).set("Content-Type", "application/octet-stream").send(glb);
      expect(r.status).toBe(409); expect(r.body.error).toMatch(/não confere com o hash registrado/);
    } finally { memoria.set(camNaoStl, bomStl); }
    expect(await n("SELECT count(*) AS n FROM odonto_resultados_3d WHERE exame_id = $1", [naoStl])).toBe(0);
  });
  it("sem finalidade o envio continua como no E1 (colunas novas ficam nulas); GLB só 'não verificável' (animação) continua aceito e visualizável", async () => {
    const c = await cenario("envio-e1"); const pai = c.dentes[11]!.exames.stl1; como(AURORA);
    const r = await request(app).post(`/odonto/exames/${pai}/resultados-3d?tipo=glb`).set("Content-Type", "application/octet-stream").send(c.dentes[11]!.bytes.glb1);
    expect(r.status).toBe(201);
    const l = (await pg.pool.query("SELECT finalidade, origem_sha256 FROM odonto_resultados_3d WHERE id = $1", [r.body.id])).rows[0]; expect(l.finalidade).toBeNull(); expect(l.origem_sha256).toBeNull();
    const anim = reempacotar(c.dentes[11]!.bytes.glb1, (j) => { j.animations = [{ channels: [], samplers: [] }]; });
    expect((await request(app).post(`/odonto/exames/${pai}/resultados-3d?tipo=glb`).set("Content-Type", "application/octet-stream").send(anim)).status).toBe(201);
  });
  it("a Beta não envia GLB para exame da Aurora (404)", async () => {
    const c = await cenario("envio-iso"); como(BETA);
    const r = await request(app).post(`/odonto/exames/${c.dentes[11]!.exames.stl1}/resultados-3d?tipo=glb&finalidade=glb1`).set("Content-Type", "application/octet-stream").send(c.dentes[11]!.bytes.glb1);
    expect(r.status).toBe(404);
  });
});

// =====================================================================================================================
describe("R3 item 1 — cada execução de IA ligada à própria entrada e à cadeia visão -> projeto -> auditoria (só no exp)", () => {
  it("cada papel grava hash da entrada, versão do contrato, modelo e (projeto/auditoria) o hash da saída que o antecedeu", async () => {
    const c = await cenario("ia"); const m = await montarExp(c, 11);
    const linhas = (await pg.pool.query("SELECT papel, entrada_sha256, contrato_versao, modelo, origem_sha256, saida_sha256 FROM odonto_ia_saidas WHERE caso_chave = $1 ORDER BY id", [c.ordem])).rows;
    expect(linhas.map((x: { papel: string }) => x.papel)).toEqual(["visao", "projeto", "auditoria"]);
    const [v, p, a] = linhas;
    expect(v.entrada_sha256).toBe(hashDe(entradaIA("visao", c.ordem, [11, 21]))); expect(v.origem_sha256).toBeNull();
    expect(p.entrada_sha256).toBe(hashDe(entradaIA("projeto", c.ordem, [11, 21]))); expect(p.origem_sha256).toBe(v.saida_sha256);
    expect(a.entrada_sha256).toBe(hashDe(entradaIA("auditoria", c.ordem, [11, 21]))); expect(a.origem_sha256).toBe(p.saida_sha256);
    for (const x of linhas) { expect(x.contrato_versao).toBe(1); expect(x.modelo).toBe("modelo-sintetico-1"); }
    expect(m.body.papeis.projeto.entradaSha256).toBe(p.entrada_sha256);
  });
  it("projeto alimentado com uma segmentação DIFERENTE da que a visão gravou: a cadeia reprova e só ela (papel_cadeia_projeto)", async () => {
    const c = await cenario("cadeia-p", { papeis: ["visao"] });
    como(AURORA); dentesIA = [11, 21]; provedorAtual = dubleIA();
    expect((await rodarIA(c.ordem, "projeto", [11, 21], { segmentacao: seg([11, 21], "b") })).body.estado).toBe("executado");
    expect((await rodarIA(c.ordem, "auditoria", [11, 21])).body.estado).toBe("executado");
    const m = await montarExp(c, 11); expect(m.status).toBe(201); expect(falhas(m.body)).toEqual(["papel_cadeia_projeto"]);
    expect((m.body.verificacoes as any[]).find((v) => v.codigo === "papel_cadeia_projeto").detalhe).toMatch(/NÃO foi alimentada/);
  });
  it("auditoria alimentada com um projeto que não é o gravado: reprova só papel_cadeia_auditoria; legado com os mesmos dados não olha a cadeia", async () => {
    const c = await cenario("cadeia-a", { papeis: ["visao", "projeto"] });
    como(AURORA); dentesIA = [11, 21]; provedorAtual = dubleIA();
    expect((await rodarIA(c.ordem, "auditoria", [11, 21], { projeto: projetoIA([11, 21], "outra") })).body.estado).toBe("executado");
    const m = await montarExp(c, 11); expect(falhas(m.body)).toEqual(["papel_cadeia_auditoria"]);
    const ids = c.dentes[11]!.ids;
    const leg = await request(app).post("/odonto/manifestos").send({ clientId: c.clientId, ordemRef: c.ordem, fdi: 11, slots: { stl1: ids.stl1, stl2: ids.stl2, stl3: ids.stl3, stl4: ids.stl4, glb1: ids.glb1, glb2: ids.glb2 } });
    expect(leg.status).toBe(409); // já existe manifesto exp para este dente: sem downgrade
  });
  it("execução de IA anterior ao R3 (sem hash de entrada, sem contrato, sem modelo) vale no legado e é recusada no exp", async () => {
    const c = await cenario("ia-velha", { papeis: ["projeto", "auditoria"] });
    const saida = seg([11, 21]);
    await pg.pool.query(`INSERT INTO odonto_ia_saidas (empresa_id, caso_chave, papel, saida, saida_sha256, provedor_identificacao, duble, fdis) VALUES ($1,$2,'visao',$3::jsonb,$4,'duble-r3',true,ARRAY[]::int[])`, [AURORA, c.ordem, JSON.stringify(saida), hashDe(saida)]);
    const m = await montarExp(c, 11); expect(m.status).toBe(201);
    expect(falhas(m.body)).toContain("papel_entrada_visao"); expect(m.body.semBloqueios).toBe(false);
    expect((m.body.verificacoes as any[]).find((v) => v.codigo === "papel_entrada_visao").detalhe).toMatch(/anterior ao R3/);
  });
  it("papel ausente em qualquer um dos três bloqueia no exp, um de cada vez; modelo sem nome também", async () => {
    for (const faltando of ["visao", "projeto", "auditoria"] as PapelIA[]) {
      const c = await cenario(`ia-falta-${faltando}`, { papeis: (["visao", "projeto", "auditoria"] as PapelIA[]).filter((p) => p !== faltando) });
      const m = await montarExp(c, 11); expect(m.status).toBe(201); expect(falhas(m.body)).toContain(`papel_${faltando}`); expect(m.body.semBloqueios).toBe(false);
    }
    como(AURORA); const c = await cenario("ia-sem-modelo", { papeis: [] });
    dentesIA = [11, 21]; provedorAtual = dubleIA("duble-sem-modelo", null);
    for (const p of ["visao", "projeto", "auditoria"] as PapelIA[]) expect((await rodarIA(c.ordem, p, [11, 21])).body.estado).toBe("executado");
    expect((await pg.pool.query("SELECT DISTINCT modelo FROM odonto_ia_saidas WHERE caso_chave = $1", [c.ordem])).rows[0].modelo).toBe("duble-sem-modelo"); // sem modelo declarado grava a identificação do provedor
    expect(falhas((await montarExp(c, 11)).body)).toEqual([]);
  });
  it("dublê só vale com a homologação sintética ligada: desligada, os três papéis bloqueiam o exp", async () => {
    const c = await cenario("duble"); await parametro("aceita_duble_homologacao", 0);
    try { const m = await montarExp(c, 11); expect(m.status).toBe(201); expect(falhas(m.body)).toEqual(["papel_duble_auditoria", "papel_duble_projeto", "papel_duble_visao"]); }
    finally { await parametro("aceita_duble_homologacao", 1); }
  });
});

// =====================================================================================================================
describe("R3 item 1 — duas clínicas, 11/21 e 46 independente, 11 -> 48, versões e duas abas", () => {
  it("duas clínicas sintéticas: a Beta não lê, não confere e não vê manifesto da Aurora (404) e não herda a autorização", async () => {
    const c = await cenario("isolamento"); const m = await montarExp(c, 11); como(BETA);
    expect((await request(app).get(`/odonto/manifestos/${m.body.id}`)).status).toBe(404);
    expect((await conferir(BETA, m.body.id, 11)).status).toBe(404);
    const r = await request(app).post("/odonto/manifestos").send(corpoExp(c, 11)); expect([403, 404]).toContain(r.status);
  });
  it("11/21 e 46: V2 do 11 muda o 11 e o 21 (dependentes), mas o 46 fica intacto — aceite, selo e saída", async () => {
    const c = await cenario("independente", { dentes: [11, 21, 46] });
    const m11 = await montarExp(c, 11), m21 = await montarExp(c, 21), m46 = await montarExp(c, 46);
    for (const m of [m11, m21, m46]) { expect(m.status).toBe(201); expect(falhas(m.body)).toEqual([]); }
    // aceite real, pelo laboratório, das três peças; avanço bloqueado antes e liberado depois
    como(LAB);
    expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`)).status).toBe(200); // etapa 0 não pede aceite
    const bloq = await request(app).post(`/protetico/casos/${c.casoId}/avancar`); expect(bloq.status).toBe(409); expect(bloq.body.codigo).toBe("aceite_pendente");
    for (const fdi of [11, 21, 46]) expect((await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send({ decisao: "aceita", caso: linhaCom46(), fdi, versao: 1 })).status).toBe(201);
    const estados = async () => Object.fromEntries(((await request(app).get(`/protetico/casos/${c.casoId}/aceite`)).body.situacao.pecas as any[]).map((p) => [p.fdi, p.estado]));
    expect(await estados()).toEqual({ 11: "aceito", 21: "aceito", 46: "aceito" });
    const aceites46 = await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 46", [c.casoId]);
    const selo46 = m46.body.seloSha256;
    // V2 do 11 (peça nova, outro arquivo): a clínica envia pela rota real
    como(AURORA);
    const novoStl4 = await exame(AURORA, 1, "independente-11-stl4-v2.stl", stlBinario(desloca(caixa([25.4, 15, 3], [8, 6, 0.6]), 0), "PAX sintetico independente 11 v2"));
    expect((await request(app).post(`/protetico/casos/${c.casoId}/pecas/11/versoes`).send({ exameId: novoStl4 })).status).toBe(201);
    como(LAB);
    const dep = await estados(); expect(dep[46]).toBe("aceito"); expect(dep[11]).not.toBe("aceito");
    expect(await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 46", [c.casoId])).toBe(aceites46); // nenhum registro novo nem apagado no 46
    expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`)).status).toBe(409); // o 11 pendente trava o avanço do caso
    // manifesto 46: mesmo pedido devolve o MESMO registro (repetido), mesmo selo, saída liberada
    const r46 = await montarExp(c, 46); expect(r46.status).toBe(200); expect(r46.body.repetido).toBe(true); expect(r46.body.id).toBe(m46.body.id); expect(r46.body.seloSha256).toBe(selo46);
    const s46 = await conferir(AURORA, m46.body.id, 46); expect(s46.status).toBe(200); expect(s46.body.saidaPermitida).toBe(true); expect(s46.body.classificacao).toBe("nenhuma");
    // manifesto 11 antigo: bloqueado, e classificado como TROCA DA PEÇA (não é só visual)
    const s11 = await conferir(AURORA, m11.body.id, 11); expect(s11.status).toBe(409);
    expect(codigos(s11)).toEqual(expect.arrayContaining(["peca_ativa", "selo_divergente"])); expect(s11.body.classificacao).toBe("troca_da_peca");
    expect((s11.body.bloqueios as any[]).find((b) => b.codigo === "selo_divergente").detalhe).toMatch(/TROCA DA PEÇA/);
    // 11 novo: precisa de STL4 novo + GLB4 novo da peça nova; sem o GLB4 novo a origem do GLB4 antigo é reprovada (hash do STL4 mudou)
    const velho = await montarExp(c, 11, { slots: { ...c.dentes[11]!.ids, stl4: novoStl4 } });
    expect(velho.status).toBe(201); expect(falhas(velho.body)).toEqual(expect.arrayContaining(["proveniencia_glb4"]));
    const stl4v2 = (await pg.pool.query("SELECT sha256 FROM odonto_exames WHERE id = $1", [novoStl4])).rows[0].sha256 as string;
    expect(stl4v2).not.toBe(sha(c.dentes[11]!.bytes.stl4));
    const novoBytes = memoria.get(await caminho("odonto_exames", novoStl4))!;
    const glb4v2 = (await registrarResultado3d(exec, armazenamento, AURORA, novoStl4, "glb", paraGlb([...mapearVertices(caixa([25.4, 15, 3], [8, 6, 0.6]), (v) => v), ...caixa([20, 10, 2.5], [30, 16, 1])], "apresentacao-v2"), { finalidade: "glb4" })).id;
    expect(novoBytes.length).toBeGreaterThan(0);
    const m11v2 = await montarExp(c, 11, { slots: { ...c.dentes[11]!.ids, stl4: novoStl4, glb4: glb4v2 } });
    expect(m11v2.status).toBe(201); expect(falhas(m11v2.body)).toEqual([]); expect(m11v2.body.versao).toBe(3); expect(m11v2.body.pecaVersao).toBe(2); // revisão 3 do conteúdo (a 2 foi o pacote reprovado); a peça ativa é a V2
    // 46 continua igual depois de tudo isso
    expect((await montarExp(c, 46)).body.seloSha256).toBe(selo46);
    expect(await n("SELECT count(*) AS n FROM odonto_manifestos WHERE ordem_ref = $1 AND fdi = 46", [c.ordem])).toBe(1);
  });
  it("11 -> 48: manifesto de 11 não libera 48 (fdi_diferente); 48 fora da ordem é 400; ordem só com o 48 tem manifesto próprio e independente", async () => {
    const c = await cenario("onze-48"); const m = await montarExp(c, 11);
    const r = await conferir(AURORA, m.body.id, 48); expect(r.status).toBe(409); expect(codigos(r)).toContain("fdi_diferente");
    expect((await request(app).post("/odonto/manifestos").send(corpoExp(c, 11, { fdi: 48 }))).status).toBe(400); // 48 não faz parte da ordem do 11
    const solo = await cenario("so-48", { dentes: [48] });
    const m48 = await montarExp(solo, 48); expect(m48.status).toBe(201); expect(falhas(m48.body)).toEqual([]); expect(m48.body.fdi).toBe(48);
    expect((await conferir(AURORA, m48.body.id, 11)).status).toBe(409);
    expect((await conferir(AURORA, m48.body.id, 48)).status).toBe(200);
    expect((await conferir(AURORA, m.body.id, 11)).status).toBe(200); // o do 11 não mudou
  });
  it("duas abas: a aba A envia V2 da peça; a aba B ainda tem a tela da V1 e recebe 409 no aceite e no manifesto obsoleto", async () => {
    const c = await cenario("abas", { dentes: [11, 21] }); const m = await montarExp(c, 11); expect(m.status).toBe(201);
    como(LAB); expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`)).status).toBe(200);
    como(AURORA);
    const v2 = await exame(AURORA, 1, "abas-11-v2.stl", stlBinario(caixa([25.4, 15, 3], [8, 6, 0.6]), "PAX sintetico abas v2"));
    expect((await request(app).post(`/protetico/casos/${c.casoId}/pecas/11/versoes`).send({ exameId: v2 })).status).toBe(201); // aba A
    como(LAB);
    const aceiteB = await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send({ decisao: "aceita", caso: casoAnderson(), fdi: 11, versao: 1 }); // aba B, tela velha
    expect(aceiteB.status).toBe(409); expect(aceiteB.body.codigo).toBe("versao_obsoleta");
    // aba A grava o manifesto novo (revisão 2) e a aba B, com o id velho, é barrada
    const ids = c.dentes[11]!.ids;
    const glb4 = (await registrarResultado3d(exec, armazenamento, AURORA, v2, "glb", paraGlb([...caixa([25.4, 15, 3], [8, 6, 0.6]), ...caixa([20, 10, 2.5], [30, 16, 1])], "apresentacao-v2-abas"), { finalidade: "glb4" })).id;
    const novo = await montarExp(c, 11, { slots: { ...ids, stl4: v2, glb4 } }); expect(novo.status).toBe(201); expect(novo.body.versao).toBe(2); expect(falhas(novo.body)).toEqual([]);
    const velha = await conferir(AURORA, m.body.id, 11); expect(velha.status).toBe(409); expect(codigos(velha)).toContain("manifesto_obsoleto");
    expect((await conferir(AURORA, novo.body.id, 11)).status).toBe(200);
  });
  it("ordem sem remessa, ordem enviada a dois laboratórios e vínculo desativado bloqueiam a saída por motivos separados", async () => {
    const sem = await cenario("sem-remessa", { remessa: false }); const a = await montarExp(sem, 11);
    expect(a.status).toBe(201); expect(falhas(a.body)).toEqual(expect.arrayContaining(["peca_ativa", "laboratorio_ativo"]));
    const c = await cenario("lab"); const m = await montarExp(c, 11); expect(m.body.semBloqueios).toBe(true);
    await pg.pool.query("UPDATE protetico_clinica_vinculos SET ativo = false, desativado_em = now() WHERE laboratorio_empresa_id = $1 AND clinica_empresa_id = $2", [LAB, AURORA]);
    try {
      const r = await conferir(AURORA, m.body.id, 11); expect(r.status).toBe(409); expect(codigos(r)).toEqual(expect.arrayContaining(["laboratorio_ativo", "selo_divergente"]));
    } finally { await pg.pool.query("UPDATE protetico_clinica_vinculos SET ativo = true, desativado_em = NULL WHERE laboratorio_empresa_id = $1 AND clinica_empresa_id = $2", [LAB, AURORA]); }
    expect((await conferir(AURORA, m.body.id, 11)).status).toBe(200);
    // mesma ordem enviada a um segundo laboratório: não há "a" peça ativa
    const d = await cenario("dois-labs"); como(AURORA);
    const r2 = await request(app).post("/protetico/remessas").send({ laboratorioEmpresaId: LAB2, ordemRef: d.ordem, clienteRef: "Anderson M. (sintético)", servico: "Lente de contato", pecas: [{ fdi: 11, exameId: d.dentes[11]!.exames.stl4 }] });
    expect(r2.status).toBe(201);
    const md = await montarExp(d, 11); expect(md.status).toBe(201); expect(falhas(md.body)).toContain("peca_ativa");
    expect((md.body.verificacoes as any[]).find((v) => v.codigo === "peca_ativa").detalhe).toMatch(/2 laboratórios/);
  });
  it("só o STL4 pode ser a peça de fabricação: remessa com o STL3 como peça reprova peca_ativa", async () => {
    const c = await cenario("so-stl4", { remessa: false });
    como(AURORA);
    const r = await request(app).post("/protetico/remessas").send({ laboratorioEmpresaId: LAB, ordemRef: c.ordem, clienteRef: "Anderson M. (sintético)", servico: "Lente de contato", pecas: [{ fdi: 11, exameId: c.dentes[11]!.exames.stl3, dependeDe: [21] }, { fdi: 21, exameId: c.dentes[21]!.exames.stl4, dependeDe: [11] }] });
    expect(r.status).toBe(201);
    const m = await montarExp(c, 11); expect(falhas(m.body)).toContain("peca_ativa");
  });
});

// =====================================================================================================================
describe("R3 item 1 — aceite e avanço pelas rotas reais: revalidação do arquivo, idempotência e concorrência", () => {
  it("arquivo da peça trocado no armazenamento depois da remessa: o aceite é recusado e o avanço continua travado", async () => {
    const c = await cenario("aceite-arq", { dentes: [11, 21] });
    como(LAB); expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`)).status).toBe(200);
    const cam = await caminho("odonto_exames", c.dentes[11]!.exames.stl4), original = memoria.get(cam)!; memoria.set(cam, alterarUmByte(original));
    try {
      const r = await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send({ decisao: "aceita", caso: casoAnderson(), fdi: 11, versao: 1 });
      expect(r.status).toBeGreaterThanOrEqual(400); expect(r.status).toBeLessThan(500);
      expect(await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 11", [c.casoId])).toBe(0);
    } finally { memoria.set(cam, original); }
    expect((await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send({ decisao: "aceita", caso: casoAnderson(), fdi: 11, versao: 1 })).status).toBe(201);
  });
  it("o mesmo aceite enviado várias vezes ao mesmo tempo grava UM registro (um 201 e o resto 200 repetido); uma decisão diferente no mesmo instante recebe 409 e nada duplica", async () => {
    const c = await cenario("aceite-conc", { dentes: [11, 21] });
    como(LAB); expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`)).status).toBe(200);
    const corpo = { decisao: "aceita", caso: casoAnderson(), fdi: 21, versao: 1 }, N = 8;
    criarBarreira(/INSERT INTO protetico_caso_aceites/i, N);
    let rs: Array<{ status: number }>;
    try { rs = await Promise.all(Array.from({ length: N }, () => request(app).post(`/protetico/casos/${c.casoId}/aceite`).send(corpo))); } finally { barreira = null; }
    const registros = await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 21 AND decisao = 'aceita'", [c.casoId]);
    const st = rs.map((r) => r.status).sort(); expect(registros, `statuses ${st.join("/")}`).toBe(1);
    expect(st).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
    // aceite e recusa do MESMO dente no mesmo instante: no máximo um dos dois grava como "primeiro"; o outro é 409 (decisão simultânea) ou, se chegou depois, uma decisão nova e válida; nunca dois registros iguais
    const c2 = await cenario("aceite-conc2", { dentes: [11, 21] });
    como(LAB); expect((await request(app).post(`/protetico/casos/${c2.casoId}/avancar`)).status).toBe(200);
    criarBarreira(/INSERT INTO protetico_caso_aceites/i, 2);
    let duas: Array<{ status: number; body: any }>;
    try { duas = await Promise.all([request(app).post(`/protetico/casos/${c2.casoId}/aceite`).send(corpo), request(app).post(`/protetico/casos/${c2.casoId}/aceite`).send({ decisao: "recusada", fdi: 21, versao: 1, nota: "recusa simultânea de teste" })]); } finally { barreira = null; }
    const grav = await n("SELECT count(*) AS n FROM protetico_caso_aceites WHERE caso_id = $1 AND fdi = 21", [c2.casoId]);
    expect(grav, `statuses ${duas.map((d) => d.status).join("/")}`).toBeGreaterThanOrEqual(1); expect(grav).toBeLessThanOrEqual(2);
    expect(duas.filter((d) => d.status === 201).length).toBe(grav); // cada 201 corresponde a exatamente um registro
    for (const d of duas.filter((x) => x.status !== 201)) { expect(d.status).toBe(409); expect(d.body.codigo).toBe("decisao_simultanea"); }
  });
  // L10 (corrigido no 24H, sem repetição nem espera): a invariante antiga ("depois = antes + 1 sempre") estava ERRADA. Sem informar a etapa que a tela mostrava, a 2ª requisição pode ler o caso JÁ avançado
  // e avançar de novo, legitimamente (antes 1 -> depois 3). A garantia verdadeira é: nunca pular etapa, nunca avançar duas vezes sobre a MESMA leitura, e quem informa a etapa esperada não anda sobre tela velha.
  const cenarioAvanco = async (nome: string) => {
    const c = await cenario(nome, { dentes: [11, 21] });
    como(LAB); expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`)).status).toBe(200);
    for (const fdi of [11, 21]) expect((await request(app).post(`/protetico/casos/${c.casoId}/aceite`).send({ decisao: "aceita", caso: casoAnderson(), fdi, versao: 1 })).status).toBe(201);
    const etapa = async () => Number((await pg.pool.query("SELECT etapa_ordem AS etapa FROM protetico_casos WHERE id = $1", [c.casoId])).rows[0].etapa);
    return { c, etapa, historico: async () => Number((await pg.pool.query("SELECT count(*)::int AS n FROM protetico_caso_historico WHERE caso_id = $1", [c.casoId])).rows[0].n) };
  };
  it("avanço simultâneo SOBRE A MESMA LEITURA (barreira no banco: os dois leem antes de qualquer gravação): exatamente um anda, o outro recebe 409, uma etapa e um histórico", async () => {
    const { c, etapa, historico } = await cenarioAvanco("avanco-conc-leitura");
    const antes = await etapa(), h0 = await historico();
    criarBarreira(/WITH mudou AS/i, 2);
    let rs: Array<{ status: number; body: any }>;
    try { rs = await Promise.all([request(app).post(`/protetico/casos/${c.casoId}/avancar`), request(app).post(`/protetico/casos/${c.casoId}/avancar`)]); } finally { barreira = null; }
    expect(rs.map((r) => r.status).sort(), JSON.stringify(rs.map((r) => r.body))).toEqual([200, 409]);
    expect(await etapa()).toBe(antes + 1); expect(await historico()).toBe(h0 + 1);
  });
  it("dois avanços com a MESMA etapa esperada: um anda, o outro recebe 409 (etapa_mudou); resultado = antes + 1; etapa esperada velha é recusada", async () => {
    const { c, etapa, historico } = await cenarioAvanco("avanco-conc-esperada");
    const antes = await etapa(), h0 = await historico();
    const rs = await Promise.all([request(app).post(`/protetico/casos/${c.casoId}/avancar`).send({ etapaEsperada: antes }), request(app).post(`/protetico/casos/${c.casoId}/avancar`).send({ etapaEsperada: antes })]);
    expect(rs.map((r) => r.status).sort(), JSON.stringify(rs.map((r) => r.body))).toEqual([200, 409]);
    expect(await etapa()).toBe(antes + 1); expect(await historico()).toBe(h0 + 1);
    const velha = await request(app).post(`/protetico/casos/${c.casoId}/avancar`).send({ etapaEsperada: antes });
    expect(velha.status).toBe(409); expect(velha.body.codigo).toBe("etapa_mudou"); expect(await etapa()).toBe(antes + 1);
    expect((await request(app).post(`/protetico/casos/${c.casoId}/avancar`).send({ etapaEsperada: "x" })).status).toBe(400);
  });
  it("REPRODUÇÃO da causa do FAIL antigo, determinística: dois avanços SEM etapa esperada, um depois do outro, andam duas etapas (a invariante 'antes + 1' nunca valeu para esse caso); com etapa esperada, o segundo é recusado", async () => {
    const { c, etapa } = await cenarioAvanco("avanco-seq");
    const antes = await etapa();
    const a = await request(app).post(`/protetico/casos/${c.casoId}/avancar`); const b = await request(app).post(`/protetico/casos/${c.casoId}/avancar`);
    expect([a.status, b.status]).toEqual([200, 200]); expect(await etapa()).toBe(antes + 2); // medido: antes 1, depois 3 (o mesmo par "1 -> 3" do FAIL antigo)
  });
  it("sem etapa esperada, dois avanços simultâneos NUNCA pulam etapa: a etapa final é exatamente antes + o número de respostas 200 (cada 200 = uma etapa e um histórico)", async () => {
    const { c, etapa, historico } = await cenarioAvanco("avanco-conc-livre");
    const antes = await etapa(), h0 = await historico();
    const rs = await Promise.all([request(app).post(`/protetico/casos/${c.casoId}/avancar`), request(app).post(`/protetico/casos/${c.casoId}/avancar`)]);
    const ok = rs.filter((r) => r.status === 200).length;
    expect(ok).toBeGreaterThanOrEqual(1);
    for (const r of rs.filter((x) => x.status !== 200)) expect(r.status).toBe(409);
    expect(await etapa()).toBeGreaterThan(antes); expect(await historico()).toBe(h0 + ok);
    const hist = (await pg.pool.query("SELECT etapa_de_id, etapa_para_id FROM protetico_caso_historico WHERE caso_id = $1 ORDER BY id", [c.casoId])).rows;
    for (let i = 1; i < hist.length; i++) expect(hist[i].etapa_de_id).toBe(hist[i - 1].etapa_para_id); // cadeia contínua: nenhuma etapa saltada
  });
});

// =====================================================================================================================
describe("R3 — teste SEMÂNTICO das mensagens (o texto diz o que aconteceu, sem prometer o que não foi medido)", () => {
  it("bloqueio nomeia a posição, o motivo e a mudança; nunca diz 'aprovado' nem 'liberado para fabricar'; GLB é sempre 'prévia visual' e só o STL4 é 'peça'", async () => {
    const c = await cenario("semantico"); const m = await montarExp(c, 11);
    const cam = await caminhoDe("glb4", c.dentes[11]!.ids.glb4), original = memoria.get(cam)!; memoria.set(cam, alterarUmByte(original));
    try {
      const r = await conferir(AURORA, m.body.id, 11);
      const textos = (r.body.bloqueios as any[]).map((b) => b.detalhe as string).join(" | ");
      expect(textos).toMatch(/GLB4 apresentação antes e depois/); expect(textos).toMatch(/DIFERENTE do registrado/); expect(textos).toMatch(/Mudança SÓ VISUAL/);
      expect(textos).not.toMatch(/aprovad|liberad[oa] para fabric/i);
    } finally { memoria.set(cam, original); }
    const rotulos = (m.body.verificacoes as any[]).map((v) => v.detalhe as string).join(" | ");
    expect(rotulos).toMatch(/GLB2 superfícies de estudo por dente, gengiva, cervical, papila e incerteza \(prévia visual\)/);
    expect(rotulos).toMatch(/GLB4 apresentação antes e depois \(prévia visual\)/);
    expect(rotulos).toMatch(/STL4 peça de estudo e fabricação/);
    expect(rotulos).not.toMatch(/GLB4[^|]*fabrica/i);
  });
  it("observado x inferido: a saída da visão gravada pelo servidor preserva a origem de cada segmento (papila continua 'inferido')", async () => {
    const c = await cenario("obs-inf");
    const saida = (await pg.pool.query("SELECT saida FROM odonto_ia_saidas WHERE caso_chave = $1 AND papel = 'visao'", [c.ordem])).rows[0].saida;
    expect(saida.segmentos.find((s: any) => s.tipo === "papila").origem).toBe("inferido"); expect(saida.segmentos.find((s: any) => s.tipo === "dente").origem).toBe("observado");
  });
  it("detalhe de superfície em português explica o que foi medido, com vírgula decimal", async () => {
    const c = await cenario("virgula"); const m = await montarExp(c, 11);
    const d = (m.body.verificacoes as any[]).find((v) => v.codigo === "glb_superficie_glb2").detalhe as string;
    expect(d).toMatch(/nos dois sentidos: máximo \d+,\d{3} mm \(limite 0,200\)/);
  });
});
