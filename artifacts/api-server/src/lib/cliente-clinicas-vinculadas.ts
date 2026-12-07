/**
 * Clínicas adicionais atendidas por um cliente (ex.: Instituto Pádua + Instituto Padumann).
 * A empresa protetora do prontuário (clients.empresa_id) NUNCA muda aqui. O vínculo só permite que a
 * clínica vinculada RECONHEÇA o cliente nos próprios canais; cada clínica entrega somente o que ela emitiu.
 * Histórico aditivo: revogar marca revogado_em, nunca apaga a linha.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

let pronto: Promise<void> | null = null;
export function garantirVinculosClinicas(): Promise<void> {
  pronto ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS cliente_clinicas_vinculadas (
      id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL, empresa_id INTEGER NOT NULL,
      criado_por INTEGER, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revogado_em TIMESTAMPTZ, revogado_por INTEGER)`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS cliente_clinicas_vinculadas_ativo
      ON cliente_clinicas_vinculadas (client_id, empresa_id) WHERE revogado_em IS NULL`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS cliente_clinicas_vinculadas_empresa ON cliente_clinicas_vinculadas (empresa_id) WHERE revogado_em IS NULL`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

export class ErroVinculoClinica extends Error {
  constructor(public readonly codigo: "cliente_nao_encontrado" | "clinica_invalida" | "clinica_e_a_principal" | "vinculo_inexistente", mensagem: string) { super(mensagem); }
}

export interface VinculoClinica { id: number; empresaId: number; nome: string; criadoEm: string; criadoPor: number | null; ativo: boolean; revogadoEm: string | null }

async function clienteDaEmpresa(clienteId: number, empresaDona: number): Promise<void> {
  const r = await db.execute(sql`SELECT 1 FROM clients WHERE id=${clienteId} AND empresa_id=${empresaDona} AND deleted_at IS NULL`);
  if (!r.rows.length) throw new ErroVinculoClinica("cliente_nao_encontrado", "Cliente não encontrado.");
}

export async function listarVinculos(clienteId: number, empresaDona: number): Promise<VinculoClinica[]> {
  await garantirVinculosClinicas();
  await clienteDaEmpresa(clienteId, empresaDona);
  const r = await db.execute(sql`SELECT v.id,v.empresa_id,e.nome,v.criado_em,v.criado_por,v.revogado_em FROM cliente_clinicas_vinculadas v
    JOIN empresas e ON e.id=v.empresa_id WHERE v.client_id=${clienteId} ORDER BY v.id`);
  return (r.rows as Array<{ id: number; empresa_id: number; nome: string; criado_em: string; criado_por: number | null; revogado_em: string | null }>)
    .map((x) => ({ id: x.id, empresaId: x.empresa_id, nome: x.nome, criadoEm: new Date(x.criado_em).toISOString(), criadoPor: x.criado_por, ativo: x.revogado_em == null,
      revogadoEm: x.revogado_em ? new Date(x.revogado_em).toISOString() : null }));
}

export async function acrescentarVinculo(p: { clienteId: number; empresaDona: number; empresaVinculada: number; por: number | null }): Promise<void> {
  await garantirVinculosClinicas();
  await clienteDaEmpresa(p.clienteId, p.empresaDona);
  if (p.empresaVinculada === p.empresaDona) throw new ErroVinculoClinica("clinica_e_a_principal", "Esta já é a clínica principal do cliente.");
  const c = await db.execute(sql`SELECT 1 FROM empresas WHERE id=${p.empresaVinculada} AND tipo='clinic' AND ativa=true AND status='ATIVO'`);
  if (!c.rows.length) throw new ErroVinculoClinica("clinica_invalida", "A clínica não existe, está inativa ou não é do tipo clínica.");
  await db.execute(sql`INSERT INTO cliente_clinicas_vinculadas (client_id,empresa_id,criado_por) VALUES (${p.clienteId},${p.empresaVinculada},${p.por})
    ON CONFLICT (client_id, empresa_id) WHERE revogado_em IS NULL DO NOTHING`);
}

export async function revogarVinculo(p: { clienteId: number; empresaDona: number; empresaVinculada: number; por: number | null }): Promise<void> {
  await garantirVinculosClinicas();
  await clienteDaEmpresa(p.clienteId, p.empresaDona);
  const r = await db.execute(sql`UPDATE cliente_clinicas_vinculadas SET revogado_em=NOW(),revogado_por=${p.por}
    WHERE client_id=${p.clienteId} AND empresa_id=${p.empresaVinculada} AND revogado_em IS NULL RETURNING id`);
  if (!r.rows.length) throw new ErroVinculoClinica("vinculo_inexistente", "Vínculo não encontrado.");
}
