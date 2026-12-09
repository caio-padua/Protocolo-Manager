import type { Pool, PoolClient } from "pg";

export class ErroPrecoPadrao extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export type ItemPadrao = {
  nome: string;                 // nome da substância (comparado sem acento e sem diferença de caixa)
  doseTotal: string;            // dose da apresentação, exatamente como será comparada ("10 UI", "250 mg")
  forma: "ampola" | "frasco";
  precoCentavos: number;        // VENDA por aplicação, nunca custo de aquisição
  mistura?: { componentes: { nome: string; dose: number; unidade: string; substanciaId?: number }[] };
  categoria: string; tipoCategoria: string;
};

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
const fmt = (n: number) => String(n).replace(".", ",");

export function validarPreco(v: unknown): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1 || v > 100_000_000) {
    throw new ErroPrecoPadrao(400, "Preço por aplicação: informe centavos inteiros entre 1 e 100.000.000.");
  }
  return v;
}

/** Prova de identidade da clínica: precisa existir, estar ativa e ter exatamente o nome esperado. */
export async function confirmarClinica(db: Pick<Pool, "query">, empresaId: number, nomeEsperado: string): Promise<void> {
  const r = await db.query(`SELECT nome, ativa FROM empresas WHERE id=$1`, [empresaId]);
  const e = r.rows[0];
  if (!e) throw new ErroPrecoPadrao(404, "Clínica não encontrada.");
  if (semAcento(e.nome) !== semAcento(nomeEsperado) || e.ativa !== true) throw new ErroPrecoPadrao(409, "A clínica informada não confere com o nome esperado ou não está ativa.");
}

type Cli = Pick<PoolClient, "query">;

/** Grava o preço fixo de uma apresentação JÁ existente da clínica. Só toca preco_publicado e o histórico. */
export async function gravarPrecoFixo(cli: Cli, empresaId: number, varianteId: number, precoCentavos: number, ator: number | null): Promise<{ antes: number | null; depois: number; alterado: boolean }> {
  validarPreco(precoCentavos);
  const v = await cli.query(`SELECT id FROM substance_variantes WHERE id=$1 AND empresa_id=$2`, [varianteId, empresaId]);
  if (!v.rowCount) throw new ErroPrecoPadrao(404, "Apresentação não encontrada nesta clínica.");
  const atual = await cli.query(`SELECT preco_centavos, origem FROM preco_publicado WHERE empresa_id=$1 AND variante_id=$2 FOR UPDATE`, [empresaId, varianteId]);
  const antes: number | null = atual.rows[0]?.preco_centavos ?? null;
  if (antes === precoCentavos && atual.rows[0]?.origem === "padrao_comercial") return { antes, depois: precoCentavos, alterado: false };
  await cli.query(
    `INSERT INTO preco_publicado (empresa_id, variante_id, preco_centavos, custo_referencia_centavos, margem_pct, origem, publicado_em, publicado_por)
     VALUES ($1,$2,$3,NULL,NULL,'padrao_comercial',now(),$4)
     ON CONFLICT (empresa_id, variante_id) DO UPDATE SET preco_centavos=EXCLUDED.preco_centavos, custo_referencia_centavos=NULL,
       margem_pct=NULL, origem='padrao_comercial', publicado_em=now(), publicado_por=EXCLUDED.publicado_por`,
    [empresaId, varianteId, precoCentavos, ator]);
  await cli.query(
    `INSERT INTO preco_publicado_historico (empresa_id, variante_id, alvo, alvo_id, antes_centavos, depois_centavos, origem, criado_por)
     VALUES ($1,$2,'matriz',NULL,$3,$4,'padrao_comercial',$5)`, [empresaId, varianteId, antes, precoCentavos, ator]);
  return { antes, depois: precoCentavos, alterado: true };
}

export async function precoFixoNaTransacao(pool: Pool, empresaId: number, varianteId: number, precoCentavos: number, ator: number | null) {
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    const r = await gravarPrecoFixo(cli, empresaId, varianteId, precoCentavos, ator);
    await cli.query("COMMIT");
    return r;
  } catch (e) { await cli.query("ROLLBACK"); throw e; } finally { cli.release(); }
}

