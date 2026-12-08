import type { Pool } from "pg";
import { INSUMOS_CATALOGO } from "../data/insumos-teste";
import catalogoInsumosReferencia from "../data/catalogo-insumos-referencia.json";
import { classificarFornecedores, garantirClassificacaoFornecedores } from "./fornecedores-catalogos";
import { distribuirPrecoReferencia, FONTE_FORNECEDOR_CATALOGO, FONTE_PRECO_REFERENCIA } from "./insumos-precos";

let pronto: Promise<void> | null = null;
export function garantirEsquemaInsumos(pool: Pool): Promise<void> {
  pronto ??= (async () => {
    await garantirClassificacaoFornecedores(pool);
    await pool.query(`CREATE TABLE IF NOT EXISTS insumos (
      id serial PRIMARY KEY, empresa_id integer NOT NULL REFERENCES empresas(id),
      categoria text NOT NULL, subcategoria text NOT NULL, nome text NOT NULL, dimensao text NOT NULL, cor text NOT NULL,
      uso_clinico text NOT NULL, unidade text NOT NULL, quantidade_embalagem integer NOT NULL DEFAULT 1 CHECK (quantidade_embalagem > 0),
      ativo boolean NOT NULL DEFAULT true, sintetico boolean NOT NULL DEFAULT false, origem text NOT NULL DEFAULT 'cadastro',
      versao integer NOT NULL DEFAULT 1, criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
      UNIQUE (empresa_id, id))`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS insumos_empresa_nome_uq ON insumos (empresa_id, lower(btrim(nome)))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS insumo_marcas (
      id serial PRIMARY KEY, empresa_id integer NOT NULL, insumo_id integer NOT NULL, posicao integer NOT NULL CHECK (posicao BETWEEN 1 AND 4),
      marca text NOT NULL, UNIQUE (insumo_id, posicao), FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE CASCADE)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS insumo_ofertas (
      id serial PRIMARY KEY, empresa_id integer NOT NULL, insumo_id integer NOT NULL, fornecedor_id integer NOT NULL, marca text,
      custo_unitario_centavos integer NOT NULL CHECK (custo_unitario_centavos > 0),
      custo_embalagem_centavos integer NOT NULL CHECK (custo_embalagem_centavos > 0),
      quantidade_embalagem integer NOT NULL CHECK (quantidade_embalagem > 0),
      sintetico boolean NOT NULL DEFAULT false, fonte text NOT NULL DEFAULT 'cadastro manual', data_referencia date NOT NULL DEFAULT CURRENT_DATE,
      ativa boolean NOT NULL DEFAULT true,
      UNIQUE (insumo_id, fornecedor_id),
      FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id) ON DELETE CASCADE,
      FOREIGN KEY (empresa_id, fornecedor_id) REFERENCES fornecedores_cadastrados(empresa_id, id))`);
    await pool.query(`ALTER TABLE insumo_ofertas ADD COLUMN IF NOT EXISTS ativa boolean NOT NULL DEFAULT true`);
    await pool.query(`CREATE TABLE IF NOT EXISTS insumo_ofertas_historico (
      id bigserial PRIMARY KEY, oferta_id integer NOT NULL, empresa_id integer NOT NULL, insumo_id integer NOT NULL,
      fornecedor_id integer NOT NULL, marca text, custo_unitario_centavos integer NOT NULL,
      custo_embalagem_centavos integer NOT NULL, quantidade_embalagem integer NOT NULL,
      sintetico boolean NOT NULL, fonte text NOT NULL, data_referencia date NOT NULL,
      motivo text NOT NULL, arquivado_em timestamptz NOT NULL DEFAULT now())`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

export type OfertaInsumo = { fornecedorId: number; fornecedorNome: string; marca: string | null; custoUnitarioCentavos: number; custoEmbalagemCentavos: number; quantidadeEmbalagem: number; sintetico: boolean; fonte: string; dataReferencia: string };
export type Insumo = {
  id: number; categoria: string; subcategoria: string; nome: string; dimensao: string; cor: string; usoClinico: string; unidade: string;
  quantidadeEmbalagem: number; ativo: boolean; sintetico: boolean; origem: string; versao: number; marcas: string[]; ofertas: OfertaInsumo[];
};

export async function listarInsumos(pool: Pool, empresaId: number): Promise<Insumo[]> {
  const i = await pool.query(
    `SELECT id, categoria, subcategoria, nome, dimensao, cor, uso_clinico AS "usoClinico", unidade, quantidade_embalagem AS "quantidadeEmbalagem",
            ativo, sintetico, origem, versao FROM insumos WHERE empresa_id=$1 ORDER BY categoria, subcategoria, nome`, [empresaId]);
  const m = await pool.query(`SELECT insumo_id, marca FROM insumo_marcas WHERE empresa_id=$1 ORDER BY insumo_id, posicao`, [empresaId]);
  const o = await pool.query(
    `SELECT o.insumo_id, o.fornecedor_id AS "fornecedorId", f.nome AS "fornecedorNome", o.marca, o.custo_unitario_centavos AS "custoUnitarioCentavos",
            o.custo_embalagem_centavos AS "custoEmbalagemCentavos", o.quantidade_embalagem AS "quantidadeEmbalagem", o.sintetico, o.fonte,
            to_char(o.data_referencia,'YYYY-MM-DD') AS "dataReferencia"
       FROM insumo_ofertas o JOIN fornecedores_cadastrados f ON f.empresa_id=o.empresa_id AND f.id=o.fornecedor_id
      WHERE o.empresa_id=$1 AND o.ativa=true ORDER BY o.insumo_id, f.nome`, [empresaId]);
  const marcas = new Map<number, string[]>(); for (const r of m.rows) marcas.set(r.insumo_id, [...(marcas.get(r.insumo_id) ?? []), r.marca]);
  const ofertas = new Map<number, OfertaInsumo[]>(); for (const r of o.rows) { const { insumo_id, ...resto } = r; ofertas.set(insumo_id, [...(ofertas.get(insumo_id) ?? []), resto]); }
  return i.rows.map((r) => ({ ...r, marcas: marcas.get(r.id) ?? [], ofertas: ofertas.get(r.id) ?? [] }));
}

export class ErroInsumo extends Error { constructor(public status: number, msg: string) { super(msg); } }

type Entrada = { categoria?: unknown; subcategoria?: unknown; nome?: unknown; dimensao?: unknown; cor?: unknown; usoClinico?: unknown; unidade?: unknown;
  quantidadeEmbalagem?: unknown; marcas?: unknown; ofertas?: unknown };
const txt = (v: unknown, campo: string): string => {
  if (typeof v !== "string" || !v.trim()) throw new ErroInsumo(400, `Preencha o campo ${campo}.`);
  if (v.trim().length > 300) throw new ErroInsumo(400, `O campo ${campo} é longo demais.`);
  return v.trim();
};
const inteiro = (v: unknown, campo: string): number => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0) throw new ErroInsumo(400, `Valor inválido em ${campo}.`);
  return v;
};

export async function salvarInsumo(pool: Pool, empresaId: number, id: number | null, versao: number | null, e: Entrada): Promise<number> {
  await garantirEsquemaInsumos(pool);
  const campos = { categoria: txt(e.categoria, "categoria"), subcategoria: txt(e.subcategoria, "subcategoria"), nome: txt(e.nome, "nome"),
    dimensao: txt(e.dimensao, "dimensão"), cor: txt(e.cor, "cor"), uso: txt(e.usoClinico, "uso clínico"), unidade: txt(e.unidade, "unidade"),
    qtd: inteiro(e.quantidadeEmbalagem, "quantidade por embalagem") };
  const marcas = Array.isArray(e.marcas) ? e.marcas.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : [];
  if (marcas.length < 1 || marcas.length > 4 || new Set(marcas.map((x) => x.toLowerCase())).size !== marcas.length) throw new ErroInsumo(400, "Informe de 1 a 4 marcas diferentes.");
  const ofertasIn = Array.isArray(e.ofertas) ? e.ofertas : [];
  const ofertas = ofertasIn.map((o: any) => ({
    fornecedorId: inteiro(o?.fornecedorId, "fornecedor"), marca: typeof o?.marca === "string" && o.marca.trim() ? o.marca.trim() : null,
    unit: inteiro(o?.custoUnitarioCentavos, "custo unitário"), emb: inteiro(o?.custoEmbalagemCentavos, "custo da embalagem"),
  }));
  if (new Set(ofertas.map((o) => o.fornecedorId)).size !== ofertas.length) throw new ErroInsumo(400, "Há fornecedor repetido nas ofertas.");
  if (ofertas.some((o) => o.marca && !marcas.includes(o.marca))) throw new ErroInsumo(400, "A marca ofertada precisa estar entre as marcas do insumo.");
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    const fornecedores = (await cli.query(`SELECT id,fonte,ativo,fornece_insumos AS "forneceInsumos",
      fornece_substancias AS "forneceSubstancias" FROM fornecedores_cadastrados WHERE empresa_id=$1 FOR SHARE`, [empresaId])).rows;
    const permitidos = new Set((await classificarFornecedores(cli, empresaId, fornecedores))
      .filter(f => f.ativo && f.forneceInsumos).map(f => f.id));
    if (ofertas.some(o => !permitidos.has(o.fornecedorId)))
      throw new ErroInsumo(400, "Escolha um fornecedor ativo de insumos desta clínica; fornecedores apenas de substâncias não podem ser usados.");
    let alvo = id;
    if (id === null) {
      const r = await cli.query(`INSERT INTO insumos (empresa_id,categoria,subcategoria,nome,dimensao,cor,uso_clinico,unidade,quantidade_embalagem)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [empresaId, campos.categoria, campos.subcategoria, campos.nome, campos.dimensao, campos.cor, campos.uso, campos.unidade, campos.qtd]);
      alvo = r.rows[0].id;
    } else {
      const r = await cli.query(`UPDATE insumos SET categoria=$3,subcategoria=$4,nome=$5,dimensao=$6,cor=$7,uso_clinico=$8,unidade=$9,quantidade_embalagem=$10,
        versao=versao+1,atualizado_em=now() WHERE empresa_id=$1 AND id=$2 AND versao=$11 RETURNING id`,
        [empresaId, id, campos.categoria, campos.subcategoria, campos.nome, campos.dimensao, campos.cor, campos.uso, campos.unidade, campos.qtd, versao]);
      if (!r.rowCount) { const ex = await cli.query(`SELECT 1 FROM insumos WHERE empresa_id=$1 AND id=$2`, [empresaId, id]);
        throw new ErroInsumo(ex.rowCount ? 409 : 404, ex.rowCount ? "Este insumo foi alterado por outra pessoa. Recarregue." : "Insumo não encontrado."); }
      await cli.query(`DELETE FROM insumo_marcas WHERE empresa_id=$1 AND insumo_id=$2`, [empresaId, id]);
      await cli.query(`INSERT INTO insumo_ofertas_historico
        (oferta_id,empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,motivo)
        SELECT id,empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,
          'Oferta substituída ao salvar o cadastro'
          FROM insumo_ofertas WHERE empresa_id=$1 AND insumo_id=$2 AND ativa=true`, [empresaId, id]);
      await cli.query(`UPDATE insumo_ofertas SET ativa=false WHERE empresa_id=$1 AND insumo_id=$2 AND ativa=true`, [empresaId, id]);
    }
    for (const [k, m] of marcas.entries()) await cli.query(`INSERT INTO insumo_marcas (empresa_id,insumo_id,posicao,marca) VALUES ($1,$2,$3,$4)`, [empresaId, alvo, k + 1, m]);
    for (const o of ofertas) {
      const f = await cli.query(`SELECT 1 FROM fornecedores_cadastrados WHERE empresa_id=$1 AND id=$2 AND ativo=true`, [empresaId, o.fornecedorId]);
      if (!f.rowCount) throw new ErroInsumo(400, "Fornecedor inexistente ou inativo.");
      await cli.query(`INSERT INTO insumo_ofertas
        (empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,ativa)
        VALUES ($1,$2,$3,$4,$5,$6,$7,false,'cadastro manual',CURRENT_DATE,true)
        ON CONFLICT (insumo_id,fornecedor_id) DO UPDATE SET
          marca=EXCLUDED.marca,custo_unitario_centavos=EXCLUDED.custo_unitario_centavos,
          custo_embalagem_centavos=EXCLUDED.custo_embalagem_centavos,quantidade_embalagem=EXCLUDED.quantidade_embalagem,
          sintetico=false,fonte='cadastro manual',data_referencia=CURRENT_DATE,ativa=true`,
        [empresaId, alvo, o.fornecedorId, o.marca, o.unit, o.emb, campos.qtd]);
    }
    await cli.query("COMMIT");
    return alvo as number;
  } catch (err: any) {
    await cli.query("ROLLBACK");
    if (err?.code === "23505") throw new ErroInsumo(409, "Já existe um insumo com este nome.");
    throw err;
  } finally { cli.release(); }
}

