/**
 * Pintura da arcada (PAXODONTO). Determinístico: classificação de pixel, votos por triângulo, render com id-buffer, separação pintada x corte manual (STL real da ficha 1924 se o ZIP existir),
 * bloqueio antes do envio, rotas (isolamento entre clínicas, nada de caminho interno, iniciar exige dono + confirmação de custo). Semântico: o texto enviado à IA proíbe inventar dente/peça.
 * Sem rede e sem custo: a IA é substituída por um pintor dublê local; as rotas só leem o banco de desenvolvimento.
 */
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import express from "express";
import type { Server } from "node:http";
import { PNG } from "pngjs";
import { lerStlBinario, segmentarArcada } from "../lib/odonto/segmentacao-arcada";
import { separarDentes } from "../lib/odonto-ia/lente-real";
import { classificarPixel, saturacaoDoTom, somarVotos, votosParaTecido, TECIDO } from "../lib/odonto-ia/pintura-classificar";
import { renderizarVista, VISTAS_PINTURA } from "../lib/odonto-ia/pintura-render";
import { separarDentesPintados } from "../lib/odonto-ia/pintura-separacao";
import { renderizarComparacao } from "../lib/odonto-ia/pintura-comparacao-imagem";
import { CORES_PINTURA, pintarVista, promptPintura } from "../lib/odonto-ia/pintura-ia";
import router from "../routes/odonto-pinturas";

