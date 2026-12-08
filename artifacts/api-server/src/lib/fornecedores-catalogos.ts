import type { pool } from "@workspace/db";

type Db = Pick<typeof pool, "query">;
const estruturas = new WeakMap<object, Promise<void>>();

/** Expansão aditiva: não altera classificações nem históricos existentes. */
export function garantirClassificacaoFornecedores(db: Db): Promise<void> {
  let p = estruturas.get(db);
  if (!p) {
    p = db.query(`ALTER TABLE fornecedores_cadastrados
      ADD COLUMN IF NOT EXISTS fornece_insumos boolean,
      ADD COLUMN IF NOT EXISTS fornece_substancias boolean`).then(() => undefined).catch((e) => {
      estruturas.delete(db); throw e;
    });
    estruturas.set(db, p);
  }
  return p;
}

/** Vínculo explícito prevalece; legado só é reconhecido por oferta da mesma clínica. */
export async function classificarFornecedores<T extends {
  id: number; fonte?: string | null; forneceInsumos?: boolean | null; forneceSubstancias?: boolean | null;
}>(db: Db, empresaId: number, fornecedores: T[]) {
  const tabelas = (await db.query(`SELECT to_regclass('insumo_ofertas') AS insumos,
    to_regclass('substance_ofertas') AS substancias`)).rows[0];
  const ids = async (tabela: "insumo_ofertas" | "substance_ofertas", existe: unknown) => existe
    ? new Set<number>((await db.query(`SELECT DISTINCT fornecedor_id FROM ${tabela} WHERE empresa_id=$1`, [empresaId])).rows.map(r => r.fornecedor_id))
    : new Set<number>();
  const insumos = await ids("insumo_ofertas", tabelas?.insumos);
  const substancias = await ids("substance_ofertas", tabelas?.substancias);
  return fornecedores.map(f => ({
    ...f,
    forneceInsumos: f.forneceInsumos ?? (insumos.has(f.id) || f.fonte?.startsWith("INSUMOS-CATALOGO") === true || f.fonte?.startsWith("INSUMOS-TESTE") === true ? true : null),
    forneceSubstancias: f.forneceSubstancias ?? (substancias.has(f.id) ? true : null),
  }));
}