export async function alternarAtivoInsumo(pool: Pool, empresaId: number, id: number, ativo: boolean): Promise<boolean> {
  const r = await pool.query(`UPDATE insumos SET ativo=$3, versao=versao+1, atualizado_em=now() WHERE empresa_id=$1 AND id=$2`, [empresaId, id, ativo]);
  return !!r.rowCount;
}

/** Matriz de cotação: mesmas colunas de fornecedor, linhas = insumos. Só mostra fornecedores com oferta de insumo. */
export async function matrizInsumos(pool: Pool, empresaId: number) {
  const insumos = await listarInsumos(pool, empresaId);
  const f = await pool.query(`SELECT DISTINCT f.id, f.nome, f.ativo FROM fornecedores_cadastrados f JOIN insumo_ofertas o ON o.empresa_id=f.empresa_id AND o.fornecedor_id=f.id
    WHERE f.empresa_id=$1 AND o.ativa=true AND COALESCE((to_jsonb(f)->>'fornece_insumos')::boolean,true) ORDER BY f.id`, [empresaId]);
  return { fornecedores: f.rows, linhas: insumos };
}

// ---------------- carga do catálogo de referência ----------------
export async function popularCatalogoInsumos(pool: Pool, empresaId: number) {
  if (process.env.NODE_ENV === "production") throw new ErroInsumo(403, "A carga do catálogo não está disponível neste ambiente.");
  await garantirEsquemaInsumos(pool);
  const itens = INSUMOS_CATALOGO as any[];
  const referencias = catalogoInsumosReferencia as {
    id: number; nome_item: string; fornecedor_1: string; fornecedor_2: string;
    qtd_embalagem: number; preco_embalagem_centavos: number; marca_1: string; marca_2: string;
  }[];
  if (referencias.length !== 54 || itens.length !== referencias.length) {
    throw new ErroInsumo(500, "O catálogo de referência está incompleto.");
  }
  const nomesForn = [...new Set(referencias.flatMap((x) => [x.fornecedor_1, x.fornecedor_2]))];
  for (const n of nomesForn)
    await pool.query(`INSERT INTO fornecedores_cadastrados (empresa_id,nome,fornecedor,fabricante,fonte)
      SELECT $1,$2,true,false,$3 WHERE NOT EXISTS (SELECT 1 FROM fornecedores_cadastrados WHERE empresa_id=$1 AND lower(btrim(nome))=lower(btrim($2)))`, [empresaId, n, FONTE_FORNECEDOR_CATALOGO]);
  await pool.query(`UPDATE fornecedores_cadastrados SET fornece_insumos=true
    WHERE empresa_id=$1 AND lower(btrim(nome))=ANY($2::text[]) AND fornece_insumos IS DISTINCT FROM true`, [empresaId, nomesForn.map((n) => n.toLowerCase().trim())]);
  const forn = new Map((await pool.query(`SELECT id, lower(btrim(nome)) AS n FROM fornecedores_cadastrados WHERE empresa_id=$1`, [empresaId])).rows.map((r) => [r.n, r.id as number]));
  let novos = 0, jaExistiam = 0, ofertasCriadas = 0, ofertasPreservadas = 0, ofertasArquivadas = 0;
  let itensKitSemPrecoAtualizados = 0;
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    const legado = await cli.query(`INSERT INTO insumo_ofertas_historico
      (oferta_id,empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,motivo)
      SELECT id,empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,
        'Carga anterior associou três fornecedores e marcou a referência como confirmada'
        FROM insumo_ofertas WHERE empresa_id=$1 AND ativa=true AND fonte='Referência de mercado'`, [empresaId]);
    ofertasArquivadas = legado.rowCount ?? 0;
    await cli.query(`UPDATE insumo_ofertas SET ativa=false WHERE empresa_id=$1 AND ativa=true AND fonte='Referência de mercado'`, [empresaId]);

    for (const [idx, x] of itens.entries()) {
      const ref = referencias[idx];
      if (Number(x.id) !== ref.id || x.nome_item !== ref.nome_item
        || x.fornecedor_1 !== ref.fornecedor_1 || x.fornecedor_2 !== ref.fornecedor_2) {
        throw new ErroInsumo(500, `O item ${ref.id} do catálogo não corresponde ao cadastro de insumos.`);
      }
      const qtd = ref.qtd_embalagem;
      const marcas = [x.marca_1, x.marca_2, x.marca_3, x.marca_4].filter(Boolean) as string[];
      const ins = await cli.query(`INSERT INTO insumos (empresa_id,categoria,subcategoria,nome,dimensao,cor,uso_clinico,unidade,quantidade_embalagem,sintetico,origem)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,'Catálogo de referência informado pelo titular') ON CONFLICT DO NOTHING RETURNING id`,
        [empresaId, x.categoria, x.subcategoria, x.nome_item, x.dimensao, x.cor, x.uso_clinico, x.unidade, qtd]);
      let id: number;
      if (ins.rowCount) {
        id = ins.rows[0].id as number;
        for (const [k, m] of marcas.entries()) await cli.query(`INSERT INTO insumo_marcas (empresa_id,insumo_id,posicao,marca) VALUES ($1,$2,$3,$4)`, [empresaId, id, k + 1, m]);
        novos++;
      } else {
        const existente = await cli.query(`SELECT id,origem FROM insumos WHERE empresa_id=$1 AND lower(btrim(nome))=lower(btrim($2))`, [empresaId, x.nome_item]);
        if (!existente.rowCount) throw new ErroInsumo(500, `Não foi possível localizar o insumo ${x.nome_item}.`);
        id = existente.rows[0].id as number;
        jaExistiam++;
        if (existente.rows[0].origem === "catálogo Dr. Caio") {
          await cli.query(`UPDATE insumos SET sintetico=true,origem='Catálogo de referência informado pelo titular',atualizado_em=now()
            WHERE empresa_id=$1 AND id=$2`, [empresaId, id]);
        }
      }

      const precos = distribuirPrecoReferencia(idx, ref.preco_embalagem_centavos, qtd);
      const fornecedores = [ref.fornecedor_1, ref.fornecedor_2];
      const marcasOfertadas = [ref.marca_1, ref.marca_2];
      for (let k = 0; k < fornecedores.length; k++) {
        const fornecedorId = forn.get(fornecedores[k].toLowerCase().trim());
        if (!fornecedorId) throw new ErroInsumo(409, `Cadastre o fornecedor ${fornecedores[k]} antes de carregar o catálogo.`);
        const preco = precos[k];
        const gravada = await cli.query(`INSERT INTO insumo_ofertas
          (empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,ativa)
          VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,CURRENT_DATE,true)
          ON CONFLICT (insumo_id,fornecedor_id) DO UPDATE SET
            marca=EXCLUDED.marca,custo_unitario_centavos=EXCLUDED.custo_unitario_centavos,
            custo_embalagem_centavos=EXCLUDED.custo_embalagem_centavos,quantidade_embalagem=EXCLUDED.quantidade_embalagem,
            sintetico=true,fonte=EXCLUDED.fonte,data_referencia=CURRENT_DATE,ativa=true
          WHERE insumo_ofertas.ativa=false AND insumo_ofertas.fonte='Referência de mercado'`,
          [empresaId, id, fornecedorId, marcasOfertadas[k] || marcas[0] || null, preco.custoUnitarioCentavos, preco.custoEmbalagemCentavos, qtd, FONTE_PRECO_REFERENCIA]);
        if (gravada.rowCount) ofertasCriadas++;
        else ofertasPreservadas++;
      }
    }
    const itensSemOferta = await cli.query(`UPDATE insumos i SET sintetico=true,origem='material do kit',atualizado_em=now()
      WHERE i.empresa_id=$1 AND i.origem='catálogo Dr. Caio'
        AND NOT EXISTS (SELECT 1 FROM insumo_ofertas o WHERE o.empresa_id=i.empresa_id AND o.insumo_id=i.id AND o.ativa=true)`,
      [empresaId]);
    itensKitSemPrecoAtualizados = itensSemOferta.rowCount ?? 0;
    await cli.query("COMMIT");
  } catch (e) {
    await cli.query("ROLLBACK");
    throw e;
  } finally {
    cli.release();
  }
  return { fornecedores: nomesForn.length, novos, jaExistiam, ofertasCriadas, ofertasPreservadas, ofertasArquivadas, itensKitSemPrecoAtualizados };
}
