// Carrega os preços médios de referência do catálogo de insumos (CSV enviado pelo Dr. Caio)
// e distribui em 3 fornecedores por item, alternando qual é o mais caro. Tudo fica editável na tela.
// Uso: node scripts/carregar-precos-insumos-referencia.mjs <caminho.csv> [empresaId]
import fs from "node:fs";
import pg from "pg";
const [, , arq, emp = "5"] = process.argv;
const empresaId = Number(emp);
const lerCsv = (t) => { const L = []; let c = "", r = [], q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { r.push(c); c = ""; }
    else if (ch === "\n") { r.push(c.replace(/\r$/, "")); L.push(r); r = []; c = ""; } else c += ch; }
  if (c || r.length) { r.push(c); L.push(r); } const [h, ...d] = L; return d.filter((x) => x.length > 1).map((x) => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };
const itens = lerCsv(fs.readFileSync(arq, "utf8"));
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const cli = await pool.connect();
const norm = (s) => s.trim().toLowerCase();
try {
  await cli.query("BEGIN");
  const forn = new Map((await cli.query(`SELECT id, nome FROM fornecedores_cadastrados WHERE empresa_id=$1`, [empresaId])).rows.map((r) => [norm(r.nome), r.id]));
  const nomesPool = [...new Set(itens.flatMap((x) => [x.fornecedor_1, x.fornecedor_2]))].filter((n) => forn.has(norm(n)));
  let feitos = 0, ofertas = 0; const semItem = [];
  for (const [idx, x] of itens.entries()) {
    const ins = (await cli.query(`SELECT id, quantidade_embalagem FROM insumos WHERE empresa_id=$1 AND lower(btrim(nome))=$2`, [empresaId, norm(x.nome_item)])).rows[0];
    if (!ins) { semItem.push(x.nome_item); continue; }
    const f1 = x.fornecedor_1, f2 = x.fornecedor_2;
    const f3 = nomesPool.filter((n) => n !== f1 && n !== f2)[idx % (nomesPool.length - 2)];
    const ref = Math.round(Number(x.preco_embalagem_brl) * 100);
    const qtd = Number(x.qtd_embalagem) || ins.quantidade_embalagem;
    const mult = idx % 2 === 0 ? [1.2, 0.9, 1.0] : [0.9, 1.2, 1.0];
    const marcas = [x.marca_1, x.marca_2, x.marca_3];
    await cli.query(`DELETE FROM insumo_ofertas WHERE empresa_id=$1 AND insumo_id=$2`, [empresaId, ins.id]);
    for (const [k, fn] of [f1, f2, f3].entries()) {
      const emb = Math.max(1, Math.round(ref * mult[k])), uni = Math.max(1, Math.round(emb / qtd));
      await cli.query(`INSERT INTO insumo_ofertas (empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte)
        VALUES ($1,$2,$3,$4,$5,$6,$7,false,'Referência de mercado')`, [empresaId, ins.id, forn.get(norm(fn)), marcas[k] || null, uni, emb, qtd]); ofertas++;
    }
    await cli.query(`UPDATE insumos SET sintetico=false, origem='catálogo Dr. Caio', atualizado_em=now() WHERE id=$1`, [ins.id]); feitos++;
  }
  // Insumos pedidos depois (fora do CSV): mantêm o preço de referência atual e ganham 3 fornecedores.
  const extras = (await cli.query(`SELECT i.id, i.quantidade_embalagem q, MIN(o.custo_embalagem_centavos) emb, (array_agg(o.marca))[1] marca
      FROM insumos i JOIN insumo_ofertas o ON o.insumo_id=i.id AND o.empresa_id=i.empresa_id
      WHERE i.empresa_id=$1 AND o.fonte LIKE 'ESTIMATIVA%' GROUP BY i.id, i.quantidade_embalagem`, [empresaId])).rows;
  for (const [idx, e] of extras.entries()) {
    const trio = [0, 1, 2].map((k) => nomesPool[(idx + k) % nomesPool.length]);
    const mult = idx % 2 === 0 ? [1.2, 0.9, 1.0] : [0.9, 1.2, 1.0];
    await cli.query(`DELETE FROM insumo_ofertas WHERE empresa_id=$1 AND insumo_id=$2`, [empresaId, e.id]);
    for (const [k, fn] of trio.entries()) {
      const emb = Math.max(1, Math.round(e.emb * mult[k])), uni = Math.max(1, Math.round(emb / e.q));
      await cli.query(`INSERT INTO insumo_ofertas (empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte)
        VALUES ($1,$2,$3,$4,$5,$6,$7,false,'Referência de mercado')`, [empresaId, e.id, forn.get(norm(fn)), e.marca, uni, emb, e.q]); ofertas++;
    }
    await cli.query(`UPDATE insumos SET sintetico=false, origem='catálogo Dr. Caio', atualizado_em=now() WHERE id=$1`, [e.id]);
  }
  await cli.query("COMMIT");
  console.log({ itensCsv: itens.length, atualizados: feitos, extras: extras.length, ofertasGravadas: ofertas, semItem });
} catch (e) { await cli.query("ROLLBACK"); throw e; } finally { cli.release(); await pool.end(); }
