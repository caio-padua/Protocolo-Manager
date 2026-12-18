// Baixa o atlas anatômico básico do projeto DRESTEVES (origem autorizada) para o armazenamento privado.
// Só leitura da origem; confere tamanho e GLB; grava manifesto com SHA-256. Rodar: npx tsx scripts-atlas-baixar.mts
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { ObjectStorageService } from "./src/lib/objectStorage";

const RAIZ = "../../generated-artifacts/espelho-DRESTEVES/arquivos/src/assets";
const ORIGEM = "https://drbrunoesteves.com.br";
const apontadores = [
  ...readdirSync(`${RAIZ}/anatomy-v2`).filter((n) => /^tooth-\d\d\.glb\.asset\.json$/.test(n)).map((n) => `${RAIZ}/anatomy-v2/${n}`),
  `${RAIZ}/models/dental-core-v2.glb.asset.json`,
];
const svc = new ObjectStorageService();
const manifesto: any[] = [];
for (const p of apontadores) {
  const a = JSON.parse(readFileSync(p, "utf8"));
  const r = await fetch(`${ORIGEM}${a.url}`);
  if (!r.ok) throw new Error(`${a.original_filename}: HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length !== a.size) throw new Error(`${a.original_filename}: tamanho ${b.length} diferente do apontador ${a.size}`);
  if (b.subarray(0, 4).toString("latin1") !== "glTF") throw new Error(`${a.original_filename}: não é GLB`);
  await svc.savePrivateObject(`atlas/dresteves/${a.original_filename}`, b, "model/gltf-binary");
  manifesto.push({ arquivo: a.original_filename, fdi: /tooth-(\d\d)/.exec(a.original_filename)?.[1] ?? null, bytes: b.length, sha256: createHash("sha256").update(b).digest("hex"), idOrigem: a.asset_id, criadoNaOrigem: a.created_at });
  console.log("ok", a.original_filename, b.length);
}
writeFileSync("assets/atlas/manifesto.json", JSON.stringify({ projeto: "caio-padua/DRESTEVES", commit: "45f11acef8da82948c4008dbdac43d4ee4fac6c5", origemDosBinarios: ORIGEM, baixadoEm: new Date().toISOString(), arquivos: manifesto }, null, 1));
