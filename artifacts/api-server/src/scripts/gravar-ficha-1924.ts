/**
 * Gravação ADITIVA na ficha real do Dr. Caio (cliente 1924, empresa 5), DEV, por ordem escrita dele em 24/12/2026.
 * Só INSERE registros novos (STL extraídos do ZIP original e 4 fotos). O ZIP original (exame 1) e qualquer outro registro NUNCA são alterados ou apagados.
 * Nenhum envio a IA. Repetível: o índice único (empresa, cliente, sha, nome) impede duplicar.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { db, pool } from "@workspace/db";
import { armazenamentoPadrao } from "../lib/odonto/armazenamento-padrao";
import { registrarExame } from "../lib/odonto/odonto-servico";

const EMPRESA = 5, CLIENTE = 1924, DIR = "/home/runner/workspace/attached_assets";
const exec = (q: any) => db.execute(q) as any;
const arm = armazenamentoPadrao();
const ZIP = "19555_1795810357523_CAIO_HENRIQUE_FERNANDES_STL_(1)_(2)_1798149606566.zip";
try {
  const saida: unknown[] = [];
  for (const n of ["upper", "lower", "bite1", "bite2", "bite3"]) {
    const bytes = execFileSync("unzip", ["-p", `${DIR}/${ZIP}`, `${n}.stl`], { maxBuffer: 64 * 1024 * 1024 });
    const r = await registrarExame(exec, arm, EMPRESA, { clientId: CLIENTE, nomeArquivo: `${n}.stl`, categoria: "scan", bytes, nomeOrigem: "ZIP original do scanner intraoral (exame 1)", grupoImportacao: "real-1924-2026-12-24", dataExame: "2026-11-28", notas: "STL extraído do ZIP original, sem alteração. Arquivo original preservado." });
    saida.push({ arquivo: `${n}.stl`, ...r });
  }
  const fotos: Array<[string, string]> = [["WhatsApp_Image_2026-12-12_at_19.57.52_1798149792831.jpeg", "foto-intraoral-1.jpeg"], ["WhatsApp_Image_2026-12-12_at_19.57.52_(1)_1798149792830.jpeg", "foto-intraoral-2.jpeg"], ["WhatsApp_Image_2026-12-12_at_19.57.52_(2)_1798149792830.jpeg", "foto-intraoral-3.jpeg"], ["WhatsApp_Image_2026-12-12_at_19.57.52_(3)_1798149792831.jpeg", "foto-intraoral-4.jpeg"]];
  for (const [orig, nome] of fotos) {
    const r = await registrarExame(exec, arm, EMPRESA, { clientId: CLIENTE, nomeArquivo: nome, categoria: "photo", bytes: readFileSync(`${DIR}/${orig}`), nomeOrigem: orig.replace(/_\d{13}\.jpeg$/, ".jpeg"), grupoImportacao: "real-1924-2026-12-24", dataExame: "2026-12-12", notas: "Foto intraoral enviada pelo próprio cliente (WhatsApp, 12/12/2026). Original sem alteração." });
    saida.push({ arquivo: nome, ...r });
  }
  console.log(JSON.stringify(saida, null, 1));
} catch (e) { console.log("ERRO", String((e as Error).message ?? e)); process.exitCode = 1; } finally { await pool.end(); }