/**
 * Cadastro inicial de um item-padrão: reaproveita substância e apresentação se já existirem (nunca duplica),
 * cria o que faltar como INDISPONÍVEL (sem publicar) e grava o preço fixo só na clínica informada.
 * NUNCA escreve em substances.price_per_unit nem em budget_catalog.
 */
export async function cadastrarItemPadrao(pool: Pool, empresaId: number, ator: number | null, item: ItemPadrao) {
  validarPreco(item.precoCentavos);
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    await cli.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`preco-padrao:${empresaId}:${semAcento(item.nome)}:${semAcento(item.doseTotal)}`]);
    const nome = semAcento(item.nome);
    const achadas = (await cli.query(`SELECT id FROM substances WHERE upper(btrim(name))=$1 ORDER BY id`, [nome])).rows;
    // Nome ligeiramente diferente (ex.: acento) também conta como existente.
    const todas = achadas.length ? achadas : (await cli.query(`SELECT id,name FROM substances`)).rows.filter((r: { name: string }) => semAcento(r.name) === nome);
    if (todas.length > 1) throw new ErroPrecoPadrao(409, `Há mais de uma substância chamada ${item.nome}; escolha uma antes de gravar preço.`);
    let substanciaId: number; let substanciaNova = false;
    if (todas.length === 1) substanciaId = todas[0].id;
    else {
      const ins = await cli.query(
        `INSERT INTO substances (name, category, category_type, color, procedure_type, is_blend, disponivel, default_dose, via_uso)
         VALUES ($1,$2,$3,'#3D7A7A','im',$4,false,$5,NULL) RETURNING id`,
        [nome, item.categoria, item.tipoCategoria, !!item.mistura, item.doseTotal]);
      substanciaId = ins.rows[0].id; substanciaNova = true;
      if (item.mistura) {
        let ordem = 0;
        for (const c of item.mistura.componentes) {
          await cli.query(
            `INSERT INTO substance_blend_components (substance_id, component_substance_id, sort_order, component_name, dose_value, dose_unit)
             VALUES ($1,$2,$3,$4,$5,$6)`, [substanciaId, c.substanciaId ?? null, ordem++, c.nome, c.dose, c.unidade]);
        }
        const comp = item.mistura.componentes.map((c) => `${c.nome} ${fmt(c.dose)} ${c.unidade}`).join(" + ");
        await cli.query(`UPDATE substances SET composicao=$2 WHERE id=$1`, [substanciaId, comp]);
      }
    }
    const vs = (await cli.query(`SELECT id, dose_total FROM substance_variantes WHERE empresa_id=$1 AND substance_id=$2`, [empresaId, substanciaId])).rows
      .filter((r: { dose_total: string }) => semAcento(r.dose_total) === semAcento(item.doseTotal));
    if (vs.length > 1) throw new ErroPrecoPadrao(409, "Há mais de uma apresentação igual nesta clínica; resolva antes de gravar preço.");
    let varianteId: number; let varianteNova = false;
    if (vs.length === 1) varianteId = vs[0].id;
    else {
      const comp = item.mistura ? item.mistura.componentes.map((c) => `${c.nome} ${fmt(c.dose)} ${c.unidade}`).join(" + ") : null;
      const ins = await cli.query(
        `INSERT INTO substance_variantes (empresa_id, substance_id, dose_total, forma, composicao, vias_fonte)
         VALUES ($1,$2,$3,$4,$5,'A CONFIRMAR PELO MEDICO') RETURNING id`, [empresaId, substanciaId, item.doseTotal, item.forma, comp]);
      varianteId = ins.rows[0].id; varianteNova = true;
    }
    const preco = await gravarPrecoFixo(cli, empresaId, varianteId, item.precoCentavos, ator);
    await cli.query("COMMIT");
    return { substanciaId, substanciaNova, varianteId, varianteNova, ...preco };
  } catch (e) { await cli.query("ROLLBACK"); throw e; } finally { cli.release(); }
}
