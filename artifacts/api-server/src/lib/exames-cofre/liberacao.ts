// Liberação por clínica E por área/natureza. Decidida pelo cliente; checada a CADA leitura (sem cache).
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import { NATUREZAS, areaDe, type Natureza } from "./catalogo";

type Linhas<T> = { rows: T[] };
const rows = async <T>(q: SQL): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;

/** Clínicas que o cliente pode liberar: a de origem do cadastro e os vínculos PaxCare ativos. */
export async function clinicasDoCliente(clientId: number): Promise<Array<{ empresaId: number; nome: string; origem: boolean }>> {
  return (await rows<{ id: number; nome: string; origem: boolean }>(sql`
    SELECT e.id, e.nome, (e.id = c.empresa_id) AS origem FROM clients c
    JOIN empresas e ON e.id = c.empresa_id OR e.id IN (SELECT empresa_id FROM paxcare_vinculos WHERE client_id = c.id AND status = 'ativo')
    WHERE c.id = ${clientId} ORDER BY origem DESC, e.nome`)).map((r) => ({ empresaId: r.id, nome: r.nome, origem: r.origem }));
}

export async function matrizDoCliente(clientId: number): Promise<Array<{ empresaId: number; area: string; natureza: string }>> {
  return (await rows<{ empresa_id: number; area: string; natureza: string }>(sql`SELECT empresa_id, area, natureza FROM cofre_liberacao WHERE client_id = ${clientId} AND liberado ORDER BY empresa_id, area, natureza`))
    .map((r) => ({ empresaId: r.empresa_id, area: r.area, natureza: r.natureza }));
}

export class ErroLiberacao extends Error {}
export async function definirLiberacao(o: { clientId: number; empresaId: number; area: string; natureza: Natureza; liberado: boolean; por: string }): Promise<void> {
  // PM-MED-01: liberar é serializado com a revogação do vínculo (mesma linha travada FOR UPDATE). Sem vínculo ativo, liberar fora da clínica de origem é recusado.
  await db.transaction(async (tx) => {
    if (o.liberado) {
      const origem = ((await tx.execute(sql`SELECT 1 FROM clients WHERE id = ${o.clientId} AND empresa_id = ${o.empresaId}`)) as unknown as Linhas<unknown>).rows.length > 0;
      if (!origem) {
        const v = ((await tx.execute(sql`SELECT 1 FROM paxcare_vinculos WHERE client_id = ${o.clientId} AND empresa_id = ${o.empresaId} AND status = 'ativo' FOR UPDATE`)) as unknown as Linhas<unknown>).rows;
        if (v.length === 0) throw new ErroLiberacao("O cliente não tem vínculo ativo com esta clínica.");
      }
    }
    await tx.execute(sql`INSERT INTO cofre_liberacao (client_id, empresa_id, area, natureza, liberado) VALUES (${o.clientId}, ${o.empresaId}, ${o.area}, ${o.natureza}, ${o.liberado})
      ON CONFLICT (client_id, empresa_id, area, natureza) DO UPDATE SET liberado = EXCLUDED.liberado, updated_at = now()`);
    await tx.execute(sql`INSERT INTO cofre_liberacao_historico (client_id, empresa_id, area, natureza, liberado, por) VALUES (${o.clientId}, ${o.empresaId}, ${o.area}, ${o.natureza}, ${o.liberado}, ${o.por})`);
  });
}

export function validarPedido(areaId: unknown, natureza: unknown): { area: string; natureza: Natureza } | null {
  const a = areaDe(areaId);
  if (!a || !NATUREZAS.includes(natureza as Natureza)) return null;
  return { area: a.id, natureza: natureza as Natureza };
}

/** Liga a liberação no envio: só clínicas que o cliente realmente pode liberar (origem ou vínculo ativo). Devolve as aplicadas. */
export async function liberarNoEnvio(clientId: number, area: string, natureza: Natureza, pedidas: number[] | null): Promise<number[]> {
  const permitidas = await clinicasDoCliente(clientId);
  const alvo = pedidas === null ? permitidas.filter((c) => c.origem).map((c) => c.empresaId) : pedidas.filter((id) => permitidas.some((c) => c.empresaId === id));
  const aplicadas: number[] = [];
  for (const empresaId of alvo) {
    try { await definirLiberacao({ clientId, empresaId, area, natureza, liberado: true, por: "cliente" }); aplicadas.push(empresaId); }
    catch (e) { if (!(e instanceof ErroLiberacao)) throw e; } // vínculo revogado no meio do caminho: não libera
  }
  return aplicadas;
}

export { visivelParaEmpresa } from "./visibilidade";

/** "libera=1,2" -> [1,2]; ausente -> null (padrão: só a clínica de origem). */
export const pedidasDe = (v: unknown): number[] | null => {
  if (typeof v !== "string") return null;
  return v.split(",").map((x) => Number(x)).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 50);
};
