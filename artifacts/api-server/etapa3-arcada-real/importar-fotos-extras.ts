// Grava no cliente as fotos que o Dr. Caio já mandou e pediu para ficarem salvas (pacote WhatsApp de 23/12/2026, 27 JPEG de 19/12/2026).
// Regras: bytes originais intactos; duplicata barrada por SHA-256; vista NÃO é inventada (subtipo fica vazio = "não classificada"); nada é apagado.
// Rodar de artifacts/api-server: npx tsx etapa3-arcada-real/importar-fotos-extras.ts <pasta com os JPEG> <AAAA-MM-DD> <rótulo do grupo>
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { armazenamentoPadrao } from "../src/lib/odonto/armazenamento-padrao";
import { formatoDaImagem } from "../src/lib/odonto/fotos-clinicas";
const [pasta, data, grupo] = process.argv.slice(2);
if (!pasta || !/^\d{4}-\d{2}-\d{2}$/.test(data ?? "") || !grupo) throw new Error("uso: importar-fotos-extras.ts <pasta> <AAAA-MM-DD> <grupo>");
const EMPRESA = 5, CLIENTE = 1924, arm = armazenamentoPadrao();
let novas = 0, repetidas = 0;
for (const nome of readdirSync(pasta).filter((n) => /\.jpe?g$/i.test(n)).sort()) {
  const bytes = readFileSync(join(pasta, nome)); if (formatoDaImagem(bytes) !== "jpg") { console.log("PULADA (não é JPEG real):", nome); continue; }
  const hash = createHash("sha256").update(bytes).digest("hex"), arquivo = `foto-cliente-${hash.slice(0, 24)}.jpeg`, caminho = `odonto/${EMPRESA}/${CLIENTE}/fotos/${randomUUID()}.jpeg`;
  const nota = `Foto enviada pelo próprio cliente (WhatsApp, ${data.split("-").reverse().join("/")}). Vista NÃO classificada: aguarda decisão humana. Original sem alteração.`;
  const r: any = await db.execute(sql`INSERT INTO odonto_exames (empresa_id, client_id, categoria, area, titulo, nome_arquivo, storage_path, bytes, sha256, notas, nome_origem, grupo_importacao, data_exame)
    VALUES (${EMPRESA}, ${CLIENTE}, 'photo', 'odontologia', ${arquivo}, ${arquivo}, ${caminho}, ${bytes.byteLength}, ${hash}, ${nota}, ${nome}, ${grupo}, ${data})
    ON CONFLICT (empresa_id, client_id, sha256, nome_arquivo) DO NOTHING RETURNING id`);
  if (r.rows.length === 0) { repetidas++; console.log("JÁ EXISTIA:", nome); continue; }
  try { await arm.gravar(caminho, bytes, "image/jpeg"); novas++; console.log("GRAVADA id", r.rows[0].id, nome, bytes.byteLength, "bytes sha", hash.slice(0, 12)); }
  catch (e) { await db.execute(sql`DELETE FROM odonto_exames WHERE id = ${r.rows[0].id} AND empresa_id = ${EMPRESA}`); throw e; } // reserva sem objeto não fica
}
console.log(`novas=${novas} repetidas=${repetidas}`); process.exit(0);
