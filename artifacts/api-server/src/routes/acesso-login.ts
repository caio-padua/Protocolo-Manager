import { Router, type IRouter, type Request, type Response } from "express";
import { eq, sql } from "drizzle-orm";
import { db, pool, professionalsTable, clientsTable, collaboratorAuditTable } from "@workspace/db";
import { isAppPasswordValid, PASSWORD_POLICY_MESSAGE } from "@workspace/password-policy";
import { requireCollaborator, normalizeCpf } from "./collaborator.js";
import { requirePlatformOwner } from "../middleware/tenantContext.js";
import { hashPassword as hashPasswordColaborador } from "../lib/collaborator-auth.js";
import { hashPassword as hashPasswordCliente } from "../lib/patient-auth.js";
import { revogarSessoesDoCliente } from "../lib/area-paciente-sessao.js";

/**
 * Acesso de colaboradores e clientes: quais identificadores (CPF e/ou e-mail) valem para entrar
 * e definição de senha pelo CEO. Nunca devolve senha, hash, CPF ou e-mail completos.
 */
const router: IRouter = Router();

type Alvo = "professionals" | "clients";

function lerId(req: Request): number | null {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

async function carregar(alvo: Alvo, id: number) {
  if (alvo === "professionals") {
    const [p] = await db.select().from(professionalsTable).where(eq(professionalsTable.id, id)).limit(1);
    return p ? { nome: p.name, email: p.email, cpf: p.cpf, hash: p.passwordHash, porCpf: p.loginPorCpf, porEmail: p.loginPorEmail } : null;
  }
  const [c] = await db.select().from(clientsTable).where(eq(clientsTable.id, id)).limit(1);
  return c ? { nome: c.name, email: c.email, cpf: c.cpf, hash: c.passwordHash, porCpf: c.loginPorCpf, porEmail: c.loginPorEmail } : null;
}

const mascararEmail = (e: string | null) => {
  const v = (e ?? "").trim();
  if (!v.includes("@")) return null;
  const [u, d] = v.split("@");
  return `${u.slice(0, 2)}***@${d}`;
};
const mascararCpf = (c: string | null) => {
  const d = normalizeCpf(c ?? "");
  return d.length === 11 ? `***.${d.slice(3, 6)}.***-${d.slice(9)}` : null;
};

function resposta(r: NonNullable<Awaited<ReturnType<typeof carregar>>>) {
  return {
    nome: r.nome,
    loginPorCpf: r.porCpf,
    loginPorEmail: r.porEmail,
    temCpf: normalizeCpf(r.cpf ?? "").length === 11,
    temEmail: Boolean((r.email ?? "").trim().includes("@")),
    cpfMascarado: mascararCpf(r.cpf),
    emailMascarado: mascararEmail(r.email),
    temSenha: Boolean(r.hash),
  };
}

function rotas(alvo: Alvo) {
  const base = `/${alvo}/:id/acesso-login`;
  router.get(base, requireCollaborator, requirePlatformOwner, async (req: Request, res: Response): Promise<void> => {
    const id = lerId(req);
    if (!id) { res.status(400).json({ error: "Identificador inválido" }); return; }
    const r = await carregar(alvo, id);
    if (!r) { res.status(404).json({ error: "Cadastro não encontrado" }); return; }
    res.json(resposta(r));
  });

  router.put(base, requireCollaborator, requirePlatformOwner, async (req: Request, res: Response): Promise<void> => {
    const id = lerId(req);
    if (!id) { res.status(400).json({ error: "Identificador inválido" }); return; }
    const atual = await carregar(alvo, id);
    if (!atual) { res.status(404).json({ error: "Cadastro não encontrado" }); return; }
    const corpo = (req.body ?? {}) as Record<string, unknown>;
    const porCpf = typeof corpo.loginPorCpf === "boolean" ? corpo.loginPorCpf : atual.porCpf;
    const porEmail = typeof corpo.loginPorEmail === "boolean" ? corpo.loginPorEmail : atual.porEmail;
    const novaSenha = typeof corpo.novaSenha === "string" && corpo.novaSenha !== "" ? corpo.novaSenha : null;
    const trocaObrigatoria = corpo.trocaObrigatoria === true;

    const r0 = resposta(atual);
    if (!porCpf && !porEmail) { res.status(400).json({ error: "Deixe pelo menos CPF ou e-mail ativo para entrar." }); return; }
    if (porCpf && !r0.temCpf) { res.status(400).json({ error: "Este cadastro não tem CPF válido; cadastre o CPF antes de ativá-lo para entrar." }); return; }
    if (porEmail && !r0.temEmail) { res.status(400).json({ error: "Este cadastro não tem e-mail; cadastre o e-mail antes de ativá-lo para entrar." }); return; }
    if (novaSenha !== null && !isAppPasswordValid(novaSenha)) { res.status(400).json({ error: PASSWORD_POLICY_MESSAGE }); return; }

    const mudouSenha = novaSenha !== null;
    if (alvo === "professionals") {
      await db.update(professionalsTable).set({
        loginPorCpf: porCpf, loginPorEmail: porEmail,
        ...(mudouSenha ? {
          passwordHash: hashPasswordColaborador(novaSenha), mustChangePassword: trocaObrigatoria,
          failedLoginAttempts: 0, lockedUntil: null,
        } : {}),
        // Mudança de credencial encerra as sessões anteriores da pessoa.
        credentialVersion: sql`${professionalsTable.credentialVersion} + 1`,
      }).where(eq(professionalsTable.id, id));
    } else {
      await db.update(clientsTable).set({
        loginPorCpf: porCpf, loginPorEmail: porEmail,
        ...(mudouSenha ? {
          passwordHash: hashPasswordCliente(novaSenha), mustChangePassword: trocaObrigatoria,
          failedLoginAttempts: 0, lockedUntil: null,
        } : {}),
      }).where(eq(clientsTable.id, id));
      await revogarSessoesDoCliente(pool, id).catch(() => {});
    }

    try {
      await db.insert(collaboratorAuditTable).values({
        professionalId: req.collaborator?.professionalId ?? null,
        professionalName: null,
        action: "acesso_login_alterado",
        method: req.method,
        path: req.path,
        // Sem identificador, senha ou hash: apenas o tipo da mudança.
        detail: { alvo, alvoId: id, loginPorCpf: porCpf, loginPorEmail: porEmail, senhaRedefinida: mudouSenha },
        ip: req.ip ?? null,
      });
    } catch { /* auditoria nunca derruba a operação */ }

    const novo = await carregar(alvo, id);
    res.json(resposta(novo!));
  });
}

rotas("professionals");
rotas("clients");

export default router;
