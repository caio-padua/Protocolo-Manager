// Código numérico de acesso do cliente (recuperar senha). O código vale por tempo curto, tem número
// máximo de tentativas e é guardado só como assinatura (HMAC), nunca em texto puro.
// A quantidade de dígitos fica numa constante: trocar de 6 para 8 é mudar um número.
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const CODIGO_DIGITOS = 6;
export const CODIGO_VALIDADE_MIN = 10;
export const CODIGO_MAX_TENTATIVAS = 5;
export const CODIGO_MAX_PEDIDOS_POR_HORA = 3;
export const TOKEN_DEFINIR_SENHA_MIN = 15;

const SEGREDO = process.env.SESSION_SECRET || randomBytes(32).toString("hex");

export interface Banco { query: (texto: string, valores?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }> }
export type Destino = { empresaId: number | null; clinicaNome: string | null; telefone: string | null; email: string | null; telegramChatId: string | null };
export type ResultadoCanal = { ok: boolean; motivo?: string };
/** Entrega pelos canais disponíveis (WhatsApp, Telegram, e-mail). Devolve o resultado de cada canal tentado. */
export type Entrega = (destino: Destino, mensagem: string, clientId: number, codigo: string) => Promise<Record<string, ResultadoCanal>>;

export const soDigitos = (v: unknown): string => (typeof v === "string" ? v.replace(/\D/g, "") : "");

