import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import express from "express";
import type { AddressInfo } from "node:net";
import { drizzle } from "drizzle-orm/node-postgres";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { createTableFromSchema } from "./helpers/schema-ddl";

// Banco descartável + armazenamento privado em memória. Dados 100% sintéticos; nada toca o banco da aplicação.
const h = vi.hoisted(() => ({ db: null as unknown, objetos: new Map<string, Buffer>() }));
vi.mock("@workspace/db", async () => ({
  ...(await import("@workspace/db/schema")),
  db: new Proxy({}, { get: (_t, p) => (h.db as Record<string | symbol, unknown>)[p] }),
}));
vi.mock("../lib/objectStorage", () => ({
  ObjectStorageService: class {
    async savePrivateObject(p: string, b: Buffer) { h.objetos.set(p, Buffer.from(b)); return p; }
    async readPrivateObject(p: string) { const b = h.objetos.get(p); if (!b) throw new Error("nao existe"); return b; }
    async deletePrivateObject(p: string) { h.objetos.delete(p); }
  },
}));
// A autenticação real é substituída por sessão sintética completa: cabeçalhos definem profissional e empresa.
vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: any, res: any, next: any) => {
    const prof = Number(req.headers["x-prof"]), emp = Number(req.headers["x-emp"]);
    if (!prof || !emp) { res.status(401).json({ error: "sem acesso" }); return; }
    req.collaborator = { professionalId: prof };
    req.tenantContext = { authenticated: true, professionalId: prof, empresaId: emp, isPlatformOwner: false };
    next();
  },
}));

import { clientsTable, estudioFacialArquivosTable } from "@workspace/db/schema";
import router from "../routes/estudio-facial";

let isolado: Awaited<ReturnType<typeof startIsolatedPostgres>>;
let servidor: ReturnType<ReturnType<typeof express>["listen"]>;
let base = "";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypmp42"), Buffer.alloc(20)]);
const OBJ = Buffer.from("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n");
const A = { "x-prof": "1", "x-emp": "5" }, B = { "x-prof": "2", "x-emp": "6" };

beforeAll(async () => {
  isolado = await startIsolatedPostgres();
  await isolado.pool.query(createTableFromSchema(clientsTable));
  await isolado.pool.query(createTableFromSchema(estudioFacialArquivosTable));
  await isolado.pool.query(`CREATE UNIQUE INDEX ON estudio_facial_arquivos (client_id, slot, vista) WHERE deleted_at IS NULL`);
  await isolado.pool.query(`INSERT INTO clients (id, name, empresa_id, status) VALUES (42,'Cliente A sintético',5,'active'),(77,'Cliente B sintético',6,'active')`);
  h.db = drizzle(isolado.pool);
  const app = express(); app.use(express.json()); app.use(router);
  servidor = app.listen(0);
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}, 90000);
afterAll(async () => { servidor?.close(); if (isolado) await isolado.stop(); }, 60000);

function enviar(id: number, hdr: Record<string, string>, campos: Record<string, string>, arq: Buffer, nome: string) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.append(k, v);
  f.append("file", new Blob([new Uint8Array(arq)]), nome);
  return fetch(`${base}/clients/${id}/estudio-facial`, { method: "POST", headers: hdr, body: f });
}

