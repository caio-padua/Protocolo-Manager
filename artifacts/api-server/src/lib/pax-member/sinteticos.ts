/**
 * PAX MEMBER — exemplos SINTÉTICOS (somente DEV). Passam pelos mesmos caminhos reais de pedido/decisão,
 * porém com pessoas fictícias, CPFs fictícios e marca sintetico=TRUE (fora das contagens reais).
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirPaxMember } from "./schema";
import { criarPedido, decidir, registrarEventoProvedor, cpfValido } from "./servico";

function cpfSintetico(base9: string): string {
  const dv = (s: string) => { let t = 0; for (let i = 0; i < s.length; i++) t += Number(s[i]) * (s.length + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(base9); const d2 = dv(base9 + d1); return base9 + d1 + d2;
}
const CASOS = [
  { chave: "A", nome: "TESTE SINTETICO PAXMEMBER A ATIVO DUAS CLINICAS", base: "900100201", nasc: "01/01/1980", fim: "ativo_pendente" },
  { chave: "B", nome: "TESTE SINTETICO PAXMEMBER B ASSINADO PROVA DE TESTE", base: "900100202", nasc: "02/02/1981", fim: "assinado" },
  { chave: "C", nome: "TESTE SINTETICO PAXMEMBER C CONVITE PENDENTE", base: "900100203", nasc: "03/03/1982", fim: "convite" },
  { chave: "D", nome: "TESTE SINTETICO PAXMEMBER D RECUSOU", base: "900100204", nasc: "04/04/1983", fim: "recusa" },
  { chave: "E", nome: "TESTE SINTETICO PAXMEMBER E ORIGEM PADUA RECONHECIDO REDE", base: "900100205", nasc: "05/05/1984", fim: "rede" },
] as const;

export async function semearSinteticos() {
  if (process.env["NODE_ENV"] === "production") throw new Error("Exemplos sintéticos só em desenvolvimento.");
  await garantirPaxMember();
  const out: Array<{ chave: string; clientId: number; cpf: string; resultado: string }> = [];
  for (const k of CASOS) {
    const cpf = cpfSintetico(k.base); if (!cpfValido(cpf)) throw new Error("cpf sintético inválido");
    const existe = (await db.execute(sql`SELECT id FROM clients WHERE name=${k.nome} AND deleted_at IS NULL`)) as unknown as { rows: Array<{ id: number }> };
    let id = existe.rows[0]?.id;
    const novo = !id;
    if (!id) {
      const iso = k.nasc.split("/").reverse().join("-");
      const r = (await db.execute(sql`INSERT INTO clients (name, cpf, birth_date, phone, email, empresa_id, location_id, status)
        VALUES (${k.nome}, ${cpf}, ${iso}, '11900000000', ${`sintetico.${k.chave.toLowerCase()}@exemplo.invalid`}, 5, 8, 'active') RETURNING id`)) as unknown as { rows: Array<{ id: number }> };
      id = r.rows[0]!.id;
    }
    if (!novo) { out.push({ chave: k.chave, clientId: id, cpf, resultado: "já existia (idempotente)" }); continue; }
    const ped = await criarPedido({ clientId: id, empresaId: 5, empresasSolicitadas: k.fim === "rede" ? [5] : [5, 14], canal: "email", por: "sintetico", permitidas: () => true, sintetico: true });
    if (k.fim === "convite") { out.push({ chave: k.chave, clientId: id, cpf, resultado: "convite pendente" }); continue; }
    const esc = k.fim === "recusa" ? { adesao: "NAO" as const } : { adesao: "SIM" as const, vinculos: (k.fim === "rede" ? { "5": "SIM" } : { "5": "SIM", "14": "SIM" }) as Record<string, "SIM" | "NAO">, reconhecimento: k.fim === "rede" ? ("SIM" as const) : ("NAO" as const), ofertas: "NAO" as const };
    await decidir({ token: ped.token, prova: { metodo: "link", cpf, nascimento: k.nasc }, leuTermo: true, escolhas: esc, ip: null, dispositivo: "sintetico", sintetico: true });
    if (k.fim === "assinado") {
      const f = (await db.execute(sql`SELECT f.id FROM pax_member_formalizacoes f JOIN pax_member_identidades i ON i.id=f.identidade_id WHERE i.sintetico ORDER BY f.id DESC LIMIT 1`)) as unknown as { rows: Array<{ id: number }> };
      await registrarEventoProvedor({ formalizacaoId: f.rows[0]!.id, evento: "documento_assinado", estadoFinalDocumento: "signed", teste: true, ator: "sintetico" });
    }
    out.push({ chave: k.chave, clientId: id, cpf, resultado: k.fim });
  }
  return out;
}