export function novoCodigo(): string {
  return String(randomInt(0, 10 ** CODIGO_DIGITOS)).padStart(CODIGO_DIGITOS, "0");
}
export function assinarCodigo(clientId: number, codigo: string): string {
  return createHmac("sha256", SEGREDO).update(`${clientId}:${codigo}`).digest("hex");
}
function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex"); const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function criarTabelaCodigos(db: Banco): Promise<void> {
  await db.query(`CREATE TABLE IF NOT EXISTS cliente_codigos_acesso (
    id SERIAL PRIMARY KEY,
    client_id INTEGER NOT NULL,
    finalidade TEXT NOT NULL DEFAULT 'recuperacao',
    codigo_hash TEXT NOT NULL,
    expira_em TIMESTAMPTZ NOT NULL,
    tentativas INTEGER NOT NULL DEFAULT 0,
    usado_em TIMESTAMPTZ,
    canal TEXT NOT NULL DEFAULT 'whatsapp',
    entrega TEXT NOT NULL DEFAULT 'pendente',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await db.query("CREATE INDEX IF NOT EXISTS cliente_codigos_acesso_cliente_idx ON cliente_codigos_acesso (client_id, criado_em DESC)");
}

/** Pede um código. Nunca revela se o CPF existe: quem chama responde igual em todos os casos. */
export async function solicitarCodigo(db: Banco, cpf: string, entregar: Entrega): Promise<"enviado" | "ignorado"> {
  const digitos = soDigitos(cpf);
  if (digitos.length !== 11) return "ignorado";
  const c = await db.query(
    `SELECT c.id, c.phone, c.email, c.telegram_chat_id, c.empresa_id, (SELECT e.nome FROM empresas e WHERE e.id = c.empresa_id) AS clinica FROM clients c WHERE regexp_replace(coalesce(c.cpf,''),'[^0-9]','','g') = $1 AND c.deleted_at IS NULL LIMIT 2`, [digitos]);
  if (c.rows.length !== 1) return "ignorado"; // sem cadastro ou CPF repetido: triagem humana, nunca adivinha
  const { id, phone, email, telegram_chat_id, clinica, empresa_id } = c.rows[0] as { empresa_id: number | null; clinica: string | null; id: number; phone: string | null; email: string | null; telegram_chat_id: string | null };
  const destino: Destino = {
    empresaId: empresa_id ? Number(empresa_id) : null,
    clinicaNome: clinica ? String(clinica).slice(0, 80) : null,
    telefone: soDigitos(phone).length >= 10 ? String(phone) : null,
    email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    telegramChatId: telegram_chat_id ? String(telegram_chat_id) : null,
  };
  if (!destino.telefone && !destino.email && !destino.telegramChatId) return "ignorado";
  const n = await db.query(
    `SELECT COUNT(*)::int AS n FROM cliente_codigos_acesso WHERE client_id = $1 AND criado_em > NOW() - INTERVAL '1 hour'`, [id]);
  if ((n.rows[0]?.n ?? 0) >= CODIGO_MAX_PEDIDOS_POR_HORA) return "ignorado";
  const codigo = novoCodigo();
  const ins = await db.query(
    `INSERT INTO cliente_codigos_acesso (client_id, codigo_hash, expira_em)
     VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval) RETURNING id`,
    [id, assinarCodigo(id, codigo), String(CODIGO_VALIDADE_MIN)]);
  const r = await entregar(destino, `${destino.clinicaNome ? destino.clinicaNome + ': s' : 'S'}eu código de acesso é ${codigo}. Vale por ${CODIGO_VALIDADE_MIN} minutos. Não compartilhe com ninguém.`, id, codigo)
    .catch(() => ({ geral: { ok: false, motivo: "erro" } } as Record<string, ResultadoCanal>));
  const resumo = Object.entries(r).map(([canal, x]) => `${canal}:${x.ok ? "enviado" : `falhou(${(x.motivo ?? "erro").slice(0, 40)})`}`).join(",");
  await db.query("UPDATE cliente_codigos_acesso SET entrega = $2, canal = $3 WHERE id = $1",
    [ins.rows[0].id, resumo.slice(0, 300) || "nenhum", Object.keys(r).join(",").slice(0, 60) || "nenhum"]);
  return "enviado";
}

export type ResultadoConfirmacao = { ok: true; token: string } | { ok: false };

/** Confere o código. Sucesso gera o token de uma só vez para definir a senha (tela já existente). */
export async function confirmarCodigo(db: Banco, cpf: string, codigo: string, novoToken: () => string): Promise<ResultadoConfirmacao> {
  const digitos = soDigitos(cpf);
  const cod = soDigitos(codigo);
  if (digitos.length !== 11 || cod.length !== CODIGO_DIGITOS) return { ok: false };
  const c = await db.query(
    `SELECT id FROM clients WHERE regexp_replace(coalesce(cpf,''),'[^0-9]','','g') = $1 AND deleted_at IS NULL LIMIT 2`, [digitos]);
  if (c.rows.length !== 1) return { ok: false };
  const id = c.rows[0].id as number;
  // Conta a tentativa ANTES de comparar e só no código vigente: impede adivinhar em paralelo.
  const t = await db.query(
    `UPDATE cliente_codigos_acesso SET tentativas = tentativas + 1
     WHERE id = (SELECT id FROM cliente_codigos_acesso WHERE client_id = $1 AND usado_em IS NULL AND expira_em > NOW()
                 AND tentativas < $2 ORDER BY criado_em DESC LIMIT 1)
     RETURNING id, codigo_hash`, [id, CODIGO_MAX_TENTATIVAS]);
  if (t.rows.length === 0) return { ok: false };
  if (!iguais(t.rows[0].codigo_hash, assinarCodigo(id, cod))) return { ok: false };
  const uso = await db.query("UPDATE cliente_codigos_acesso SET usado_em = NOW() WHERE id = $1 AND usado_em IS NULL RETURNING id", [t.rows[0].id]);
  if (uso.rows.length === 0) return { ok: false };
  const token = novoToken();
  await db.query(
    `UPDATE clients SET password_set_token = $2, password_set_token_expires_at = NOW() + ($3 || ' minutes')::interval WHERE id = $1`,
    [id, token, String(TOKEN_DEFINIR_SENHA_MIN)]);
  return { ok: true, token };
}
