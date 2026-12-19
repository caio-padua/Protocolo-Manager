// Estudos gravados do MATRIX: lentes (desenho + versões) e implantes de ESTUDO por cliente e arcada.
// Só parâmetros pequenos, nunca malha. Cada gravação é uma versão nova (nada é apagado ou sobrescrito).
import { sql } from "drizzle-orm";
import { ErroOdonto, exigirCliente, type Executor } from "./odonto-servico";

const FDI = new Set([...[1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((d) => q * 10 + d))]);
const MODOS = new Set(["preserve", "soften", "repair"]);
const QUINAS = new Set(["natural", "square", "round", "point"]);
const ABRACOS = new Set([0, 0.4, 0.8]);
const ESPESSURAS = new Set(["0.2", "0.4", "0.6"]);
const LIMITE_BYTES = 100_000;

export interface Desenho { mode: string; strength: number; contour: string; wrap: number }
export interface Rascunho { design: Desenho; versions: Desenho[] }
export interface Implante { type: string; material: string; crown: boolean; adjustment?: { xMm: number; yMm: number; zMm: number; tiltXDeg: number; tiltYDeg: number }; channelDiameterMm?: number | null }
export interface EstudoMatrix { rascunhos: Record<string, Rascunho>; implantes: Record<string, Implante> }

const recusa = (msg: string): never => { throw new ErroOdonto(400, `Estudo inválido: ${msg}`); };
const obj = (v: unknown, onde: string): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : recusa(`${onde} precisa ser um objeto.`));
const num = (v: unknown, min: number, max: number, onde: string): number => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : recusa(`${onde} fora do limite.`));

function desenho(v: unknown, onde: string): Desenho {
  const d = obj(v, onde);
  if (typeof d.mode !== "string" || !MODOS.has(d.mode)) recusa(`${onde}: modo desconhecido.`);
  if (typeof d.contour !== "string" || !QUINAS.has(d.contour)) recusa(`${onde}: quina desconhecida.`);
  if (typeof d.wrap !== "number" || !ABRACOS.has(d.wrap)) recusa(`${onde}: abraço desconhecido.`);
  return { mode: d.mode as string, strength: num(d.strength, 0, 100, `${onde}: força`), contour: d.contour as string, wrap: d.wrap as number };
}

function implante(v: unknown, onde: string): Implante {
  const i = obj(v, onde);
  if (typeof i.type !== "string" || !/^[a-z]{2,20}$/.test(i.type)) recusa(`${onde}: tipo.`);
  if (typeof i.material !== "string" || !/^[a-z0-9_-]{1,40}$/.test(i.material)) recusa(`${onde}: material.`);
  if (typeof i.crown !== "boolean") recusa(`${onde}: coroa.`);
  const r: Implante = { type: i.type as string, material: i.material as string, crown: i.crown as boolean };
  if (i.adjustment !== undefined) {
    const a = obj(i.adjustment, `${onde}: ajuste`);
    r.adjustment = { xMm: num(a.xMm, -100, 100, `${onde}: x`), yMm: num(a.yMm, -100, 100, `${onde}: y`), zMm: num(a.zMm, -100, 100, `${onde}: z`), tiltXDeg: num(a.tiltXDeg, -90, 90, `${onde}: inclinação x`), tiltYDeg: num(a.tiltYDeg, -90, 90, `${onde}: inclinação y`) };
  }
  if (i.channelDiameterMm !== undefined && i.channelDiameterMm !== null) r.channelDiameterMm = num(i.channelDiameterMm, 0, 10, `${onde}: canal`);
  else if (i.channelDiameterMm === null) r.channelDiameterMm = null;
  return r;
}

