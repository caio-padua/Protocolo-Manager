// Importa as referências do catálogo como ofertas editáveis e preserva ofertas antigas no histórico.
// Uso: node scripts-carregar-precos-insumos.mjs <caminho.csv> [empresaId]
import fs from "node:fs";
import pg from "pg";

const [, , arquivo, empresaArg = "5"] = process.argv;
if (!arquivo) throw new Error("Informe o caminho do arquivo CSV.");
const empresaId = Number(empresaArg);
if (!Number.isSafeInteger(empresaId) || empresaId <= 0) throw new Error("Identificador de empresa inválido.");

const lerCsv = (texto) => {
  const linhas = [];
  let campo = "", linha = [], aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const caractere = texto[i];
    if (aspas) {
      if (caractere === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (caractere === '"') aspas = false;
      else campo += caractere;
    } else if (caractere === '"') aspas = true;
    else if (caractere === ",") { linha.push(campo); campo = ""; }
    else if (caractere === "\n") { linha.push(campo.replace(/\r$/, "")); linhas.push(linha); linha = []; campo = ""; }
    else campo += caractere;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  const [cabecalho, ...dados] = linhas;
  if (!cabecalho) return [];
  const chaves = cabecalho.map((x, i) => i === 0 ? x.replace(/^\uFEFF/, "").trim() : x.trim());
  return dados.filter((x) => x.some((valor) => valor.trim())).map((x) => Object.fromEntries(chaves.map((k, i) => [k, x[i]?.trim() ?? ""])));
};

const normalizar = (valor) => String(valor ?? "").trim().toLocaleLowerCase("pt-BR");
const lerPrecoCentavos = (item) => {
  if (item.preco_embalagem_centavos) return Math.round(Number(item.preco_embalagem_centavos));
  const bruto = String(item.preco_embalagem_brl ?? item.preco_referencia_brl ?? "").trim();
  const decimal = bruto.includes(",") ? bruto.replace(/\./g, "").replace(",", ".") : bruto;
  return Math.round(Number(decimal) * 100);
};
const itens = lerCsv(fs.readFileSync(arquivo, "utf8"));
if (!itens.length) throw new Error("O arquivo CSV não contém itens.");
if (itens.some((x) => !x.nome_item || !x.fornecedor_1 || !x.fornecedor_2 || normalizar(x.fornecedor_1) === normalizar(x.fornecedor_2))) {
  throw new Error("Cada item precisa ter nome e dois fornecedores distintos.");
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const cliente = await pool.connect();
const fonte = "Catálogo de referência informado pelo titular";
try {
  await cliente.query("BEGIN");
  await cliente.query(`ALTER TABLE insumo_ofertas ADD COLUMN IF NOT EXISTS ativa boolean NOT NULL DEFAULT true`);
  await cliente.query(`CREATE TABLE IF NOT EXISTS insumo_ofertas_historico (
    id bigserial PRIMARY KEY, oferta_id integer NOT NULL, empresa_id integer NOT NULL, insumo_id integer NOT NULL,
    fornecedor_id integer NOT NULL, marca text, custo_unitario_centavos integer NOT NULL,
    custo_embalagem_centavos integer NOT NULL, quantidade_embalagem integer NOT NULL,
    sintetico boolean NOT NULL, fonte text NOT NULL, data_referencia date NOT NULL,
    motivo text NOT NULL, arquivado_em timestamptz NOT NULL DEFAULT now())`);

  const fornecedoresNecessarios = [...new Set(itens.flatMap((x) => [x.fornecedor_1, x.fornecedor_2]).map(normalizar))];
  const registrosFornecedores = (await cliente.query(
    `SELECT id,nome,ativo,fornece_insumos FROM fornecedores_cadastrados WHERE empresa_id=$1`, [empresaId],
  )).rows;
  const fornecedores = new Map(registrosFornecedores.map((x) => [normalizar(x.nome), x]));
  const ausentes = fornecedoresNecessarios.filter((x) => !fornecedores.has(x));
  if (ausentes.length) throw new Error(`Fornecedores ausentes no cadastro: ${ausentes.join(", ")}`);
  const indisponiveis = fornecedoresNecessarios.filter((x) => !fornecedores.get(x).ativo || fornecedores.get(x).fornece_insumos === false);
  if (indisponiveis.length) throw new Error(`Fornecedores inativos ou não classificados para insumos: ${indisponiveis.join(", ")}`);

  const itensAntigos = (await cliente.query(
    `SELECT id FROM insumos WHERE empresa_id=$1 AND origem='catálogo Dr. Caio'`, [empresaId],
  )).rows.map((x) => x.id);
  const arquivadas = await cliente.query(`INSERT INTO insumo_ofertas_historico
    (oferta_id,empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,motivo)
    SELECT id,empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,
      'Carga anterior associou fornecedores extras e marcou a referência como confirmada'
      FROM insumo_ofertas WHERE empresa_id=$1 AND ativa=true AND fonte='Referência de mercado'`, [empresaId]);
  await cliente.query(`UPDATE insumo_ofertas SET ativa=false WHERE empresa_id=$1 AND ativa=true AND fonte='Referência de mercado'`, [empresaId]);

  let itensAtualizados = 0, ofertasGravadas = 0, ofertasPreservadas = 0;
  const itensSemCadastro = [];
  for (const [indice, item] of itens.entries()) {
    const insumo = (await cliente.query(
      `SELECT id,quantidade_embalagem FROM insumos WHERE empresa_id=$1 AND lower(btrim(nome))=$2`,
      [empresaId, normalizar(item.nome_item)],
    )).rows[0];
    if (!insumo) { itensSemCadastro.push(item.nome_item); continue; }
    const referencia = lerPrecoCentavos(item);
    const quantidade = Number(item.qtd_embalagem) || insumo.quantidade_embalagem;
    if (!Number.isSafeInteger(referencia) || referencia <= 0 || !Number.isSafeInteger(quantidade) || quantidade <= 0) {
      throw new Error(`Preço ou quantidade inválidos em ${item.nome_item}.`);
    }

    const precos = [Math.round(referencia * 1.2), Math.round(referencia * 0.9)];
    if (indice % 2 === 1) precos.reverse();
    for (const [posicao, nomeFornecedor] of [item.fornecedor_1, item.fornecedor_2].entries()) {
      const embalagem = precos[posicao];
      const unitario = Math.max(1, Math.round(embalagem / quantidade));
      const resultado = await cliente.query(`INSERT INTO insumo_ofertas
        (empresa_id,insumo_id,fornecedor_id,marca,custo_unitario_centavos,custo_embalagem_centavos,quantidade_embalagem,sintetico,fonte,data_referencia,ativa)
        VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,CURRENT_DATE,true)
        ON CONFLICT (insumo_id,fornecedor_id) DO UPDATE SET
          marca=EXCLUDED.marca,custo_unitario_centavos=EXCLUDED.custo_unitario_centavos,
          custo_embalagem_centavos=EXCLUDED.custo_embalagem_centavos,quantidade_embalagem=EXCLUDED.quantidade_embalagem,
          sintetico=true,fonte=EXCLUDED.fonte,data_referencia=CURRENT_DATE,ativa=true
        WHERE insumo_ofertas.ativa=false AND insumo_ofertas.fonte='Referência de mercado'`,
      [empresaId, insumo.id, fornecedores.get(normalizar(nomeFornecedor)).id, item[`marca_${posicao + 1}`] || null, unitario, embalagem, quantidade, fonte]);
      if (resultado.rowCount) ofertasGravadas++;
      else ofertasPreservadas++;
    }
    await cliente.query(`UPDATE insumos SET sintetico=true,origem=$3,atualizado_em=now()
      WHERE empresa_id=$1 AND id=$2 AND origem='catálogo Dr. Caio'`, [empresaId, insumo.id, fonte]);
    itensAtualizados++;
  }

  if (itensAntigos.length) await cliente.query(`UPDATE insumos i SET sintetico=true,origem='material do kit',atualizado_em=now()
    WHERE i.empresa_id=$1 AND i.id=ANY($2::int[]) AND NOT EXISTS
      (SELECT 1 FROM insumo_ofertas o WHERE o.empresa_id=i.empresa_id AND o.insumo_id=i.id AND o.ativa=true)`,
  [empresaId, itensAntigos]);

  await cliente.query("COMMIT");
  console.log({ itensNoArquivo: itens.length, itensAtualizados, ofertasArquivadas: arquivadas.rowCount, ofertasGravadas, ofertasPreservadas, itensSemCadastro });
} catch (erro) {
  await cliente.query("ROLLBACK");
  throw erro;
} finally {
  cliente.release();
  await pool.end();
}
