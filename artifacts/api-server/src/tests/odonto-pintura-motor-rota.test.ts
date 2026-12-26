/**
 * PINTURA PELO MOTOR — de ponta a ponta no servidor, SEM tocar o banco de desenvolvimento nem o armazenamento privado:
 * leituras (exame STL, fotos, estudo) vão ao dado REAL do cliente 1924; escritas da pintura ficam em memória (tabela odonto_pinturas_arcada e arquivos).
 * A IA paga é substituída por um pintor dublê local (custo zero). Cobre: executarPintura -> mapa gravado -> rotas de lente/revisão/isolamento entre clínicas.
 * A receita do dente do motor usada na rota de lente é EMPRESTADA do dente 11 só para provar o encanamento (fixture isolada; não é dado clínico).
 */
import { describe, expect, it, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { PNG } from "pngjs";
import { PgDialect } from "drizzle-orm/pg-core";

const memoria = vi.hoisted(() => ({ linhas: new Map<number, any>(), arquivos: new Map<string, Buffer>(), gravacoesReais: 0, proximoId: 900001, emprestarReceitaPara: "" as string }));

vi.mock("@workspace/db", async (importOriginal) => {
  const orig: any = await importOriginal(); const dialeto = new PgDialect(); const { sql } = await import("drizzle-orm");
  const real = orig.db.execute.bind(orig.db);
  const execute = async (q: any) => {
    const c = dialeto.sqlToQuery(q), t = c.sql;
    if (/INSERT INTO odonto_pinturas_arcada/i.test(t)) {
      const [empresa_id, client_id, exame_stl_id, stl_sha256, modelo, cores, criado_por] = c.params as any[]; const id = memoria.proximoId++;
      memoria.linhas.set(id, { id, empresa_id, dono_empresa: empresa_id, client_id, exame_stl_id, stl_sha256, modelo, cores: JSON.parse(cores), criado_por, estado: "em_andamento", motivo: null, vistas: null, marcas: null, comparacao: null, revisao_humana: null, custo_usd: 0 });
      return { rows: [{ id }] };
    }
    if (/UPDATE odonto_pinturas_arcada SET estado = COALESCE/i.test(t)) {
      const [estado, motivo, vistas, marcas, comparacao, custo, campanha, id] = c.params as any[]; const l = memoria.linhas.get(Number(id)); if (!l) throw new Error("linha em memória ausente");
      if (estado !== null) l.estado = estado; if (motivo !== null) l.motivo = motivo; if (vistas !== null) l.vistas = JSON.parse(vistas); if (marcas !== null) l.marcas = JSON.parse(marcas); if (comparacao !== null) l.comparacao = JSON.parse(comparacao); if (custo !== null) l.custo_usd = custo;
      return { rows: [] };
    }
    if (/UPDATE odonto_pinturas_arcada SET revisao_humana/i.test(t)) { const id = Number(c.params[c.params.length - 1]); const l = memoria.linhas.get(id)!; l.revisao_humana = { historico: [...(l.revisao_humana?.historico ?? []), JSON.parse(String(c.params[0]))[0]] }; return { rows: [] }; }
    if (/FROM odonto_pinturas_arcada p WHERE p\.client_id = /i.test(t)) return { rows: [...memoria.linhas.values()].filter((l) => l.client_id === Number(c.params[0])) };
    if (/FROM odonto_pinturas_arcada p WHERE p\.id = /i.test(t)) {
      const l = memoria.linhas.get(Number(c.params[0])), emp = Number(c.params[1]); if (!l) return { rows: [] };
      const dono = (await real(sql`SELECT 1 FROM clients WHERE id = ${l.client_id} AND empresa_id = ${emp}`)).rows.length > 0;
      return { rows: dono ? [l] : [] };
    }
    if (/INSERT INTO|UPDATE |DELETE FROM|DROP |ALTER |TRUNCATE /i.test(t)) { memoria.gravacoesReais++; throw new Error(`Escrita real bloqueada no teste: ${t.slice(0, 80)}`); }
    const r = await real(q);
    if (/SELECT medidas FROM odonto_estudos_reais/i.test(t) && memoria.emprestarReceitaPara && r.rows[0]?.medidas?.receitas?.["11"]) {
      const m = r.rows[0].medidas; return { rows: [{ ...r.rows[0], medidas: { ...m, receitas: { ...m.receitas, [memoria.emprestarReceitaPara]: m.receitas["11"] } } }] };
    }
    return r;
  };
  return { ...orig, db: { ...orig.db, execute } };
});
vi.mock("../lib/odonto/armazenamento-padrao", async (importOriginal) => {
  const orig: any = await importOriginal();
  return { ...orig, armazenamentoPadrao: () => { const r = orig.armazenamentoPadrao(); return { gravar: async (c: string, b: Buffer) => { memoria.arquivos.set(c, Buffer.from(b)); }, ler: async (c: string) => memoria.arquivos.get(c) ?? r.ler(c) }; } };
});

import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { executarPintura } from "../lib/odonto-ia/pintura-arcada";
import { CORES_PINTURA } from "../lib/odonto-ia/pintura-ia";
import router from "../routes/odonto-pinturas";

const exec = (q: any) => (db as any).execute(q);
const hexRgb = (h: string): [number, number, number] => { const v = Number.parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const pintorDuble = async (_e: any, _c: number, v: { id: string }, _foto: Buffer, mapaPng: Buffer) => {
  const mapa = PNG.sync.read(mapaPng), out = new PNG({ width: mapa.width, height: mapa.height });
  for (let i = 0; i < mapa.width * mapa.height; i++) { const r = mapa.data[i * 4]!, g = mapa.data[i * 4 + 1]!, b = mapa.data[i * 4 + 2]!; const c = r === 10 && g === 22 && b === 52 ? [10, 22, 52] : r === 128 && g === 128 && b === 128 ? hexRgb(CORES_PINTURA.gumColor) : hexRgb(CORES_PINTURA.toothColor); out.data.set([c[0]!, c[1]!, c[2]!, 255], i * 4); }
  const png = PNG.sync.write(out);
  return { png, recibo: { vista: v.id, estado: "concluida" as const, modelo: "dublê local", reciboId: null, latenciaMs: 0, tokensEntrada: null, tokensSaida: null, custoUsd: 0, reservadoUsd: 0, custoEstado: "nada_cobrado" as const, entradaSha256: "x", saidaSha256: "y" } };
};

let id = 0, pronto = false, estudoId = 0, srv: Server, base = "", idMotor = "";
const app = express(); app.use(express.json());
app.use((req, _res, next) => { const e = Number(req.header("x-empresa-teste")); (req as any).tenantContext = e ? { authenticated: true, empresaId: e } : { authenticated: false }; next(); });
app.use(router);
const req = async (m: string, p: string, emp?: number, body?: unknown) => { const r = await fetch(base + p, { method: m, headers: { ...(emp ? { "x-empresa-teste": String(emp) } : {}), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); const ct = r.headers.get("content-type") ?? ""; return { status: r.status, body: ct.includes("json") ? await r.json() as any : Buffer.from(await r.arrayBuffer()) }; };

beforeAll(async () => {
  await new Promise<void>((r) => { srv = app.listen(0, () => r()); }); base = `http://127.0.0.1:${(srv.address() as any).port}`;
  try {
    estudoId = Number((await exec((await import("drizzle-orm")).sql`SELECT id FROM odonto_estudos_reais WHERE client_id = 1924 AND estado = 'consolidado' ORDER BY data_estudo DESC, numero DESC LIMIT 1`)).rows[0].id);
    memoria.emprestarReceitaPara = "M13";
    const r = await executarPintura(exec, armazenamentoPadrao(), { empresaId: 5, clientId: 1924, exameStlId: 5, estudoReferenciaId: estudoId, criadoPor: "teste isolado (dublê)", vistas: ["frente"], semFotosReais: true, semCampanha: true, pintor: pintorDuble as any });
    id = r.id; pronto = r.estado === "concluida";
    idMotor = memoria.linhas.get(id)?.comparacao?.separacao?.idPorIndice?.[0] ?? "";
  } catch (e) { console.warn("pintura dublê não executou:", String(e).slice(0, 300)); }
}, 280_000);
afterAll(() => { srv?.close(); });

describe("determinístico (REAL + dublê): pintura de ponta a ponta com o motor", () => {
  it("a pintura conclui e NADA foi escrito no banco real", () => { expect(pronto).toBe(true); expect(memoria.gravacoesReais).toBe(0); expect(memoria.linhas.size).toBe(1); });
  it("o registro guarda versão do motor, revisão de referência, mapa gravado e hash do mapa", () => {
    if (!pronto) return; const l = memoria.linhas.get(id)!;
    expect(l.marcas.separacaoVersao).toBe("motor-dresteves"); expect(l.comparacao.separacao.revisaoReferencia).toBe("513c88782130c30611a815b53b8a5e8109409087");
    expect(memoria.arquivos.get(l.marcas.mapaDentesCaminho)!.length).toBe(l.marcas.triangulos); expect(l.marcas.mapaDentesSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(l.comparacao.separacao.arcada).toBe("superior"); expect(l.comparacao.dentesMotor.length).toBe(16); expect(l.comparacao.lateralidade).toMatch(/nao_confirmada/);
  });
  it("o separador antigo aparece só como COMPARAÇÃO explícita (campo próprio), não como fonte do mapa", () => {
    if (!pronto) return; const l = memoria.linhas.get(id)!;
    expect(l.comparacao.comparacaoSeparadores.motorDentes).toBe(16); expect(l.comparacao.comparacaoSeparadores.leitura).toMatch(/só como comparação/);
    expect(Array.isArray(l.comparacao.dentesAutomaticos)).toBe(true);
    expect(l.comparacao.separacao.idPorIndice.every((x: string) => /^M[1-4][1-8]$/.test(x))).toBe(true);
  });
  it("cada dente do motor guardado é 'não confirmado' e a raiz nunca é 'medida'", () => {
    if (!pronto) return; for (const d of memoria.linhas.get(id)!.comparacao.dentesMotor) { expect(d.fdiConfirmado).toBe(false); expect(d.raizMedida).toBe(false); expect(d.lente.montada).toBe(false); }
  });
});

describe("determinístico + semântico: rotas com a pintura do motor", () => {
  it("lista e lente exigem sessão (401) e a lista não vaza o caminho interno do mapa", async () => {
    if (!pronto) return;
    expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/${idMotor}/stl`)).status).toBe(401);
    const lista = (await req("GET", "/odonto/clientes/1924/pinturas-arcada", 5)).body; expect(lista.pinturas.some((x: any) => x.id === id)).toBe(true); const txt = JSON.stringify(lista); expect(txt).not.toMatch(/mapaDentesCaminho|dentes-motor\.bin|odonto\/pinturas\//);
  });
  it("lente do dente do motor (clínica dona): baixa STL e GLB; id que o motor não separou (M48, dente de outra arcada) = 404; fonte errada = 400", async () => {
    if (!pronto) return;
    const stl = await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/M13/stl`, 5), glb = await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/M13/glb`, 5);
    expect(stl.status).toBe(200); expect((stl.body as Buffer).length).toBeGreaterThan(1000); expect(glb.status).toBe(200); expect((glb.body as Buffer).subarray(0, 4).toString()).toBe("glTF");
    expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/manual/M13/stl`, 5)).status).toBe(400);
    expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/M99/stl`, 5)).status).toBe(400);
    memoria.emprestarReceitaPara = "M48"; expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/M48/stl`, 5)).status).toBe(404); memoria.emprestarReceitaPara = "M13";
  });
  it("SEM a receita do dente a lente NÃO nasce (409 com motivo), mesmo com o dente separado", async () => {
    if (!pronto) return; memoria.emprestarReceitaPara = "";
    const r = await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/M13/stl`, 5); expect(r.status).toBe(409); expect(r.body.error).toMatch(/Receita do dente M13 indisponível/); memoria.emprestarReceitaPara = "M13";
  });
  it("isolamento: clínica sem vínculo recebe 404 na lente e na revisão; revisão da clínica dona grava com 'aprovacaoClinica: false'", async () => {
    if (!pronto) return;
    expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/M13/stl`, 2)).status).toBe(404);
    expect((await req("POST", `/odonto/pinturas-arcada/${id}/revisao`, 2, { fdi: "M13", escolha: "pintura", papel: "dentista" })).status).toBe(404);
    const ok = await req("POST", `/odonto/pinturas-arcada/${id}/revisao`, 5, { fdi: "M13", escolha: "pintura", papel: "dentista", nota: "teste isolado" });
    expect(ok.status).toBe(201); expect(ok.body.registro.aprovacaoClinica).toBe(false); expect(ok.body.registro.empresaId).toBe(5);
    expect((await req("POST", `/odonto/pinturas-arcada/${id}/revisao`, 5, { fdi: "M48", escolha: "pintura", papel: "dentista" })).status).toBe(400);
    expect((await req("POST", `/odonto/pinturas-arcada/${id}/revisao`, 5, { fdi: "M13", escolha: "aprovar_tudo", papel: "dentista" })).status).toBe(400);
    expect(memoria.gravacoesReais).toBe(0);
  });
  it("contrato antigo preservado: 11, 21 e A<n> continuam aceitos na validação; FDI solto (12) continua 400", async () => {
    if (!pronto) return;
    expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/manual/12/stl`, 5)).status).toBe(400);
    expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/automatica/A3/stl`, 5)).status).not.toBe(400);
    expect((await req("GET", `/odonto/pinturas-arcada/${id}/lente/manual/11/stl`, 5)).status).not.toBe(400);
  });
});
