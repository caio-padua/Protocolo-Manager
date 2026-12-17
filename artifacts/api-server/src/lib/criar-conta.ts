/**
 * "Criar conta" na tela de entrada do App do Cliente (/area).
 * Regras: dado novo só nasce com termo aceito; CPF existente NUNCA é alterado nem revelado;
 * a senha é escolhida pela própria pessoa (data de nascimento sozinha não prova identidade).
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE } from "@workspace/password-policy";
import { isValidCpf } from "./odonto/cpf.js";
import { hashPassword } from "./patient-auth.js";
import { createClientSafe } from "./create-client-safe.js";
import { registrarAceiteCadastro } from "./pax-member/servico.js";
import { garantirPaxMember } from "./pax-member/schema.js";

export const MENSAGEM_CONTA_RECEBIDA =
  "Cadastro recebido. Agora entre com o seu CPF e a senha que você escolheu. Se você já tinha cadastro, use a opção Esqueci minha senha.";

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

/** Cria o cliente + registra o aceite na MESMA transação. CPF já existente (inclusive removido) não cria nada. */
export async function criarContaPublica(v: ContaNormalizada, ctx: { ip: string | null; dispositivo: string | null }): Promise<{ criada: boolean; clientId?: number }> {
  await garantirPaxMember();
  return db.transaction(async (tx) => {
    // Serializa duas criações simultâneas do mesmo CPF (duplicata travaria o login dos dois).
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`criar-conta:${v.cpf}`}, 0))`);
    const existe = await tx.execute(sql`SELECT 1 FROM clients WHERE regexp_replace(coalesce(cpf, ''), '[^0-9]', '', 'g') = ${v.cpf} LIMIT 1`);
    if (existe.rows.length > 0) return { criada: false };
    const c = await createClientSafe({
      name: v.nome, cpf: v.cpf, email: v.email, phone: v.telefone, birthDate: v.nascimentoIso,
      passwordHash: hashPassword(v.senha), mustChangePassword: false,
    }, tx);
    await registrarAceiteCadastro({ clientId: c.id, ip: ctx.ip, dispositivo: ctx.dispositivo, canal: "app_criar_conta", exec: tx });
    return { criada: true, clientId: c.id };
  });
}
