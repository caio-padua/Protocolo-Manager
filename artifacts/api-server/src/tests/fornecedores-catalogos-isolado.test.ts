import { afterAll, beforeAll, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { listarFornecedores, salvarFornecedor } from "../lib/fornecedores-store";
import { garantirEsquemaInsumos, listarInsumos, popularCatalogoInsumos, salvarInsumo } from "../lib/insumos";
import { distribuirPrecoReferencia } from "../lib/insumos-precos";
import catalogoReferencia from "../data/catalogo-insumos-referencia.json";
import { listarVariantesSubstancia } from "../lib/substance-variantes-store";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
const ids: Record<string, number> = {};
const ficha = (nome: string, insumos: boolean, substancias: boolean) => ({
  nome, razaoSocial: null, cnpj: null, endereco: null, telefone: null, email: null, site: null, instagram: null,
  fabricante: false, fornecedor: true, fonte: "HOMOLOGAÇÃO SINTÉTICA", ativo: true,
  forneceInsumos: insumos, forneceSubstancias: substancias,
});
const item = (nome: string, fornecedorId: number) => ({
  nome, categoria: "SINTÉTICO", subcategoria: "SINTÉTICO", dimensao: "1", cor: "SINTÉTICO", usoClinico: "SOMENTE TESTE",
  unidade: "caixa de teste", quantidadeEmbalagem: 10, marcas: ["MARCA SINTÉTICA"],
  ofertas: [{ fornecedorId, marca: "MARCA SINTÉTICA", custoUnitarioCentavos: 100, custoEmbalagemCentavos: 1000 }],
});

it("distribui o valor de referência entre dois fornecedores e inverte a ordem", () => {
  expect(distribuirPrecoReferencia(0, 1000, 100).map((x) => x.custoEmbalagemCentavos)).toEqual([1200, 900]);
  expect(distribuirPrecoReferencia(1, 1000, 100).map((x) => x.custoEmbalagemCentavos)).toEqual([900, 1200]);
  expect(distribuirPrecoReferencia(0, 1000, 100).map((x) => x.custoUnitarioCentavos)).toEqual([12, 9]);
});

beforeAll(async () => {
  banco = await startIsolatedPostgres();
  await banco.pool.query(`CREATE TABLE empresas(id integer PRIMARY KEY, ativa boolean DEFAULT true, status text DEFAULT 'ATIVO');
    INSERT INTO empresas(id) VALUES(5),(14);
    CREATE TABLE professionals(id integer PRIMARY KEY, active boolean DEFAULT true, is_platform_owner boolean DEFAULT true);
    INSERT INTO professionals(id) VALUES(9);`);
  await banco.pool.query(await readFile(new URL("../../../../lib/db/migrations/20261111-fornecedores-cadastrados.sql", import.meta.url), "utf8"));
  await garantirEsquemaInsumos(banco.pool);
  for (const [chave, ins, sub, empresa] of [
    ["insumos", true, false, 5], ["ampolas", false, true, 5], ["ambos", true, true, 5],
    ["pendente", false, false, 5], ["outra", true, false, 14],
  ] as const) {
    ids[chave] = (await salvarFornecedor(banco.pool, empresa, 9, ficha(`${chave} SINTÉTICO`, ins, sub))).id;
  }
  await banco.pool.query(`CREATE TABLE substance_variantes(id integer PRIMARY KEY, empresa_id integer, substance_id integer,
    dose_total text,forma text,volume_ml text,concentracao text,composicao text,subtipo_implante text,vias_fonte text);
    CREATE TABLE substance_ofertas(id serial PRIMARY KEY,empresa_id integer,fornecedor_id integer,variante_id integer,
    posicao integer,quantidade_embalagem integer,custo_unitario_centavos integer,custo_embalagem_centavos integer,
    documento text,pagina integer,linha integer,embalagem_original text,fonte_data_nome_arquivo text);`);
}, 30000);
afterAll(async () => { await banco?.stop(); });

it("separa insumos, ampolas, ambos e não classificados sem misturar a clínica", async () => {
  const lista = await listarFornecedores(banco.pool, 5);
  expect(lista.filter(f => f.forneceInsumos).map(f => f.id).sort()).toEqual([ids.insumos, ids.ambos].sort());
  expect(lista.filter(f => f.forneceSubstancias).map(f => f.id).sort()).toEqual([ids.ampolas, ids.ambos].sort());
  expect(lista.some(f => f.id === ids.outra)).toBe(false);
  expect(lista.find(f => f.id === ids.pendente)).toMatchObject({ forneceInsumos: false, forneceSubstancias: false });
});

it("recusa fornecedor de ampolas, não classificado ou de outra clínica antes de gravar insumo", async () => {
  for (const fornecedorId of [ids.ampolas, ids.pendente, ids.outra]) {
    await expect(salvarInsumo(banco.pool, 5, null, null, item("RECUSADO SINTÉTICO", fornecedorId)))
      .rejects.toMatchObject({ status: 400 });
  }
  expect((await banco.pool.query("SELECT count(*)::int AS n FROM insumos")).rows[0].n).toBe(0);
});

it("aceita fornecedor de insumos ou dos dois catálogos", async () => {
  for (const chave of ["insumos", "ambos"]) {
    expect(await salvarInsumo(banco.pool, 5, null, null, item(`${chave} SINTÉTICO`, ids[chave]))).toBeGreaterThan(0);
  }
});

it("mudar a classificação impede nova gravação indevida sem apagar a oferta antiga", async () => {
  const original = (await listarFornecedores(banco.pool, 5)).find(f => f.id === ids.insumos)!;
  await salvarFornecedor(banco.pool, 5, 9, ficha("insumos SINTÉTICO", false, true), original.id, original.versao);
  const insumo = (await banco.pool.query("SELECT id,versao,nome FROM insumos WHERE nome='insumos SINTÉTICO'")).rows[0];
  await expect(salvarInsumo(banco.pool, 5, insumo.id, insumo.versao, item("NÃO GRAVAR SINTÉTICO", ids.insumos)))
    .rejects.toMatchObject({ status: 400 });
  expect((await banco.pool.query("SELECT nome,versao FROM insumos WHERE id=$1", [insumo.id])).rows[0])
    .toMatchObject({ nome: insumo.nome, versao: insumo.versao });
  expect((await banco.pool.query("SELECT count(*)::int AS n FROM insumo_ofertas WHERE insumo_id=$1", [insumo.id])).rows[0].n).toBe(1);
});

it("a consulta de substâncias exclui fornecedor exclusivo de insumo e ofertas de outra clínica", async () => {
  await banco.pool.query(`INSERT INTO substance_variantes(id,empresa_id,substance_id,dose_total,forma,volume_ml,vias_fonte)
    VALUES(1,5,903,'DOSE SINTÉTICA','RECIPIENTE SINTÉTICO','1','IM')`);
  for (const [fornecedorId, empresaId] of [[ids.ampolas, 5], [ids.ambos, 5], [ids.pendente, 5], [ids.outra, 14]]) {
    await banco.pool.query(`INSERT INTO substance_ofertas(empresa_id,fornecedor_id,variante_id,posicao,quantidade_embalagem,
      custo_unitario_centavos,custo_embalagem_centavos,documento,pagina,linha,embalagem_original)
      VALUES($1,$2,1,1,10,100,1000,'FONTE SINTÉTICA',1,1,'10 unidades')`, [empresaId, fornecedorId]);
  }
  const resultado = await listarVariantesSubstancia(banco.pool, 5, 903);
  expect(resultado[0].ofertas.map(o => o.fornecedor).sort()).toEqual(["ambos SINTÉTICO", "ampolas SINTÉTICO"].sort());
  expect(await listarVariantesSubstancia(banco.pool, 14, 903)).toEqual([]);
});

it("cliente antigo que omite a classificação não a apaga", async () => {
  const registro = (await listarFornecedores(banco.pool, 5)).find(f => f.id === ids.ambos)!;
  const { forneceInsumos, forneceSubstancias, ...antigo } = ficha("ambos SINTÉTICO", true, true);
  await salvarFornecedor(banco.pool, 5, 9, antigo, registro.id, registro.versao);
  expect((await listarFornecedores(banco.pool, 5)).find(f => f.id === ids.ambos))
    .toMatchObject({ forneceInsumos: true, forneceSubstancias: true });
});

it("preserva no histórico a oferta substituída ao editar o insumo", async () => {
  const fornecedorId = ids.ambos;
  const id = await salvarInsumo(banco.pool, 5, null, null, item("HISTÓRICO DE OFERTA SINTÉTICO", fornecedorId));
  const antes = (await banco.pool.query(`SELECT versao FROM insumos WHERE id=$1`, [id])).rows[0].versao;
  await salvarInsumo(banco.pool, 5, id, antes, {
    ...item("HISTÓRICO DE OFERTA SINTÉTICO", fornecedorId),
    ofertas: [{ fornecedorId, marca: "MARCA SINTÉTICA", custoUnitarioCentavos: 250, custoEmbalagemCentavos: 2500 }],
  });
  expect((await banco.pool.query(`SELECT ativa,custo_embalagem_centavos FROM insumo_ofertas WHERE insumo_id=$1`, [id])).rows)
    .toEqual([{ ativa: true, custo_embalagem_centavos: 2500 }]);
  expect((await banco.pool.query(`SELECT oferta_id,custo_embalagem_centavos,motivo FROM insumo_ofertas_historico WHERE insumo_id=$1`, [id])).rows)
    .toMatchObject([{ custo_embalagem_centavos: 1000, motivo: "Oferta substituída ao salvar o cadastro" }]);
});

it("carrega 54 itens com dois fornecedores, alterna preços e preserva edição manual", async () => {
  const carga = await popularCatalogoInsumos(banco.pool, 5);
  expect(carga).toMatchObject({ novos: 54, ofertasCriadas: 108, ofertasArquivadas: 0 });
  const itens = await listarInsumos(banco.pool, 5);
  const catalogo = itens.filter((x) => x.origem === "Catálogo de referência informado pelo titular");
  expect(catalogo).toHaveLength(54);

  for (const [indice, referencia] of catalogoReferencia.entries()) {
    const registro = catalogo.find((x) => x.nome === referencia.nome_item)!;
    expect(registro.ofertas).toHaveLength(2);
    expect(registro.quantidadeEmbalagem).toBe(referencia.qtd_embalagem);
    const maior = Math.round(referencia.preco_embalagem_centavos * 1.2);
    const menor = Math.round(referencia.preco_embalagem_centavos * 0.9);
    const esperados = indice % 2 === 0 ? [maior, menor] : [menor, maior];
    const porFornecedor = new Map(registro.ofertas.map((x) => [x.fornecedorNome, x.custoEmbalagemCentavos]));
    expect([...porFornecedor.keys()].sort()).toEqual([referencia.fornecedor_1, referencia.fornecedor_2].sort());
    expect([porFornecedor.get(referencia.fornecedor_1), porFornecedor.get(referencia.fornecedor_2)]).toEqual(esperados);
  }

  const primeiro = catalogo[0];
  await salvarInsumo(banco.pool, 5, primeiro.id, primeiro.versao, {
    categoria: primeiro.categoria, subcategoria: primeiro.subcategoria, nome: primeiro.nome,
    dimensao: primeiro.dimensao, cor: primeiro.cor, usoClinico: primeiro.usoClinico, unidade: primeiro.unidade,
    quantidadeEmbalagem: primeiro.quantidadeEmbalagem, marcas: primeiro.marcas,
    ofertas: primeiro.ofertas.map((oferta, indice) => ({
      fornecedorId: oferta.fornecedorId, marca: oferta.marca,
      custoUnitarioCentavos: 111 + indice, custoEmbalagemCentavos: 11100 + indice * 100,
    })),
  });
  await popularCatalogoInsumos(banco.pool, 5);
  const editado = (await listarInsumos(banco.pool, 5)).find((x) => x.id === primeiro.id)!;
  expect(editado.ofertas.map((x) => x.custoEmbalagemCentavos)).toEqual([11100, 11200]);
});
