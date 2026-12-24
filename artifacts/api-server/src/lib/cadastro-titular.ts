/**
 * Cadastro único do titular: PAXCARE (B2C), PAX MEMBER e PAXMED leem e gravam a MESMA linha de `clients`.
 * Mudança feita no PAXCARE vale ao mesmo tempo no PAXMED; não se guarda valor antigo (decisão do CEO).
 * CPF e data de nascimento NÃO mudam por aqui (CPF é a chave de identidade; nascimento é prova de identidade).
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirPaxMember } from "./pax-member/schema";

type Linhas<T> = { rows: T[] };
const todas = async <T>(q: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;

export const CAMPOS = ["name", "email", "phone", "address", "complemento", "pais", "instagram"] as const;
export type Campo = (typeof CAMPOS)[number];
export const ROTULOS: Record<Campo, string> = { name: "Nome", email: "E-mail", phone: "Telefone", address: "Endereço", complemento: "Complemento", pais: "País", instagram: "Instagram" };

export class ErroCadastro extends Error { constructor(public http: number, msg: string) { super(msg); } }

type Cli = { id: number; name: string; cpf: string | null; email: string | null; phone: string | null; birth_date: string | null; address: string | null; complemento: string | null; pais: string | null; instagram: string | null };
const mascara = (c: string | null) => { const d = (c ?? "").replace(/\D/g, ""); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : null; };

export async function lerCadastro(clientId: number) {
  const c = (await todas<Cli>(sql`SELECT id,name,cpf,email,phone,birth_date,address,complemento,pais,instagram FROM clients WHERE id=${clientId} AND deleted_at IS NULL`))[0];
  if (!c) throw new ErroCadastro(404, "Cadastro não encontrado.");
  return {
    cpfMascarado: mascara(c.cpf), nascimento: c.birth_date,
    campos: { name: c.name, email: c.email ?? "", phone: c.phone ?? "", address: c.address ?? "", complemento: c.complemento ?? "", pais: c.pais ?? "", instagram: c.instagram ?? "" } as Record<Campo, string>,
    fixos: ["cpf", "nascimento"],
  };
}

const limpa = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : undefined);

/** Titular altera o próprio cadastro (origem PAXCARE). Só os campos enviados; CPF/nascimento ignorados e recusados. */
export async function alterarCadastroTitular(clientId: number, corpo: Record<string, unknown>) {
  await garantirPaxMember();
  if ("cpf" in corpo || "birth_date" in corpo || "nascimento" in corpo) throw new ErroCadastro(422, "CPF e data de nascimento não podem ser alterados aqui.");
  const novo: Partial<Record<Campo, string>> = {};
  for (const k of CAMPOS) { if (k in corpo) { const v = limpa(corpo[k]); if (v === undefined || v.length > 300) throw new ErroCadastro(400, `Valor inválido em ${ROTULOS[k]}.`); novo[k] = v; } }
  if (!Object.keys(novo).length) throw new ErroCadastro(400, "Nada para alterar.");
  if (novo.name !== undefined && novo.name.length < 3) throw new ErroCadastro(400, "Informe o nome completo.");
  if (novo.email !== undefined && novo.email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novo.email)) throw new ErroCadastro(400, "E-mail inválido.");
  if (novo.phone !== undefined && novo.phone !== "") { const n = novo.phone.replace(/\D/g, ""); if (n.length < 10 || n.length > 13) throw new ErroCadastro(400, "Telefone inválido. Use DDD + número."); }
  if (novo.email) {
    const outro = await todas(sql`SELECT 1 FROM clients c, clients me WHERE me.id=${clientId} AND c.id<>me.id AND c.deleted_at IS NULL AND lower(c.email)=lower(${novo.email})
      AND NOT (regexp_replace(COALESCE(c.cpf,''),'\\D','','g') <> '' AND regexp_replace(COALESCE(c.cpf,''),'\\D','','g') = regexp_replace(COALESCE(me.cpf,''),'\\D','','g')) LIMIT 1`);
    // Prova POSITIVA: só abre exceção à duplicidade quando os dois têm o MESMO CPF preenchido. Campo vazio nunca prova identidade comum.
    if (outro.length) throw new ErroCadastro(409, "Não foi possível usar este e-mail. Use outro ou procure o atendimento.");
  }
  await db.transaction(async (tx) => {
    const atual = ((await tx.execute(sql`SELECT * FROM clients WHERE id=${clientId} AND deleted_at IS NULL FOR UPDATE`)) as unknown as Linhas<Record<string, unknown>>).rows[0];
    if (!atual) throw new ErroCadastro(404, "Cadastro não encontrado.");
    const igual = (CAMPOS as readonly string[]).filter((k) => k in novo).every((k) => ((atual[k] as string | null) ?? "") === (novo as Record<string, string>)[k]);
    if (igual) return;
    const v = (k: Campo) => (k in novo ? (novo[k] === "" && k !== "name" ? null : novo[k]!) : (atual[k] as string | null));
    await tx.execute(sql`UPDATE clients SET name=${v("name")}, email=${v("email")}, phone=${v("phone")}, address=${v("address")}, complemento=${v("complemento")}, pais=${v("pais")}, instagram=${v("instagram")}, updated_at=NOW() WHERE id=${clientId}`);
    if (novo.name !== undefined) {
      await tx.execute(sql`UPDATE pax_member_identidades SET nome=${novo.name} WHERE cpf_hash IN (SELECT cpf_hash FROM pax_member_candidatos WHERE client_id=${clientId} AND cpf_hash IS NOT NULL)`)
    }
  });
  return lerCadastro(clientId);
}