describe("Estúdio Facial: persistência privada e isolamento entre empresas", () => {
  it("sem acesso profissional nada é lido nem escrito", async () => {
    expect((await fetch(`${base}/clients/42/estudio-facial`)).status).toBe(401);
    expect((await enviar(42, {}, { slot: "antes", vista: "frente" }, PNG, "a.png")).status).toBe(401);
  });
  it("grava o original byte a byte e devolve na leitura da mesma clínica", async () => {
    const r = await enviar(42, A, { slot: "antes", vista: "frente", tomadaEm: "2026-12-01", origem: "Teste" }, PNG, "a.png");
    expect(r.status).toBe(201);
    const j = await r.json() as { id: number; sha256: string };
    const lista = await (await fetch(`${base}/clients/42/estudio-facial`, { headers: A })).json() as { arquivos: { id: number; slot: string }[] };
    expect(lista.arquivos.map((x) => x.slot)).toEqual(["antes"]);
    const arq = await fetch(`${base}/clients/42/estudio-facial/${j.id}/arquivo`, { headers: A });
    expect(Buffer.from(await arq.arrayBuffer()).equals(PNG)).toBe(true);
    expect(arq.headers.get("content-type")).toBe("image/png");
  });
  it("outra empresa não lê, não lista, não grava, não altera nem remove", async () => {
    const lista = await fetch(`${base}/clients/42/estudio-facial`, { headers: B });
    expect(lista.status).toBe(404);
    const { rows } = await isolado.pool.query("SELECT id FROM estudio_facial_arquivos WHERE client_id=42");
    const id = rows[0].id;
    expect((await fetch(`${base}/clients/42/estudio-facial/${id}/arquivo`, { headers: B })).status).toBe(404);
    expect((await enviar(42, B, { slot: "depois", vista: "frente" }, PNG, "b.png")).status).toBe(404);
    expect((await fetch(`${base}/clients/42/estudio-facial/${id}`, { method: "DELETE", headers: B })).status).toBe(404);
    expect((await fetch(`${base}/clients/42/estudio-facial/${id}`, { method: "PATCH", headers: { ...B, "content-type": "application/json" }, body: JSON.stringify({ origem: "x" }) })).status).toBe(404);
    // arquivo do cliente 42 pedido pelo caminho do cliente 77 da outra clínica também falha
    expect((await fetch(`${base}/clients/77/estudio-facial/${id}/arquivo`, { headers: B })).status).toBe(404);
    const { rows: depois } = await isolado.pool.query("SELECT count(*)::int n FROM estudio_facial_arquivos WHERE client_id=42");
    expect(depois[0].n).toBe(1);
  });
  it("recusa conteúdo falso: texto como PNG, vista faltando, MP4 fora da referência", async () => {
    expect((await enviar(42, A, { slot: "depois", vista: "frente" }, Buffer.from("texto qualquer longo"), "x.png")).status).toBe(400);
    expect((await enviar(42, A, { slot: "depois", vista: "unica" }, PNG, "x.png")).status).toBe(400);
    expect((await enviar(42, A, { slot: "antes", vista: "frente" }, MP4, "v.mp4")).status).toBe(400);
    expect((await enviar(42, A, { slot: "implante", vista: "unica" }, Buffer.from("nao e malha"), "i.obj")).status).toBe(400);
  });
  it("aceita MP4 como referência, malha OBJ como implante e o antes não vira depois", async () => {
    expect((await enviar(42, A, { slot: "referencia", vista: "unica" }, MP4, "v.mp4")).status).toBe(201);
    expect((await enviar(42, A, { slot: "implante", vista: "unica" }, OBJ, "i.obj")).status).toBe(201);
    const lista = await (await fetch(`${base}/clients/42/estudio-facial`, { headers: A })).json() as { arquivos: { slot: string; tipo: string }[] };
    expect(lista.arquivos.filter((x) => x.slot === "depois")).toEqual([]);
    expect(lista.arquivos.find((x) => x.slot === "referencia")?.tipo).toBe("video");
  });
  it("substituir e remover preservam o original (só marca deleted_at)", async () => {
    await enviar(42, A, { slot: "antes", vista: "frente" }, PNG, "a2.png");
    const { rows } = await isolado.pool.query("SELECT id, deleted_at, storage_path FROM estudio_facial_arquivos WHERE slot='antes' ORDER BY id");
    expect(rows.length).toBe(2);
    expect(rows[0].deleted_at).not.toBeNull();
    expect(h.objetos.has(rows[0].storage_path)).toBe(true);
    const del = await fetch(`${base}/clients/42/estudio-facial/${rows[1].id}`, { method: "DELETE", headers: A });
    expect(del.status).toBe(200);
    const { rows: apos } = await isolado.pool.query("SELECT count(*)::int n FROM estudio_facial_arquivos WHERE slot='antes'");
    expect(apos[0].n).toBe(2);
    expect(h.objetos.has(rows[1].storage_path)).toBe(true);
  });
  it("a clínica B grava no próprio cliente sem ver os arquivos da A", async () => {
    expect((await enviar(77, B, { slot: "antes", vista: "frente" }, PNG, "b.png")).status).toBe(201);
    const l = await (await fetch(`${base}/clients/77/estudio-facial`, { headers: B })).json() as { arquivos: unknown[] };
    expect(l.arquivos.length).toBe(1);
    expect((await fetch(`${base}/clients/77/estudio-facial`, { headers: A })).status).toBe(404);
  });
  const VIDEO = "../../attached_assets/WhatsApp_Video_2026-12-12_at_20.35.01_1797261341553.mp4";
  it.skipIf(!existsSync(VIDEO))("vídeo MP4 real (5,6 MB) é aceito como referência e volta idêntico; como antes é recusado", async () => {
    const v = readFileSync(VIDEO);
    expect((await enviar(42, A, { slot: "antes", vista: "frente" }, v, "v.mp4")).status).toBe(400);
    const r = await enviar(42, A, { slot: "referencia", vista: "unica" }, v, "v.mp4");
    expect(r.status).toBe(201);
    const j = await r.json() as { id: number; sha256: string };
    expect(j.sha256).toBe(createHash("sha256").update(v).digest("hex"));
    const volta = await fetch(`${base}/clients/42/estudio-facial/${j.id}/arquivo`, { headers: A });
    expect(volta.headers.get("content-type")).toBe("video/mp4");
    expect(Buffer.from(await volta.arrayBuffer()).equals(v)).toBe(true);
    expect((await fetch(`${base}/clients/42/estudio-facial/${j.id}/arquivo`, { headers: B })).status).toBe(404);
  });
});
