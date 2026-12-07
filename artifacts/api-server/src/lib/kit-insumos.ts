import type { Pool } from "pg";
import { garantirEsquemaInsumos } from "./insumos";

/**
 * Kit de insumos (suprimentos) por substância e por procedimento.
 * - Substância: toggle "É necessário suprimento?" + itens do catálogo de insumos (tabela insumos, nunca substance_ofertas).
 * - Procedimento: herda o kit das substâncias ligadas; só vira kit próprio quando a pessoa edita ali.
 * - Preço de TESTE é sempre calculado na leitura: custo médio do produto x multiplicador + custo do kit (sem multiplicador).
 *   Nada é gravado em preço vigente.
 */
export class ErroKit extends Error { constructor(public status: number, m: string) { super(m); } }

export const MULTIPLICADOR_TESTE = 4; // decisão 1A: 300% de lucro sobre o custo = custo x 4

let pronto: Promise<void> | null = null;
export function garantirEsquemaKit(pool: Pool): Promise<void> {
  pronto ??= (async () => {
    await garantirEsquemaInsumos(pool);
    await pool.query(`CREATE TABLE IF NOT EXISTS substancia_kit (
      empresa_id integer NOT NULL REFERENCES empresas(id), substance_id integer NOT NULL REFERENCES substances(id),
      suprimento boolean NOT NULL DEFAULT false, atualizado_em timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (empresa_id, substance_id))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS substancia_kit_itens (
      id serial PRIMARY KEY, empresa_id integer NOT NULL, substance_id integer NOT NULL REFERENCES substances(id), insumo_id integer NOT NULL,
      quantidade numeric(10,3) NOT NULL CHECK (quantidade > 0), origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('padrao','manual')),
      UNIQUE (empresa_id, substance_id, insumo_id),
      FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS procedimento_kit (
      empresa_id integer NOT NULL, procedimento_id integer NOT NULL REFERENCES procedimentos_clinicos(id),
      personalizado boolean NOT NULL DEFAULT false, atualizado_em timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (empresa_id, procedimento_id))`);
    await pool.query(`CREATE TABLE IF NOT EXISTS procedimento_kit_itens (
      id serial PRIMARY KEY, empresa_id integer NOT NULL, procedimento_id integer NOT NULL REFERENCES procedimentos_clinicos(id), insumo_id integer NOT NULL,
      quantidade numeric(10,3) NOT NULL CHECK (quantidade > 0),
      UNIQUE (empresa_id, procedimento_id, insumo_id),
      FOREIGN KEY (empresa_id, insumo_id) REFERENCES insumos(empresa_id, id))`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

export type Via = "IM" | "SC" | "EV" | "IMPLANTE";

/** Via do kit: implante pelo tipo; EV só quando nenhuma outra via aparece; SC/ID só quando não há IM; o resto é IM. */
export function viaDoKit(procedureType: string | null, viaUso: string | null): Via {
  if ((procedureType ?? "").toLowerCase() === "implant") return "IMPLANTE";
  const t = (viaUso ?? "").toUpperCase().split(/[\/,]/).map((x) => x.trim()).filter(Boolean);
  if (t.some((x) => x.includes("IM"))) return "IM";
  if (t.length && t.every((x) => x === "EV")) return "EV";
  if (t.length && t.every((x) => x === "SC" || x === "ID")) return "SC";
  if (t.includes("EV") && !t.some((x) => x === "SC" || x === "ID")) return "EV";
  if (t.some((x) => x === "SC" || x === "ID")) return "SC";
  return (procedureType ?? "").toLowerCase() === "iv" ? "EV" : "IM";
}

export type ItemPadrao = { nome: string; quantidade: number };
const N = {
  s1: "Seringa 1 mL sem Agulha", s3: "Seringa 3 mL sem Agulha", s5: "Seringa 5 mL sem Agulha", s10: "Seringa 10 mL sem Agulha",
  asp: "Agulha Hipodérmica 40 x 1,20 mm (18G)", im: "Agulha Hipodérmica 30 x 0,60 mm (23G)", ins: "Agulha Hipodérmica 13 x 0,30 mm (30G)",
  alg: "Algodão Hidrófilo em Rolo/Manta", alc: "Álcool Etílico 70% Líquido (INPM)", blood: "Blood Stop (Curativo Hemostático Pós-Punção)",
  soro: "Soro Fisiológico 0,9% (Sistema Fechado) 250 mL", equipo: "Equipo Macrogotas Cristal c/ Injetor", gelco: "Cateter Intravenoso (Jelco/Abocath) 24G",
  campo: "Campo Cirúrgico Estéril Fenestrado", luva: "Luva Cirúrgica Estéril Anatômica", clorex: "Clorexidina Alcoólica 0,5%",
  gaze: "Compressa de Gaze Estéril 13 Fios", curativo: "Curativo Adesivo Pós-Punção",
  canulaImp: "Cânula de Implantação (Trocarte)", canulaGuia: "Cânula Guia para Implante", micropore: "Fita Microporosa (Micropore) 25 mm x 10 m",
  nylon: "Fio de Sutura Nylon 5-0 com Agulha Curva", lido: "Lidocaína 2% com Vasoconstritor (Epinefrina) Frasco 20 mL",
};
/** Algodão e álcool: quantidades em fração da embalagem (5 g de rolo de 500 g; 10 mL de frasco de 1 L). Editáveis. */
const ALG = 0.01, ALC = 0.01;

/** Regra ditada pelo Dr. Caio. Volume nulo é tratado como até 2 mL. Acima de 10 mL usa seringa de 10 mL e deve ser revisado. */
export function kitPadrao(via: Via, volumeMl: number | null): ItemPadrao[] {
  const v = volumeMl ?? 0;
  const base: ItemPadrao[] = [{ nome: N.alg, quantidade: ALG }, { nome: N.alc, quantidade: ALC }, { nome: N.blood, quantidade: 1 }];
  if (via === "IM") {
    const seringa: ItemPadrao = v <= 2 ? { nome: N.s3, quantidade: 1 } : v <= 10 ? { nome: N.s5, quantidade: 2 } : { nome: N.s10, quantidade: 1 };
    return [seringa, { nome: N.asp, quantidade: 1 }, { nome: N.im, quantidade: 1 }, ...base];
  }
  if (via === "SC") return [{ nome: N.s1, quantidade: 1 }, { nome: N.ins, quantidade: 1 }, ...base];
  if (via === "EV") return [{ nome: N.soro, quantidade: 1 }, { nome: N.equipo, quantidade: 1 }, { nome: N.gelco, quantidade: 1 }, ...base];
  return [
    { nome: N.s3, quantidade: 1 }, { nome: N.asp, quantidade: 1 }, { nome: N.im, quantidade: 1 }, { nome: N.ins, quantidade: 1 },
    { nome: N.lido, quantidade: 0.5 }, { nome: N.canulaImp, quantidade: 1 }, { nome: N.canulaGuia, quantidade: 1 },
    { nome: N.nylon, quantidade: 1 }, { nome: N.micropore, quantidade: 0.03 },
    { nome: N.campo, quantidade: 1 }, { nome: N.luva, quantidade: 1 }, { nome: N.clorex, quantidade: 0.05 }, { nome: N.gaze, quantidade: 0.2 }, { nome: N.curativo, quantidade: 0.002 },
    ...base,
  ];
}

/** Insumos pedidos pelo Dr. Caio que faltavam no catálogo. Preço marcado como ESTIMATIVA, sem fornecedor real. */
const NOVOS = [
  { nome: N.blood, categoria: "Algodão e Curativos", subcategoria: "Hemostático", dimensao: "—", cor: "Branco", uso: "Compressão após punção", unidade: "Cx c/ 100 un", q: 100, c: 45 },
  { nome: N.canulaImp, categoria: "Implantes", subcategoria: "Cânulas", dimensao: "—", cor: "Metal", uso: "Introdução do pellet no subcutâneo", unidade: "Unidade", q: 1, c: 1800 },
  { nome: N.canulaGuia, categoria: "Implantes", subcategoria: "Cânulas", dimensao: "—", cor: "Metal", uso: "Guia do trajeto do implante", unidade: "Unidade", q: 1, c: 1500 },
  { nome: N.micropore, categoria: "Algodão e Curativos", subcategoria: "Fixação", dimensao: "25 mm x 10 m", cor: "Bege", uso: "Fixação do curativo (usa cerca de 30 cm)", unidade: "Rolo 10 m", q: 1, c: 650 },
  { nome: N.nylon, categoria: "Implantes", subcategoria: "Sutura", dimensao: "5-0", cor: "Preto", uso: "Sutura da incisão do implante, agulha curva", unidade: "Envelope", q: 1, c: 480 },
  { nome: N.lido, categoria: "Implantes", subcategoria: "Anestésico", dimensao: "20 mL", cor: "—", uso: "Anestesia local do implante (usa 10 mL)", unidade: "Frasco 20 mL", q: 1, c: 850 },
];
export const FONTE_ESTIMATIVA = "ESTIMATIVA a conferir (preço fictício de teste, sem fornecedor real)";

export async function garantirInsumosDoKit(pool: Pool, empresaId: number): Promise<number> {
  await garantirEsquemaKit(pool);
  const forn = (await pool.query(`SELECT id FROM fornecedores_cadastrados WHERE empresa_id=$1 AND COALESCE((to_jsonb(fornecedores_cadastrados)->>'fornece_insumos')::boolean,true) ORDER BY id LIMIT 1`, [empresaId])).rows[0]?.id;
  if (!forn) throw new ErroKit(409, "Não há fornecedor de insumos nesta clínica para registrar o preço estimado.");
  let novos = 0;
  for (const x of NOVOS) {
    const cli = await pool.connect();
    try {
      await cli.query("BEGIN");
      const r = await cli.query(`INSERT INTO insumos (empresa_id,categoria,subcategoria,nome,dimensao,cor,uso_clinico,unidade,quantidade_embalagem,sintetico,origem)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,'kit Dr. Caio (estimativa)') ON CONFLICT DO NOTHING RETURNING id`,
        [empresaId, x.categoria, x.subcategoria, x.nome, x.dimensao, x.cor, x.uso, x.unidade, x.q]);
      if (r.rowCount) {
        await cli.query(`INSERT INTO insumo_ofertas (empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte)
          VALUES ($1,$2,$3,NULL,$4,$5,$6,true,$7)`, [empresaId, r.rows[0].id, forn, x.c, x.c * x.q, x.q, FONTE_ESTIMATIVA]);
        novos++;
      }
      await cli.query("COMMIT");
    } catch (e) { await cli.query("ROLLBACK"); throw e; } finally { cli.release(); }
  }
  return novos;
}

export type ItemKit = { insumoId: number; nome: string; quantidade: number; custoUnitarioCentavos: number | null; custoCentavos: number | null; origem: string; estimativa: boolean };

async function resolverItens(pool: Pool, empresaId: number, linhas: { insumo_id: number; quantidade: string | number; origem: string }[]): Promise<ItemKit[]> {
  if (!linhas.length) return [];
  const { rows } = await pool.query(
    `SELECT i.id, i.nome, ROUND(AVG(o.custo_unitario_centavos))::int AS custo, bool_or(o.fonte LIKE 'ESTIMATIVA%') AS est
       FROM insumos i LEFT JOIN insumo_ofertas o ON o.empresa_id=i.empresa_id AND o.insumo_id=i.id
      WHERE i.empresa_id=$1 AND i.id = ANY($2::int[]) GROUP BY i.id, i.nome`, [empresaId, linhas.map((l) => l.insumo_id)]);
  const m = new Map(rows.map((r) => [r.id as number, r]));
  return linhas.map((l) => {
    const r = m.get(l.insumo_id); const q = Number(l.quantidade); const c: number | null = r?.custo ?? null;
    return { insumoId: l.insumo_id, nome: r?.nome ?? `Insumo ${l.insumo_id}`, quantidade: q, custoUnitarioCentavos: c,
      custoCentavos: c === null ? null : Math.round(c * q), origem: l.origem, estimativa: !!r?.est };
  });
}

const somaKit = (itens: ItemKit[]) => ({ custoKitCentavos: itens.reduce((a, i) => a + (i.custoCentavos ?? 0), 0), itensSemPreco: itens.filter((i) => i.custoCentavos === null).length });

export function precoDeTeste(custoProdutoCentavos: number | null, custoKitCentavos: number) {
  if (custoProdutoCentavos === null || custoProdutoCentavos <= 0) return null;
  const produto = Math.round(custoProdutoCentavos * MULTIPLICADOR_TESTE);
  return { produtoCentavos: produto, kitCentavos: custoKitCentavos, totalCentavos: produto + custoKitCentavos, multiplicador: MULTIPLICADOR_TESTE };
}

async function custoMedioProduto(pool: Pool, empresaId: number, substanceId: number): Promise<number | null> {
  const r = await pool.query(`SELECT ROUND(AVG(o.custo_unitario_centavos))::int AS c FROM substance_variantes v JOIN substance_ofertas o ON o.variante_id=v.id AND o.empresa_id=v.empresa_id
     WHERE v.empresa_id=$1 AND v.substance_id=$2 AND o.custo_unitario_centavos>0`, [empresaId, substanceId]);
  return r.rows[0]?.c ?? null;
}

async function dadosSubstancia(pool: Pool, empresaId: number, substanceId: number) {
  const s = (await pool.query(`SELECT s.id, s.name, s.procedure_type, s.via_uso,
      (SELECT MAX(v.volume_ml)::float FROM substance_variantes v WHERE v.empresa_id=$1 AND v.substance_id=s.id) AS volume
      FROM substances s WHERE s.id=$2`, [empresaId, substanceId])).rows[0];
  if (!s) throw new ErroKit(404, "Substância não encontrada.");
  return { nome: s.name as string, via: viaDoKit(s.procedure_type, s.via_uso), volumeMl: (s.volume ?? null) as number | null };
}

export async function lerKitSubstancia(pool: Pool, empresaId: number, substanceId: number) {
  await garantirEsquemaKit(pool);
  const d = await dadosSubstancia(pool, empresaId, substanceId);
  const cfg = (await pool.query(`SELECT suprimento FROM substancia_kit WHERE empresa_id=$1 AND substance_id=$2`, [empresaId, substanceId])).rows[0];
  const linhas = (await pool.query(`SELECT insumo_id, quantidade, origem FROM substancia_kit_itens WHERE empresa_id=$1 AND substance_id=$2 ORDER BY id`, [empresaId, substanceId])).rows;
  const itens = await resolverItens(pool, empresaId, linhas);
  const soma = somaKit(itens);
  const custoProduto = await custoMedioProduto(pool, empresaId, substanceId);
  return { suprimento: cfg?.suprimento === true, via: d.via, volumeMl: d.volumeMl, itens, ...soma, custoProdutoCentavos: custoProduto, precoTeste: precoDeTeste(custoProduto, soma.custoKitCentavos) };
}

export async function itensPadraoDaSubstancia(pool: Pool, empresaId: number, substanceId: number): Promise<{ insumo_id: number; quantidade: number; origem: string }[]> {
  const d = await dadosSubstancia(pool, empresaId, substanceId);
  const nomes = kitPadrao(d.via, d.volumeMl);
  const { rows } = await pool.query(`SELECT id, nome FROM insumos WHERE empresa_id=$1 AND ativo AND nome = ANY($2::text[])`, [empresaId, nomes.map((n) => n.nome)]);
  const m = new Map(rows.map((r) => [r.nome as string, r.id as number]));
  const faltam = nomes.filter((n) => !m.has(n.nome)).map((n) => n.nome);
  if (faltam.length) throw new ErroKit(409, `Insumos do kit padrão ausentes no catálogo: ${faltam.join("; ")}`);
  return nomes.map((n) => ({ insumo_id: m.get(n.nome)!, quantidade: n.quantidade, origem: "padrao" }));
}

function validarItens(itens: unknown): { insumoId: number; quantidade: number }[] {
  if (!Array.isArray(itens) || itens.length > 60) throw new ErroKit(400, "Lista de insumos inválida (máximo 60).");
  const vistos = new Set<number>();
  return itens.map((i: any) => {
    const insumoId = Number(i?.insumoId), q = Number(i?.quantidade);
    if (!Number.isInteger(insumoId) || insumoId <= 0) throw new ErroKit(400, "Insumo inválido.");
    if (!Number.isFinite(q) || q <= 0 || q > 100000) throw new ErroKit(400, "A quantidade precisa ser maior que zero.");
    if (vistos.has(insumoId)) throw new ErroKit(400, "Há insumo repetido no kit.");
    vistos.add(insumoId);
    return { insumoId, quantidade: Math.round(q * 1000) / 1000 };
  });
}

export async function gravarKitSubstancia(pool: Pool, empresaId: number, substanceId: number, corpo: { suprimento?: unknown; itens?: unknown; usarPadrao?: unknown }) {
  await garantirEsquemaKit(pool);
  await dadosSubstancia(pool, empresaId, substanceId);
  if (typeof corpo.suprimento !== "boolean") throw new ErroKit(400, "Informe se a substância precisa de suprimento.");
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    await cli.query(`INSERT INTO substancia_kit (empresa_id,substance_id,suprimento) VALUES ($1,$2,$3)
      ON CONFLICT (empresa_id,substance_id) DO UPDATE SET suprimento=EXCLUDED.suprimento, atualizado_em=now()`, [empresaId, substanceId, corpo.suprimento]);
    if (corpo.usarPadrao === true || corpo.itens !== undefined) {
      const novos = corpo.usarPadrao === true
        ? (await itensPadraoDaSubstancia(pool, empresaId, substanceId)).map((x) => ({ insumoId: x.insumo_id, quantidade: x.quantidade, origem: "padrao" }))
        : validarItens(corpo.itens).map((x) => ({ ...x, origem: "manual" }));
      await cli.query(`DELETE FROM substancia_kit_itens WHERE empresa_id=$1 AND substance_id=$2`, [empresaId, substanceId]);
      for (const n of novos) {
        const ok = await cli.query(`SELECT 1 FROM insumos WHERE empresa_id=$1 AND id=$2`, [empresaId, n.insumoId]);
        if (!ok.rowCount) throw new ErroKit(400, "Insumo não pertence a esta clínica.");
        await cli.query(`INSERT INTO substancia_kit_itens (empresa_id,substance_id,insumo_id,quantidade,origem) VALUES ($1,$2,$3,$4,$5)`, [empresaId, substanceId, n.insumoId, n.quantidade, n.origem]);
      }
    }
    await cli.query("COMMIT");
  } catch (e) { await cli.query("ROLLBACK"); throw e; } finally { cli.release(); }
  return lerKitSubstancia(pool, empresaId, substanceId);
}

/** Preenche o kit padrão em todas as substâncias que ainda não têm configuração. Nunca sobrescreve kit já editado. */
export async function aplicarPadraoEmTodas(pool: Pool, empresaId: number) {
  await garantirInsumosDoKit(pool, empresaId);
  const subs = (await pool.query(`SELECT s.id FROM substances s WHERE NOT EXISTS (SELECT 1 FROM substancia_kit k WHERE k.empresa_id=$1 AND k.substance_id=s.id) ORDER BY s.id`, [empresaId])).rows;
  let aplicadas = 0; const falhas: { id: number; erro: string }[] = [];
  for (const s of subs) {
    try { await gravarKitSubstancia(pool, empresaId, s.id, { suprimento: true, usarPadrao: true }); aplicadas++; }
    catch (e) { falhas.push({ id: s.id, erro: (e as Error).message }); }
  }
  return { aplicadas, falhas };
}

export async function lerKitProcedimento(pool: Pool, empresaId: number, procedimentoId: number) {
  await garantirEsquemaKit(pool);
  const p = (await pool.query(`SELECT 1 FROM procedimentos_clinicos WHERE id=$1 AND empresa_id=$2`, [procedimentoId, empresaId])).rows[0];
  if (!p) throw new ErroKit(404, "Procedimento não encontrado.");
  const cfg = (await pool.query(`SELECT personalizado FROM procedimento_kit WHERE empresa_id=$1 AND procedimento_id=$2`, [empresaId, procedimentoId])).rows[0];
  const subs = (await pool.query(`SELECT pp.produto_id AS id FROM procedimento_produtos pp WHERE pp.procedimento_id=$1 AND pp.ativo`, [procedimentoId])).rows.map((r) => r.id as number);
  const personalizado = cfg?.personalizado === true;
  let linhas: { insumo_id: number; quantidade: string | number; origem: string }[];
  if (personalizado) {
    linhas = (await pool.query(`SELECT insumo_id, quantidade, 'manual' AS origem FROM procedimento_kit_itens WHERE empresa_id=$1 AND procedimento_id=$2 ORDER BY id`, [empresaId, procedimentoId])).rows;
  } else {
    linhas = subs.length ? (await pool.query(
      `SELECT k.insumo_id, MAX(k.quantidade) AS quantidade, 'herdado' AS origem FROM substancia_kit_itens k
        JOIN substancia_kit c ON c.empresa_id=k.empresa_id AND c.substance_id=k.substance_id AND c.suprimento
       WHERE k.empresa_id=$1 AND k.substance_id = ANY($2::int[]) GROUP BY k.insumo_id ORDER BY MIN(k.id)`, [empresaId, subs])).rows : [];
  }
  const itens = await resolverItens(pool, empresaId, linhas);
  const soma = somaKit(itens);
  const custos = (await Promise.all(subs.map((s) => custoMedioProduto(pool, empresaId, s)))).filter((c): c is number => c !== null);
  const custoProduto = custos.length ? Math.round(custos.reduce((a, c) => a + c, 0) / custos.length) : null;
  return { personalizado, substanciasLigadas: subs.length, itens, ...soma, custoProdutoCentavos: custoProduto, produtosSemValor: subs.length - custos.length, precoTeste: precoDeTeste(custoProduto, soma.custoKitCentavos) };
}

export async function gravarKitProcedimento(pool: Pool, empresaId: number, procedimentoId: number, corpo: { personalizado?: unknown; itens?: unknown }) {
  await garantirEsquemaKit(pool);
  const p = (await pool.query(`SELECT 1 FROM procedimentos_clinicos WHERE id=$1 AND empresa_id=$2`, [procedimentoId, empresaId])).rows[0];
  if (!p) throw new ErroKit(404, "Procedimento não encontrado.");
  if (typeof corpo.personalizado !== "boolean") throw new ErroKit(400, "Informe se o kit é personalizado.");
  const itens = corpo.personalizado ? validarItens(corpo.itens) : [];
  const cli = await pool.connect();
  try {
    await cli.query("BEGIN");
    await cli.query(`INSERT INTO procedimento_kit (empresa_id,procedimento_id,personalizado) VALUES ($1,$2,$3)
      ON CONFLICT (empresa_id,procedimento_id) DO UPDATE SET personalizado=EXCLUDED.personalizado, atualizado_em=now()`, [empresaId, procedimentoId, corpo.personalizado]);
    if (corpo.personalizado) {
      await cli.query(`DELETE FROM procedimento_kit_itens WHERE empresa_id=$1 AND procedimento_id=$2`, [empresaId, procedimentoId]);
      for (const n of itens) {
        const ok = await cli.query(`SELECT 1 FROM insumos WHERE empresa_id=$1 AND id=$2`, [empresaId, n.insumoId]);
        if (!ok.rowCount) throw new ErroKit(400, "Insumo não pertence a esta clínica.");
        await cli.query(`INSERT INTO procedimento_kit_itens (empresa_id,procedimento_id,insumo_id,quantidade) VALUES ($1,$2,$3,$4)`, [empresaId, procedimentoId, n.insumoId, n.quantidade]);
      }
    }
    await cli.query("COMMIT");
  } catch (e) { await cli.query("ROLLBACK"); throw e; } finally { cli.release(); }
  return lerKitProcedimento(pool, empresaId, procedimentoId);
}
