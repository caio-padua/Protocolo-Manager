/**
 * Cadastro único do titular: PAXCARE (B2C) e PAXMED leem e gravam a MESMA linha de `clients`.
 * Toda mudança de campo cadastral é registrada por gatilho de banco em `cliente_cadastro_historico`
 * (somente acréscimo: UPDATE/DELETE são barrados), qualquer que seja a porta de entrada.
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

let pronto: Promise<void> | null = null;
export function garantirHistoricoCadastro(): Promise<void> {
  pronto ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS cliente_cadastro_historico (
      id BIGSERIAL PRIMARY KEY, client_id INTEGER NOT NULL, campo TEXT NOT NULL, valor_anterior TEXT, valor_novo TEXT,
      origem TEXT NOT NULL, alterado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS cch_client ON cliente_cadastro_historico (client_id, id DESC)`);
    await db.execute(sql`CREATE OR REPLACE FUNCTION cch_somente_acrescimo() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'cliente_cadastro_historico é somente acréscimo'; END $$ LANGUAGE plpgsql`);
    await db.execute(sql`DROP TRIGGER IF EXISTS cch_imutavel ON cliente_cadastro_historico`);
    await db.execute(sql`CREATE TRIGGER cch_imutavel BEFORE UPDATE OR DELETE ON cliente_cadastro_historico FOR EACH ROW EXECUTE FUNCTION cch_somente_acrescimo()`);
    await db.execute(sql`CREATE OR REPLACE FUNCTION cch_registrar() RETURNS trigger AS $$
      DECLARE o TEXT := COALESCE(NULLIF(current_setting('paxter.origem', true), ''), 'PAXMED');
      BEGIN
        IF NEW.name IS DISTINCT FROM OLD.name THEN INSERT INTO cliente_cadastro_historico (client_id,campo,valor_anterior,valor_novo,origem) VALUES (NEW.id,'name',OLD.name,NEW.name,o); END IF;
        IF NEW.email IS DISTINCT FROM OLD.email THEN INSERT INTO cliente_cadastro_historico (client_id,campo,valor_anterior,valor_novo,origem) VALUES (NEW.id,'email',OLD.email,NEW.email,o); END IF;
        IF NEW.phone IS DISTINCT FROM OLD.phone THEN INSERT INTO cliente_cadastro_historico (client_id,campo,valor_anterior,valor_novo,origem) VALUES (NEW.id,'phone',OLD.phone,NEW.phone,o); END IF;
        IF NEW.address IS DISTINCT FROM OLD.address THEN INSERT INTO cliente_cadastro_historico (client_id,campo,valor_anterior,valor_novo,origem) VALUES (NEW.id,'address',OLD.address,NEW.address,o); END IF;
        IF NEW.complemento IS DISTINCT FROM OLD.complemento THEN INSERT INTO cliente_cadastro_historico (client_id,campo,valor_anterior,valor_novo,origem) VALUES (NEW.id,'complemento',OLD.complemento,NEW.complemento,o); END IF;
        IF NEW.pais IS DISTINCT FROM OLD.pais THEN INSERT INTO cliente_cadastro_historico (client_id,campo,valor_anterior,valor_novo,origem) VALUES (NEW.id,'pais',OLD.pais,NEW.pais,o); END IF;
        IF NEW.instagram IS DISTINCT FROM OLD.instagram THEN INSERT INTO cliente_cadastro_historico (client_id,campo,valor_anterior,valor_novo,origem) VALUES (NEW.id,'instagram',OLD.instagram,NEW.instagram,o); END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await db.execute(sql`DROP TRIGGER IF EXISTS cch_clients ON clients`);
    await db.execute(sql`CREATE TRIGGER cch_clients AFTER UPDATE OF name,email,phone,address,complemento,pais,instagram ON clients FOR EACH ROW EXECUTE FUNCTION cch_registrar()`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

type Cli = { id: number; name: string; cpf: string | null; email: string | null; phone: string | null; birth_date: string | null; address: string | null; complemento: string | null; pais: string | null; instagram: string | null };
const mascara = (c: string | null) => { const d = (c ?? "").replace(/\D/g, ""); return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : null; };

export async function lerCadastro(clientId: number) {
  await garantirHistoricoCadastro();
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
  await garantirHistoricoCadastro();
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
      AND regexp_replace(COALESCE(c.cpf,''),'\\D','','g') <> regexp_replace(COALESCE(me.cpf,''),'\\D','','g') LIMIT 1`);
    if (outro.length) throw new ErroCadastro(409, "Este e-mail já pertence a outro cadastro.");
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('paxter.origem', 'PAXCARE', true)`);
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

export async function historicoCadastro(clientId: number) {
  await garantirHistoricoCadastro();
  const r = await todas<{ id: string; campo: Campo; valor_anterior: string | null; valor_novo: string | null; origem: string; alterado_em: string }>(
    sql`SELECT id, campo, valor_anterior, valor_novo, origem, alterado_em FROM cliente_cadastro_historico WHERE client_id=${clientId} ORDER BY id DESC LIMIT 200`);
  return r.map((x) => ({ id: Number(x.id), campo: x.campo, rotulo: ROTULOS[x.campo] ?? x.campo, anterior: x.valor_anterior, novo: x.valor_novo, origem: x.origem, em: x.alterado_em }));
}