const ZIP = "/home/runner/workspace/attached_assets/19555_1795810357523_CAIO_HENRIQUE_FERNANDES_STL_(1)_(2)_1798149606566.zip";
const sat = saturacaoDoTom(CORES_PINTURA.toothColor);
const hexRgb = (h: string): [number, number, number] => { const v = Number.parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

describe("determinístico: classificação e votos", () => {
  it("gengiva rosada = gengiva; esmalte claro = esmalte; fundo azul-marinho = nada", () => {
    expect(classificarPixel(...hexRgb(CORES_PINTURA.gumColor), sat)).toBe(TECIDO.gengiva);
    expect(classificarPixel(...hexRgb(CORES_PINTURA.toothColor), sat)).toBe(TECIDO.esmalte);
    expect(classificarPixel(10, 22, 52, sat)).toBe(TECIDO.nenhum);
  });
  it("votos: maioria de 60%, sem voto e sem maioria ficam em zero", () => {
    const v = new Uint16Array(4 * 3); v.set([10, 0, 0], 0); v.set([0, 9, 0], 3); v.set([5, 5, 0], 6); /* triângulo 3 sem voto */
    const t = votosParaTecido(v, 4);
    expect([...t.tecido]).toEqual([TECIDO.gengiva, TECIDO.esmalte, 0, 0]); expect(t.semVoto).toBe(1); expect(t.semMaioria).toBe(1);
  });
  it("imagem pintada de tamanho diferente é reamostrada e conta pixels", () => {
    const ids = new Int32Array(4).fill(1), img = new PNG({ width: 2, height: 2 });
    for (let i = 0; i < 4; i++) { const [r, g, b] = hexRgb(CORES_PINTURA.gumColor); img.data.set([r, g, b, 255], i * 4); }
    const votos = new Uint16Array(3), r = somarVotos(votos, ids, 2, 2, PNG.sync.write(img), sat);
    expect(r.reamostrada).toBe(false); expect(votos[0]).toBe(4);
    const r2 = somarVotos(new Uint16Array(3), ids, 4, 1, PNG.sync.write(img), sat); expect(r2.reamostrada).toBe(true);
  });
});

describe("determinístico: bloqueio antes do envio", () => {
  it("sem campanha/reserva autorizada, a IA nunca é chamada e nada é cobrado", async () => {
    let chamadas = 0;
    const exec: any = async () => ({ rows: [] });
    const r = await pintarVista(exec, -1, { id: "frente", rotulo: "frente" }, Buffer.from("a"), Buffer.from("b"), { transporte: (async () => { chamadas++; return new Response("{}"); }) as typeof fetch });
    expect(chamadas).toBe(0); expect(r.png).toBeNull(); expect(r.recibo.custoUsd).toBe(0); expect(r.recibo.custoEstado).toBe("nada_cobrado");
  });
});

const temZip = existsSync(ZIP);
describe.runIf(temZip)("determinístico: STL real da ficha 1924 com pintor dublê", () => {
  const mal = lerStlBinario(execFileSync("unzip", ["-p", ZIP, "upper.stl"], { maxBuffer: 64 * 1024 * 1024 }));
  const auto = segmentarArcada(mal, "superior");
  /** Dublê: onde o mapa por dente é cinza = gengiva; onde tem cor de dente = esmalte; fundo continua fundo. */
  const pintorDuble = (rd: ReturnType<typeof renderizarVista>) => {
    const mapa = PNG.sync.read(rd.mapaPng), out = new PNG({ width: mapa.width, height: mapa.height });
    for (let i = 0; i < mapa.width * mapa.height; i++) {
      const r = mapa.data[i * 4]!, g = mapa.data[i * 4 + 1]!, b = mapa.data[i * 4 + 2]!; let c: [number, number, number];
      if (r === 10 && g === 22 && b === 52) c = [10, 22, 52]; else if (r === 128 && g === 128 && b === 128) c = hexRgb(CORES_PINTURA.gumColor); else c = hexRgb(CORES_PINTURA.toothColor);
      out.data.set([...c, 255], i * 4);
    }
    return PNG.sync.write(out);
  };
  const votos = new Uint16Array(mal.n * 3), vistas = VISTAS_PINTURA.map((v) => renderizarVista(mal, v, auto.dente));
  for (const rd of vistas) somarVotos(votos, rd.ids, rd.largura, rd.altura, pintorDuble(rd), sat);
  const tec = votosParaTecido(votos, mal.n);

  it("as quatro vistas cobrem pixels, no tamanho 1536x1024, com lateralidade nominal", () => {
    expect(vistas.map((v) => v.vista.id)).toEqual(["frente", "obliqua-a", "obliqua-b", "oclusal"]);
    for (const v of vistas) { expect(v.largura).toBe(1536); expect(v.altura).toBe(1024); expect(v.pixelsCobertos).toBeGreaterThan(50_000); }
  });
  it("o tecido tem gengiva e esmalte e o triângulo sem voto fica contado, não inventado", () => {
    expect(tec.gengiva).toBeGreaterThan(1000); expect(tec.esmalte).toBeGreaterThan(1000); expect(tec.gengiva + tec.esmalte + tec.cervical + tec.semVoto + tec.semMaioria).toBe(mal.n);
  });
  it("a separação pintada concorda com o corte manual (sobreposição >= 70%) e só usa a faixa de 11 e 21", () => {
    const man = separarDentes(mal), { regioes, fonte } = separarDentesPintados(mal, tec.tecido);
    for (const d of [11, 21] as const) {
      const a = new Set(man[d].tris.map((t) => t.flat().join(","))), b = new Set(regioes[d].tris.map((t) => t.flat().join(",")));
      let comum = 0; for (const k of a) if (b.has(k)) comum++;
      expect(comum / (a.size + b.size - comum)).toBeGreaterThan(0.7); expect(fonte[d].pintados).toBeGreaterThan(0);
    }
  });
  it("a imagem de comparação é um PNG do tamanho da vista", () => {
    const png = PNG.sync.read(renderizarComparacao(mal, tec.tecido, "frente")); expect(png.width).toBe(1536); expect(png.height).toBe(1024);
  });
});

describe("semântico: o texto enviado à IA", () => {
  it("proíbe inventar dente, peça protética ou texto, e pede só recolorir", () => {
    const p = promptPintura("frente");
    for (const f of [/never invent/i, /recolouring of the given geometry/i, /Do not introduce implants/i, /No roots, bone, labels, text or watermarks/i, /Do not remove or add any tooth/i]) expect(p).toMatch(f);
    expect(p).toContain(CORES_PINTURA.gumColor); expect(p).toContain(CORES_PINTURA.toothColor);
  });
  it("dente ausente é descrito como rebordo cicatrizado, sem criar dente", () => { expect(promptPintura("frente", "16")).toMatch(/Teeth FDI 16 are absent[\s\S]*Do not add any other tooth/); });
});

describe("determinístico + semântico: rotas", () => {
  let srv: Server, base = "";
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { const e = Number(req.header("x-empresa-teste")); (req as any).tenantContext = e ? { authenticated: true, empresaId: e } : { authenticated: false }; next(); });
  app.use(router);
  beforeAll(async () => { await new Promise<void>((r) => { srv = app.listen(0, () => r()); }); base = `http://127.0.0.1:${(srv.address() as any).port}`; });
  afterAll(() => { srv.close(); });
  const req = async (m: string, p: string, emp?: number, body?: unknown) => { const r = await fetch(base + p, { method: m, headers: { ...(emp ? { "x-empresa-teste": String(emp) } : {}), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); const ct = r.headers.get("content-type") ?? ""; return { status: r.status, ct, body: ct.includes("json") ? await r.json() as any : Buffer.from(await r.arrayBuffer()) }; };

  it("sem sessão: 401; cliente inválido: 400", async () => { expect((await req("GET", "/odonto/clientes/1924/pinturas-arcada")).status).toBe(401); expect((await req("GET", "/odonto/clientes/abc/pinturas-arcada", 5)).status).toBe(400); });
  it("clínica dona vê as pinturas, pode iniciar, e nenhum caminho interno de armazenamento sai", async () => {
    const r = await req("GET", "/odonto/clientes/1924/pinturas-arcada", 5); expect(r.status).toBe(200); expect(r.body.podeIniciar).toBe(true); expect(r.body.pinturas.length).toBeGreaterThan(0);
    const txt = JSON.stringify(r.body); expect(txt).not.toMatch(/fotoPath|mapaPath|pintadaPath|odonto\/pinturas\//);
  });
  it("clínica sem vínculo não vê nada, não abre imagem e não inicia", async () => {
    expect((await req("GET", "/odonto/clientes/1924/pinturas-arcada", 2)).body.pinturas).toEqual([]);
    expect((await req("GET", "/odonto/pinturas-arcada/2/imagem/frente/foto", 2)).status).toBe(404);
    expect((await req("POST", "/odonto/clientes/1924/pinturas-arcada", 2, { confirmoCustoMaximoUsd: 3.2 })).status).toBe(403);
  });
  it("clínica com vínculo (15) vê, mas não pode iniciar pintura paga", async () => {
    const r = await req("GET", "/odonto/clientes/1924/pinturas-arcada", 15); expect(r.body.podeIniciar).toBe(false);
    expect((await req("POST", "/odonto/clientes/1924/pinturas-arcada", 15, { confirmoCustoMaximoUsd: 3.2 })).status).toBe(403);
  });
  it("iniciar sem confirmar o custo máximo exato: 409 e nada é gasto", async () => {
    const r = await req("POST", "/odonto/clientes/1924/pinturas-arcada", 5, {}); expect(r.status).toBe(409); expect(r.body.custoMaximoUsd).toBe(3.2);
    expect((await req("POST", "/odonto/clientes/1924/pinturas-arcada", 5, { confirmoCustoMaximoUsd: 1 })).status).toBe(409);
  });
  it("imagem da pintura concluída: foto, pintada e comparação saem como PNG; tipo inválido: 400", async () => {
    for (const t of ["foto", "pintada", "comparacao"]) { const r = await req("GET", `/odonto/pinturas-arcada/2/imagem/frente/${t}`, 5); expect(r.status).toBe(200); expect(r.ct).toContain("image/png"); expect(r.body.subarray(1, 4).toString()).toBe("PNG"); }
    expect((await req("GET", "/odonto/pinturas-arcada/2/imagem/frente/xyz", 5)).status).toBe(400);
    expect((await req("GET", "/odonto/pinturas-arcada/2/imagem/vista-falsa/foto", 5)).status).toBe(404);
  });
  it("lente baixável por método; dente fora de 11/21 e fonte inválida: 400", async () => {
    const r = await req("GET", "/odonto/pinturas-arcada/2/lente/pintada/11/stl", 5); expect(r.status).toBe(200); expect(r.body.length).toBeGreaterThan(1000);
    expect((await req("GET", "/odonto/pinturas-arcada/2/lente/manual/12/stl", 5)).status).toBe(400);
    expect((await req("GET", "/odonto/pinturas-arcada/2/lente/chute/11/stl", 5)).status).toBe(400);
  });
  it("revisão: dente, escolha e papel inválidos são recusados (nada gravado)", async () => {
    expect((await req("POST", "/odonto/pinturas-arcada/2/revisao", 5, { fdi: 12, escolha: "pintura", papel: "dentista" })).status).toBe(400);
    expect((await req("POST", "/odonto/pinturas-arcada/2/revisao", 5, { fdi: 11, escolha: "aprovar_tudo", papel: "dentista" })).status).toBe(400);
    expect((await req("POST", "/odonto/pinturas-arcada/2/revisao", 5, { fdi: 11, escolha: "pintura", papel: "ia" })).status).toBe(400);
  });
});
