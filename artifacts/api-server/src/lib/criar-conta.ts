/**
 * "Criar conta" na tela de entrada do App do Cliente (/area).
 * Regras: dado novo só nasce com termo aceito; CPF existente NUNCA é alterado nem revelado;
 * a senha é escolhida pela própria pessoa (data de nascimento sozinha não prova identidade).
 */
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE } from "@workspace/password-policy";
import { isValidCpf } from "./odonto/cpf.js";

export const CODIGO_DIGITOS = 6;
export const CODIGO_VALIDADE_MIN = 60;
export const CODIGO_MAX_TENTATIVAS = 5;
/** Quantos códigos podem ser pedidos por hora para o mesmo CPF, e-mail ou celular (impede inundar a caixa de terceiros). */
export const MAX_PEDIDOS_POR_HORA = 3;

export const MENSAGEM_CODIGO_ENVIADO =
  "Enviamos um código de 6 dígitos para o e-mail e o celular informados. Ele vale por 1 hora. Se não chegar, use Reenviar código. Se você já tinha cadastro, use Esqueci minha senha na tela de entrada.";
export const MENSAGEM_CONTA_CRIADA = "Conta criada. Agora entre com o seu CPF e a senha que você escolheu.";

export type ContaNormalizada = { nome: string; cpf: string; nascimentoIso: string; email: string; telefone: string; senha: string };
export type ResultadoValidacao = { ok: true; v: ContaNormalizada } | { ok: false; erro: string };

const IDADE_MINIMA = 18;
const IDADE_MAXIMA = 120;
const so = (x: unknown): string => String(x ?? "").replace(/\D/g, "");
const txt = (x: unknown, max: number): string => (typeof x === "string" ? x.slice(0, max) : "");