/** Aceita só o formato conhecido; qualquer campo desconhecido é descartado (nunca gravado). */
export function validarEstudo(bruto: unknown): EstudoMatrix {
  if (JSON.stringify(bruto ?? null).length > LIMITE_BYTES) recusa("tamanho acima do limite.");
  const e = obj(bruto, "estudo");
  const rasc = obj(e.rascunhos ?? {}, "rascunhos"), imp = obj(e.implantes ?? {}, "implantes");
  if (Object.keys(rasc).length > 100 || Object.keys(imp).length > 32) recusa("quantidade acima do limite.");
  const rascunhos: Record<string, Rascunho> = {};
  for (const [k, v] of Object.entries(rasc)) {
    const m = /^(\d{2})\/(\d\.\d)$/.exec(k);
    if (!m || !FDI.has(Number(m[1])) || !ESPESSURAS.has(m[2]!)) recusa(`rascunho ${k}: dente ou espessura inválidos.`);
    const r = obj(v, `rascunho ${k}`);
    const versoes = r.versions ?? [];
    if (!Array.isArray(versoes) || versoes.length > 50) recusa(`rascunho ${k}: versões.`);
    rascunhos[k] = { design: desenho(r.design, `rascunho ${k}`), versions: (versoes as unknown[]).map((x, n) => desenho(x, `rascunho ${k} v${String(n + 1)}`)) };
  }
  const implantes: Record<string, Implante> = {};
  for (const [k, v] of Object.entries(imp)) {
    if (!/^\d{2}$/.test(k) || !FDI.has(Number(k))) recusa(`implante ${k}: dente inválido.`);
    implantes[k] = implante(v, `implante ${k}`);
  }
  if (Object.keys(rascunhos).length === 0 && Object.keys(implantes).length === 0) recusa("nada para gravar.");
  return { rascunhos, implantes };
}

export const chaveArcadaValida = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9:|_-]{3,90}$/.test(v);

export interface VersaoEstudo { id: number; versao: number; nome: string; criado_em: string; profissional_id: number | null; payload: EstudoMatrix }

export async function listarEstudos(exec: Executor, empresaId: number, clientId: number, chave: string): Promise<VersaoEstudo[]> {
  await exigirCliente(exec, empresaId, clientId);
  const r = await exec(sql`SELECT id, versao, nome, criado_em::text AS criado_em, profissional_id, payload FROM odonto_estudos_matrix
    WHERE empresa_id = ${empresaId} AND client_id = ${clientId} AND arcada_chave = ${chave} ORDER BY versao DESC LIMIT 20`);
  return r.rows as VersaoEstudo[];
}

/** Grava versão nova. Se o conteúdo for idêntico à última versão, devolve a existente (duplo clique não duplica). */
export async function gravarEstudo(exec: Executor, empresaId: number, clientId: number, profissionalId: number | null, chave: string, nome: string | undefined, bruto: unknown): Promise<{ id: number; versao: number; repetido: boolean }> {
  await exigirCliente(exec, empresaId, clientId);
  const estudo = validarEstudo(bruto);
  const json = JSON.stringify(estudo);
  const ult = await exec(sql`SELECT id, versao, (payload = ${json}::jsonb) AS igual FROM odonto_estudos_matrix
    WHERE empresa_id = ${empresaId} AND client_id = ${clientId} AND arcada_chave = ${chave} ORDER BY versao DESC LIMIT 1`);
  if (ult.rows[0]?.igual === true) return { id: Number(ult.rows[0].id), versao: Number(ult.rows[0].versao), repetido: true };
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    try {
      const r = await exec(sql`INSERT INTO odonto_estudos_matrix (empresa_id, client_id, arcada_chave, profissional_id, versao, nome, payload)
        VALUES (${empresaId}, ${clientId}, ${chave}, ${profissionalId},
          COALESCE((SELECT MAX(versao) FROM odonto_estudos_matrix WHERE empresa_id = ${empresaId} AND client_id = ${clientId} AND arcada_chave = ${chave}), 0) + 1,
          ${(nome ?? "").trim().slice(0, 80) || "Estudo do MATRIX"}, ${json}::jsonb) RETURNING id, versao`);
      return { id: Number(r.rows[0].id), versao: Number(r.rows[0].versao), repetido: false };
    } catch (e) {
      if ((e as { code?: string }).code !== "23505") throw e; // corrida de duas gravações: tenta a próxima versão
    }
  }
  throw new ErroOdonto(409, "Outra gravação simultânea impediu a versão. Tente novamente.");
}
