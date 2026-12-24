/**
 * PAX MEMBER — contratos versionados de dados MÍNIMOS para Care (cofre separado), Finance e Invest (PM-MED-02, só DEV).
 * Regras: sem CPF como chave pública (identificador opaco por destino), sem dado médico, financeiro ou bancário,
 * sem compartilhar perfil automaticamente (escolha explícita, por destino, revogável, com histórico só de inclusão).
 * Finance e Invest nascem BLOQUEADOS; o consumidor é simulado localmente e não faz nenhuma chamada externa.
 */
import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { ErroPM, garantirCadastroProgressivo } from "./cadastro-progressivo";

type Linhas<T> = { rows: T[] };
const ler = async <T>(q: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;

export type Destino = "care" | "finance" | "invest";
export const DESTINOS: Destino[] = ["care", "finance", "invest"];
export interface Contrato { destino: Destino; versao: string; titulo: string; finalidade: string; campos: readonly string[]; descricao: string; bloqueioPadrao: boolean; variavelLiberacao?: string }

/** Fonte canônica dos contratos. Mudar campos = nova versão; nunca editar uma versão publicada. */
export const CONTRATOS: Record<Destino, Contrato> = {
  care: { destino: "care", versao: "care.v1", titulo: "PAX Care (cofre separado)", finalidade: "Personalizar a experiência do cliente no PAX Care",
    campos: ["paxId", "nomeUso", "idioma", "formaAprender", "canal", "horario", "textoAmpliado", "vinculos"],
    descricao: "Só identificador opaco e preferências de atendimento. Exames, documentos e medidas ficam no cofre do Care, com autorização própria.", bloqueioPadrao: false },
  finance: { destino: "finance", versao: "finance.v1", titulo: "PAX Finance", finalidade: "Apresentar o serviço financeiro na língua e canal escolhidos",
    campos: ["paxId", "nomeUso", "idioma", "canal"], descricao: "Sem dados de saúde, sem CPF, sem conta ou valor. Bloqueado neste ambiente.", bloqueioPadrao: true, variavelLiberacao: "PM_INTEROP_FINANCE_ATIVA" },
  invest: { destino: "invest", versao: "invest.v1", titulo: "PAX Invest", finalidade: "Entregar educação financeira na forma de aprender escolhida",
    campos: ["paxId", "nomeUso", "idioma", "formaAprender"], descricao: "Sem dados de saúde, sem CPF, sem conta ou valor. Bloqueado neste ambiente.", bloqueioPadrao: true, variavelLiberacao: "PM_INTEROP_INVEST_ATIVA" },
};

/** Chaves que NUNCA podem aparecer em nenhum payload, em qualquer profundidade. */
const PROIBIDAS = /cpf|rg\b|nasc|birth|endereco|address|email|phone|telefone|celular|exame|laudo|peso|altura|cintura|diagn|medic|saude|saldo|banco|conta|agencia|pix|cartao|renda|valor|iban/i;

export function bloqueado(destino: Destino): { bloqueado: boolean; motivo: string } {
  const c = CONTRATOS[destino];
  if (!c.bloqueioPadrao) return { bloqueado: false, motivo: "" };
  const env = process.env["NODE_ENV"];
  const liberado = (env === "development" || env === "test") && process.env[c.variavelLiberacao!] === "1";
  return liberado ? { bloqueado: false, motivo: "" } : { bloqueado: true, motivo: "Bloqueado neste ambiente. Ainda não existe serviço consumidor autorizado." };
}

function paxIdOpaco(destino: Destino, clientId: number): string {
  const seg = process.env["SESSION_SECRET"];
  if (!seg) throw new ErroPM(500, "interop_segredo", "Segredo de pseudonimização ausente.");
  return createHmac("sha256", seg).update(`pax-member:${destino}:${clientId}`).digest("hex").slice(0, 32);   // diferente por destino: não permite cruzar perfis
}

let pronto: Promise<void> | null = null;
export function garantirInterop(): Promise<void> {
  pronto ??= (async () => {
    await garantirCadastroProgressivo();
    await db.execute(sql`CREATE TABLE IF NOT EXISTS pm_interop_escolhas (id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), destino TEXT NOT NULL, ativo BOOLEAN NOT NULL, versao_contrato TEXT NOT NULL, finalidade TEXT NOT NULL, em TIMESTAMPTZ NOT NULL DEFAULT NOW(), CONSTRAINT pm_interop_destino_ck CHECK (destino IN ('care','finance','invest')))`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS pm_interop_escolhas_cli ON pm_interop_escolhas (client_id, destino, id DESC)`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}
const destinoOk = (d: string): Destino => { if (!(DESTINOS as string[]).includes(d)) throw new ErroPM(404, "destino", "Destino inexistente."); return d as Destino; };
/** Só vale o ÚLTIMO evento, e só se ele aceitou a versão E a finalidade vigentes. Mudou o contrato = precisa de novo aceite (sem ressurreição). */
async function estadoEscolha(clientId: number, destino: Destino): Promise<{ ativo: boolean; desatualizado: boolean }> {
  const u = (await ler<{ ativo: boolean; versao_contrato: string; finalidade: string }>(sql`SELECT ativo, versao_contrato, finalidade FROM pm_interop_escolhas WHERE client_id=${clientId} AND destino=${destino} ORDER BY id DESC LIMIT 1`))[0];
  if (!u || !u.ativo) return { ativo: false, desatualizado: false };
  const c = CONTRATOS[destino];
  const vigente = u.versao_contrato === c.versao && u.finalidade === c.finalidade;
  return { ativo: vigente, desatualizado: !vigente };
}
const escolhaAtual = async (clientId: number, destino: Destino) => (await estadoEscolha(clientId, destino)).ativo;

export async function listarInterop(clientId: number) {
  await garantirInterop();
  const out = [];
  for (const d of DESTINOS) {
    const c = CONTRATOS[d]; const b = bloqueado(d); const e = await estadoEscolha(clientId, d);
    out.push({ aceiteDesatualizado: !b.bloqueado && e.desatualizado, destino: d, versaoContrato: c.versao, titulo: c.titulo, finalidade: c.finalidade, campos: c.campos, descricao: c.descricao, bloqueado: b.bloqueado, motivo: b.motivo, ativo: !b.bloqueado && e.ativo });
  }
  return out;
}

/** Escolha explícita do titular. Ligar exige destino liberado; DESLIGAR é sempre permitido (revogação imediata). */
export async function definirEscolha(clientId: number, destinoRaw: string, ativo: unknown, exibido?: { versaoContrato?: unknown; finalidade?: unknown }) {
  await garantirInterop();
  const destino = destinoOk(destinoRaw);
  if (typeof ativo !== "boolean") throw new ErroPM(400, "ativo", "Informe ativo verdadeiro ou falso.");
  const c = CONTRATOS[destino];
  if (ativo) {
    if (bloqueado(destino).bloqueado) throw new ErroPM(423, "interop_bloqueado", "Este destino está bloqueado neste ambiente.");
    // O aceite vale para o contrato que a pessoa VIU. Aba velha (versão ou finalidade diferentes) não aceita termos novos.
    if (typeof exibido?.versaoContrato !== "string" || typeof exibido?.finalidade !== "string") throw new ErroPM(400, "contrato_exibido", "Informe a versão e a finalidade do contrato exibido.");
    if (exibido.versaoContrato !== c.versao || exibido.finalidade !== c.finalidade) throw new ErroPM(409, "contrato_mudou", "O contrato mudou desde que esta tela foi aberta. Recarregue e leia de novo antes de autorizar.");
  }
  await db.execute(sql`INSERT INTO pm_interop_escolhas (client_id, destino, ativo, versao_contrato, finalidade) VALUES (${clientId}, ${destino}, ${ativo}, ${c.versao}, ${c.finalidade})`);
  return { destino, ativo, versaoContrato: c.versao };
}

export function validarPayload(destino: Destino, payload: Record<string, unknown>): string[] {
  const c = CONTRATOS[destino]; const erros: string[] = [];
  const varrer = (o: unknown, caminho: string) => {
    if (o && typeof o === "object") for (const [k, v] of Object.entries(o as Record<string, unknown>)) { if (PROIBIDAS.test(k)) erros.push(`chave proibida: ${caminho}${k}`); varrer(v, `${caminho}${k}.`); }
  };
  varrer(payload, "");
  for (const k of Object.keys(payload)) if (k !== "contrato" && !c.campos.includes(k)) erros.push(`campo fora do contrato: ${k}`);
  if (payload["contrato"] !== c.versao) erros.push("versão do contrato divergente");
  const id = String(payload["paxId"] ?? ""); if (!/^[0-9a-f]{32}$/.test(id)) erros.push("paxId deve ser opaco");
  return erros;
}

/** Monta o que SERIA entregue. Só existe com escolha ativa e destino liberado; nunca inclui CPF nem dado de saúde ou dinheiro. */
export async function montarPayload(clientId: number, destinoRaw: string): Promise<Record<string, unknown>> {
  await garantirInterop();
  const destino = destinoOk(destinoRaw);
  if (bloqueado(destino).bloqueado) throw new ErroPM(423, "interop_bloqueado", "Este destino está bloqueado neste ambiente.");
  if (!(await escolhaAtual(clientId, destino))) throw new ErroPM(403, "sem_escolha", "Você não escolheu compartilhar com este destino.");
  const p = (await ler<{ nome_uso: string | null; idioma: string | null; forma_aprender: string | null; canal: string | null; horario: string | null; texto_ampliado: boolean | null }>(sql`SELECT nome_uso, idioma, forma_aprender, canal, horario, texto_ampliado FROM pm_preferencias_atendimento WHERE client_id=${clientId}`))[0];
  const todos: Record<string, unknown> = {
    paxId: paxIdOpaco(destino, clientId), nomeUso: p?.nome_uso ?? null, idioma: p?.idioma ?? null, formaAprender: p?.forma_aprender ?? null, canal: p?.canal ?? null, horario: p?.horario ?? null, textoAmpliado: p?.texto_ampliado ?? false,
    vinculos: (await ler<{ empresa_id: number }>(sql`SELECT empresa_id FROM paxcare_vinculos WHERE client_id=${clientId} AND status='ativo' ORDER BY empresa_id`)).map((v) => ({ empresaId: v.empresa_id })),
  };
  const c = CONTRATOS[destino];
  const payload: Record<string, unknown> = { contrato: c.versao };
  for (const k of c.campos) payload[k] = todos[k];
  const erros = validarPayload(destino, payload);
  if (erros.length) throw new ErroPM(500, "interop_invalido", `Payload recusado: ${erros.join("; ")}`);
  return payload;
}

/** Consumidor SIMULADO e local: confere o contrato; não faz rede, não grava, não envia nada. */
export function consumidorSimulado(destino: Destino, payload: Record<string, unknown>): { aceito: boolean; motivos: string[] } {
  if (bloqueado(destino).bloqueado) return { aceito: false, motivos: ["destino bloqueado"] };
  const motivos = validarPayload(destino, payload);
  return { aceito: motivos.length === 0, motivos };
}