/** DD/MM/AAAA (ou só dígitos) -> AAAA-MM-DD; vazio se não for data real. */
export function nascimentoParaIso(bruto: unknown): string {
  const d = so(bruto);
  if (d.length !== 8) return "";
  const dia = Number(d.slice(0, 2)), mes = Number(d.slice(2, 4)), ano = Number(d.slice(4, 8));
  const t = new Date(Date.UTC(ano, mes - 1, dia));
  if (t.getUTCFullYear() !== ano || t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== dia) return "";
  return `${String(ano).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

export function idadeEm(nascimentoIso: string, hoje: Date): number {
  const [a, m, d] = nascimentoIso.split("-").map(Number);
  let idade = hoje.getUTCFullYear() - a;
  if (hoje.getUTCMonth() + 1 < m || (hoje.getUTCMonth() + 1 === m && hoje.getUTCDate() < d)) idade -= 1;
  return idade;
}

export function validarCriarConta(corpo: unknown, hoje: Date = new Date()): ResultadoValidacao {
  const b = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  if (!(b["aceiteTermo"] === true || b["aceiteTermo"] === "true")) return { ok: false, erro: "Leia o termo e clique em ACEITO AS CONDIÇÕES para criar a conta." };
  const nome = txt(b["nome"], 200).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (nome.length < 5 || nome.length > 120 || nome.split(" ").length < 2) return { ok: false, erro: "Informe nome e sobrenome." };
  const cpf = so(txt(b["cpf"], 30));
  if (!isValidCpf(cpf)) return { ok: false, erro: "CPF inválido. Confira os 11 dígitos." };
  const nascimentoIso = nascimentoParaIso(txt(b["nascimento"], 20));
  if (!nascimentoIso) return { ok: false, erro: "Data de nascimento inválida. Use DD/MM/AAAA." };
  const idade = idadeEm(nascimentoIso, hoje);
  if (idade < IDADE_MINIMA) return { ok: false, erro: "A conta própria é para maiores de 18 anos. Para menores, a clínica faz o cadastro com o responsável." };
  if (idade > IDADE_MAXIMA) return { ok: false, erro: "Data de nascimento inválida. Use DD/MM/AAAA." };
  const email = txt(b["email"], 300).trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, erro: "E-mail inválido." };
  const tel = so(txt(b["celular"], 30));
  if (tel.length < 10 || tel.length > 11) return { ok: false, erro: "Celular inválido. Informe DDD e número." };
  const senha = b["senha"];
  if (!isAppPasswordValid(senha)) return { ok: false, erro: PASSWORD_POLICY_MESSAGE };
  if (senha !== b["confirmacaoSenha"]) return { ok: false, erro: "A confirmação da senha não confere." };
  const telefone = tel.length === 11 ? `(${tel.slice(0, 2)}) ${tel.slice(2, 7)}-${tel.slice(7)}` : `(${tel.slice(0, 2)}) ${tel.slice(2, 6)}-${tel.slice(6)}`;
  return { ok: true, v: { nome, cpf, nascimentoIso, email, telefone, senha } };
}


// ------------------------------------------------------------------------------------------------
// Confirmação por código: a conta NÃO existe até o código ser digitado. O pedido fica guardado em
// cadastro_pendente (senha já em hash). O código prova posse do e-mail/celular informado, não do CPF:
// por isso a conta nasce marcada em cliente_cadastro_origem para a clínica conferir o documento.
// ------------------------------------------------------------------------------------------------
const SEGREDO = process.env["SESSION_SECRET"] || randomBytes(32).toString("hex");

export interface Banco { query: (texto: string, valores?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }> }
export interface BancoComTransacao extends Banco { connect: () => Promise<Banco & { release: () => void }> }
export type Destino = { email: string; telefone: string; clinicaNome: string | null };
export type ResultadoCanal = { ok: boolean; motivo?: string };
export type Entrega = (destino: Destino, mensagem: string, codigo: string) => Promise<Record<string, ResultadoCanal>>;
export type Contexto = { ip: string | null; dispositivo: string | null };
export type CriarClienteFn = (tx: Banco, v: ContaNormalizada & { senhaHash: string }) => Promise<{ id: number }>;
export type RegistrarAceiteFn = (tx: Banco, p: { clientId: number; ip: string | null; dispositivo: string | null }) => Promise<void>;

export function novoCodigo(): string { return String(randomInt(0, 10 ** CODIGO_DIGITOS)).padStart(CODIGO_DIGITOS, "0"); }
export function assinarCodigo(cpf: string, codigo: string): string {
  return createHmac("sha256", SEGREDO).update(`criar-conta:${cpf}:${codigo}`).digest("hex");
}
function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
export function mensagemDoCodigo(clinica: string | null, codigo: string): string {
  return `${clinica ? `${clinica}: c` : "C"}ódigo para confirmar o seu cadastro: ${codigo}. Vale por ${CODIGO_VALIDADE_MIN === 60 ? "1 hora" : `${CODIGO_VALIDADE_MIN} minutos`}. Não compartilhe com ninguém.`;
}

export async function criarTabelasCriarConta(db: Banco): Promise<void> {
  await db.query(`CREATE TABLE IF NOT EXISTS cadastro_pendente (
    id SERIAL PRIMARY KEY, cpf TEXT NOT NULL, nome TEXT NOT NULL, nascimento TEXT NOT NULL, email TEXT NOT NULL, telefone TEXT NOT NULL,
    senha_hash TEXT NOT NULL, termo_versao TEXT NOT NULL, codigo_hash TEXT NOT NULL, expira_em TIMESTAMPTZ NOT NULL,
    tentativas INTEGER NOT NULL DEFAULT 0, usado_em TIMESTAMPTZ, ip TEXT, dispositivo TEXT, entrega TEXT NOT NULL DEFAULT 'pendente',
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await db.query("CREATE INDEX IF NOT EXISTS cadastro_pendente_cpf_idx ON cadastro_pendente (cpf, criado_em DESC)");
  await db.query("CREATE INDEX IF NOT EXISTS cadastro_pendente_email_idx ON cadastro_pendente (email, criado_em DESC)");
  await db.query("CREATE INDEX IF NOT EXISTS cadastro_pendente_tel_idx ON cadastro_pendente (telefone, criado_em DESC)");
  await db.query(`CREATE TABLE IF NOT EXISTS cliente_cadastro_origem (
    client_id INTEGER PRIMARY KEY, origem TEXT NOT NULL, canais_entregues TEXT NOT NULL DEFAULT '',
    contato_confirmado_em TIMESTAMPTZ NOT NULL, identidade_conferida_em TIMESTAMPTZ, ip TEXT, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}

/** Pede o código. Resposta para quem chama é sempre igual; devolve só o que aconteceu, para log e testes. */
export async function solicitarConfirmacao(
  pool: BancoComTransacao, v: ContaNormalizada, hashSenha: (s: string) => string, termoVersao: string,
  ctx: Contexto, entregar: Entrega, clinicaNome: string | null, agora: Date = new Date(),
): Promise<"enviado" | "ignorado_cpf_existente" | "ignorado_limite"> {
  const c = await pool.connect();
  let pendenteId: number; let codigo: string;
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`criar-conta:${v.cpf}`]);
    const existe = await c.query(`SELECT 1 FROM clients WHERE regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g') = $1 LIMIT 1`, [v.cpf]);
    if (existe.rows.length > 0) { await c.query("COMMIT"); return "ignorado_cpf_existente"; }
    const lim = await c.query(
      `SELECT (SELECT COUNT(*) FROM cadastro_pendente WHERE cpf=$1 AND criado_em > $4::timestamptz - INTERVAL '1 hour')::int AS por_cpf,
              (SELECT COUNT(*) FROM cadastro_pendente WHERE email=$2 AND criado_em > $4::timestamptz - INTERVAL '1 hour')::int AS por_email,
              (SELECT COUNT(*) FROM cadastro_pendente WHERE telefone=$3 AND criado_em > $4::timestamptz - INTERVAL '1 hour')::int AS por_tel`,
      [v.cpf, v.email, v.telefone, agora.toISOString()]);
    const l = lim.rows[0];
    if (l.por_cpf >= MAX_PEDIDOS_POR_HORA || l.por_email >= MAX_PEDIDOS_POR_HORA || l.por_tel >= MAX_PEDIDOS_POR_HORA) { await c.query("COMMIT"); return "ignorado_limite"; }
    // Só o último pedido vale; os anteriores perdem código e senha guardada.
    await c.query(`UPDATE cadastro_pendente SET usado_em = $2::timestamptz, senha_hash = '' WHERE cpf = $1 AND usado_em IS NULL`, [v.cpf, agora.toISOString()]);
    codigo = novoCodigo();
    const ins = await c.query(
      `INSERT INTO cadastro_pendente (cpf, nome, nascimento, email, telefone, senha_hash, termo_versao, codigo_hash, expira_em, ip, dispositivo, criado_em)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8, $9::timestamptz + ($10 || ' minutes')::interval, $11, $12, $9::timestamptz) RETURNING id`,
      [v.cpf, v.nome, v.nascimentoIso, v.email, v.telefone, hashSenha(v.senha), termoVersao, assinarCodigo(v.cpf, codigo), agora.toISOString(), String(CODIGO_VALIDADE_MIN), ctx.ip, ctx.dispositivo]);
    pendenteId = ins.rows[0].id as number;
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally { c.release(); }
  // Envio fora da transação: provedor lento não segura trava do banco.
  const r = await entregar({ email: v.email, telefone: v.telefone, clinicaNome }, mensagemDoCodigo(clinicaNome, codigo), codigo)
    .catch(() => ({ geral: { ok: false, motivo: "erro" } } as Record<string, ResultadoCanal>));
  const resumo = Object.entries(r).map(([k, x]) => `${k}:${x.ok ? "enviado" : `falhou(${(x.motivo ?? "erro").slice(0, 30)})`}`).join(",");
  await pool.query("UPDATE cadastro_pendente SET entrega = $2 WHERE id = $1", [pendenteId, resumo.slice(0, 300) || "nenhum"]);
  return "enviado";
}

export type ResultadoConfirmacao = { ok: true; clientId: number } | { ok: false };

export async function confirmarCriacao(
  pool: BancoComTransacao, cpfBruto: string, codigoBruto: string, ctx: Contexto, termoVersaoAtual: string,
  criarCliente: CriarClienteFn, registrarAceite: RegistrarAceiteFn, agora: Date = new Date(),
): Promise<ResultadoConfirmacao> {
  const cpf = so(cpfBruto), cod = so(codigoBruto);
  if (cpf.length !== 11 || cod.length !== CODIGO_DIGITOS) return { ok: false };
  // Conta a tentativa ANTES de comparar e só no pedido vigente: impede adivinhar em paralelo.
  const t = await pool.query(
    `UPDATE cadastro_pendente SET tentativas = tentativas + 1
      WHERE id = (SELECT id FROM cadastro_pendente WHERE cpf = $1 AND usado_em IS NULL AND expira_em > $3::timestamptz AND tentativas < $2
                  ORDER BY criado_em DESC, id DESC LIMIT 1)
      RETURNING id, codigo_hash, termo_versao`, [cpf, CODIGO_MAX_TENTATIVAS, agora.toISOString()]);
  if (t.rows.length === 0) return { ok: false };
  const ped = t.rows[0] as { id: number; codigo_hash: string; termo_versao: string };
  if (!iguais(ped.codigo_hash, assinarCodigo(cpf, cod))) return { ok: false };
  if (ped.termo_versao !== termoVersaoAtual) return { ok: false }; // termo mudou durante a espera: aceite antigo não vale
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`criar-conta:${cpf}`]);
    const existe = await c.query(`SELECT 1 FROM clients WHERE regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g') = $1 LIMIT 1`, [cpf]);
    if (existe.rows.length > 0) { await c.query("ROLLBACK"); return { ok: false }; }
    const uso = await c.query(
      `SELECT nome, nascimento, email, telefone, entrega, senha_hash, ip, dispositivo FROM cadastro_pendente
        WHERE id = $1 AND usado_em IS NULL FOR UPDATE`, [ped.id]);
    if (uso.rows.length === 0 || !uso.rows[0].senha_hash) { await c.query("ROLLBACK"); return { ok: false }; }
    await c.query(`UPDATE cadastro_pendente SET usado_em = $2::timestamptz, senha_hash = '' WHERE id = $1`, [ped.id, agora.toISOString()]);
    const p = uso.rows[0] as { nome: string; nascimento: string; email: string; telefone: string; entrega: string; senha_hash: string; ip: string | null; dispositivo: string | null };
    const cli = await criarCliente(c, { nome: p.nome, cpf, nascimentoIso: p.nascimento, email: p.email, telefone: p.telefone, senha: "", senhaHash: p.senha_hash });
    await registrarAceite(c, { clientId: cli.id, ip: p.ip ?? ctx.ip, dispositivo: p.dispositivo ?? ctx.dispositivo });
    const canais = p.entrega.split(",").filter((x) => x.includes(":enviado")).map((x) => x.split(":")[0]).join(",");
    await c.query(
      `INSERT INTO cliente_cadastro_origem (client_id, origem, canais_entregues, contato_confirmado_em, ip) VALUES ($1,'app_criar_conta',$2,$3::timestamptz,$4)`,
      [cli.id, canais, agora.toISOString(), ctx.ip]);
    await c.query("COMMIT");
    return { ok: true, clientId: cli.id };
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally { c.release(); }
}
