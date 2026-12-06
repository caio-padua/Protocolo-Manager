import { ErroCompra, evento, freteValido, lerOfertas, recalcular, travar, type Db, type Q } from "./compras";

export type PedidoResumoMover = {
  id: number | null; fornecedorId: number; fornecedor: string; itens: number;
  subtotalCentavos: number; freteCentavos: number; totalCentavos: number; cancelado: boolean; novo: boolean;
};
export type ResultadoMover = {
  simulado: boolean; movidos: number;
  naoMovidos: { itemId: number; descricao: string; motivo: "sem_oferta_no_destino" }[];
  antesCentavos: number; depoisCentavos: number;
  /** Negativo = ganho (o total geral diminui); positivo = prejuízo; zero = igual. */
  diferencaCentavos: number; veredito: "ganho" | "prejuizo" | "igual";
  origem: PedidoResumoMover; destino: PedidoResumoMover;
};
export type CorpoMover = { versao?: unknown; destinoFornecedorId?: unknown; itens?: unknown; freteDestinoCentavos?: unknown; simular?: unknown };

type ItemOrigem = { id: number; variante_id: number; substance_id: number; descricao: string; caixas: number; quantidade_embalagem: number };

export type Alternativa = {
  fornecedorId: number; fornecedor: string; varianteId: number; caixaCentavos: number; quantidadeEmbalagem: number;
  unitarioCentavos: number; precoEm: string | null;
};
export type Alternativas = {
  porItem: Record<number, Alternativa[]>;
  destinos: { fornecedorId: number; fornecedor: string; cobre: number; de: number; rascunhoId: number | null; freteAtualCentavos: number | null }[];
};

const inteiroPositivo = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 1;

/** Melhor oferta de cada fornecedor ativo (menor preço por unidade) para cada item do rascunho, exceto o fornecedor atual. */
export async function alternativasDoPedido(db: Q, empresaId: number, pedidoId: number): Promise<Alternativas> {
  const p = (await db.query(`SELECT fornecedor_id FROM pedidos_compra WHERE empresa_id=$1 AND id=$2`, [empresaId, pedidoId])).rows[0];
  if (!p) throw new ErroCompra("Pedido não encontrado nesta clínica.", 404);
  const itens: { id: number; substance_id: number }[] = (await db.query(
    `SELECT id, substance_id FROM pedido_compra_itens WHERE empresa_id=$1 AND pedido_id=$2 ORDER BY id`, [empresaId, pedidoId])).rows;
  const linhas = await lerOfertas(db, empresaId, [...new Set(itens.map((i) => i.substance_id))]);
  const nomes = new Map<number, string>();
  const porItem: Record<number, Alternativa[]> = {};
  for (const it of itens) {
    const melhor = new Map<number, Alternativa>();
    for (const l of linhas.get(it.substance_id) ?? []) {
      if (l.fornecedor_id === p.fornecedor_id || !(l.custo_unitario_centavos > 0 && l.custo_embalagem_centavos > 0 && l.quantidade_embalagem > 0)) continue;
      nomes.set(l.fornecedor_id, l.fornecedor_nome);
      const atual = melhor.get(l.fornecedor_id);
      if (!atual || l.custo_unitario_centavos < atual.unitarioCentavos || (l.custo_unitario_centavos === atual.unitarioCentavos && l.variante_id < atual.varianteId)) {
        melhor.set(l.fornecedor_id, {
          fornecedorId: l.fornecedor_id, fornecedor: l.fornecedor_nome, varianteId: l.variante_id, caixaCentavos: l.custo_embalagem_centavos,
          quantidadeEmbalagem: l.quantidade_embalagem, unitarioCentavos: l.custo_unitario_centavos, precoEm: l.criado_em ? new Date(l.criado_em).toISOString() : null,
        });
      }
    }
    porItem[it.id] = [...melhor.values()].sort((a, b) => a.unitarioCentavos - b.unitarioCentavos || a.fornecedorId - b.fornecedorId);
  }
  const rasc = (await db.query(`SELECT id, fornecedor_id, frete_centavos::float8 AS frete FROM pedidos_compra WHERE empresa_id=$1 AND status='rascunho' AND id<>$2`, [empresaId, pedidoId])).rows;
  const destinos = [...nomes.entries()].map(([fornecedorId, fornecedor]) => {
    const r = rasc.find((x: any) => x.fornecedor_id === fornecedorId);
    return {
      fornecedorId, fornecedor, de: itens.length, rascunhoId: r ? Number(r.id) : null, freteAtualCentavos: r ? Number(r.frete) : null,
      cobre: itens.filter((i) => (porItem[i.id] ?? []).some((a) => a.fornecedorId === fornecedorId)).length,
    };
  }).sort((a, b) => b.cobre - a.cobre || a.fornecedor.localeCompare(b.fornecedor, "pt-BR"));
  return { porItem, destinos };
}

async function resumo(tx: Q, empresaId: number, id: number, fornecedorId: number, fornecedor: string, novo: boolean): Promise<PedidoResumoMover> {
  const r = (await tx.query(
    `SELECT p.status, p.frete_centavos::float8 AS frete,
            (SELECT count(*)::int FROM pedido_compra_itens i WHERE i.empresa_id=p.empresa_id AND i.pedido_id=p.id) AS itens,
            COALESCE((SELECT SUM(caixas::bigint*custo_embalagem_centavos) FROM pedido_compra_itens i WHERE i.empresa_id=p.empresa_id AND i.pedido_id=p.id),0)::float8 AS sub
       FROM pedidos_compra p WHERE p.empresa_id=$1 AND p.id=$2`, [empresaId, id])).rows[0];
  const cancelado = r.status === "cancelado";
  const frete = cancelado ? 0 : Number(r.frete);
  return { id, fornecedorId, fornecedor, itens: r.itens, subtotalCentavos: Number(r.sub), freteCentavos: frete, totalCentavos: Number(r.sub) + frete, cancelado, novo };
}

/**
 * Move itens (inteiros ou em parte) de um rascunho para o rascunho de outro fornecedor, ao preço do destino.
 * Com simular=true executa tudo dentro da transação e desfaz: a simulação é, por construção, igual à execução.
 * O total geral conta itens e fretes; pedido que ficar vazio é cancelado e seu frete deixa de valer. Nada é enviado a fornecedor.
 */
export async function moverItens(db: Db, empresaId: number, profissionalId: number, pedidoId: number, corpo: CorpoMover): Promise<ResultadoMover> {
  const simular = corpo.simular === true;
  const destinoId = Number(corpo.destinoFornecedorId);
  if (!inteiroPositivo(destinoId)) throw new ErroCompra("Escolha o fornecedor de destino.", 400);
  const freteDestino = corpo.freteDestinoCentavos === undefined ? 0 : freteValido(corpo.freteDestinoCentavos);
  const todos = corpo.itens === "todos";
  let pedidos: { id: number; caixas?: number }[] = [];
  if (!todos) {
    if (!Array.isArray(corpo.itens) || corpo.itens.length < 1 || corpo.itens.length > 500) throw new ErroCompra("Escolha os itens a mover.", 400);
    const vistos = new Set<number>();
    pedidos = corpo.itens.map((x: any) => {
      const id = Number(x?.id);
      if (!inteiroPositivo(id) || vistos.has(id)) throw new ErroCompra("Item inválido na lista.", 400);
      vistos.add(id);
      if (x.caixas === undefined || x.caixas === null) return { id };
      const c = Number(x.caixas);
      if (!Number.isSafeInteger(c) || c < 1 || c > 9999) throw new ErroCompra("Quantidade de caixas inválida (1 a 9999).", 400);
      return { id, caixas: c };
    });
  }

  const tx = await db.connect();
  try {
    await tx.query("BEGIN");
    await tx.query(`SELECT pg_advisory_xact_lock(858, $1)`, [empresaId]);
    const origem = await travar(tx, empresaId, pedidoId, corpo.versao);
    if (origem.status !== "rascunho") throw new ErroCompra("Só o rascunho pode ter itens movidos.", 409);
    const po = (await tx.query(`SELECT p.fornecedor_id, f.nome FROM pedidos_compra p JOIN fornecedores_cadastrados f ON f.empresa_id=p.empresa_id AND f.id=p.fornecedor_id WHERE p.empresa_id=$1 AND p.id=$2`, [empresaId, pedidoId])).rows[0];
    if (po.fornecedor_id === destinoId) throw new ErroCompra("O destino é o mesmo fornecedor do pedido.", 400);
    const fd = (await tx.query(`SELECT id, nome, ativo FROM fornecedores_cadastrados WHERE empresa_id=$1 AND id=$2`, [empresaId, destinoId])).rows[0];
    if (!fd) throw new ErroCompra("Fornecedor de destino não encontrado nesta clínica.", 404);
    if (!fd.ativo) throw new ErroCompra("O fornecedor de destino está inativo.", 409);

    const itensOrigem: ItemOrigem[] = (await tx.query(
      `SELECT id, variante_id, substance_id, descricao, caixas, quantidade_embalagem FROM pedido_compra_itens WHERE empresa_id=$1 AND pedido_id=$2 ORDER BY id FOR UPDATE`, [empresaId, pedidoId])).rows;
    const escolhidos = todos ? itensOrigem.map((i) => ({ item: i, caixas: i.caixas })) : pedidos.map((p) => {
      const item = itensOrigem.find((i) => i.id === p.id);
      if (!item) throw new ErroCompra("Item não pertence a este pedido.", 404);
      if (p.caixas !== undefined && p.caixas > item.caixas) throw new ErroCompra("Não há tantas caixas neste item.", 409);
      return { item, caixas: p.caixas ?? item.caixas };
    });
    if (!escolhidos.length) throw new ErroCompra("O pedido não tem itens para mover.", 409);

    const antesOrigem = await resumo(tx, empresaId, pedidoId, po.fornecedor_id, po.nome, false);
    let pd = (await tx.query(`SELECT id FROM pedidos_compra WHERE empresa_id=$1 AND fornecedor_id=$2 AND status='rascunho' ORDER BY id LIMIT 1 FOR UPDATE`, [empresaId, destinoId])).rows[0];
    const novoDestino = !pd;
    const antesDestino = pd ? await resumo(tx, empresaId, pd.id, destinoId, fd.nome, false) : null;
    const antes = antesOrigem.totalCentavos + (antesDestino?.totalCentavos ?? 0);

    const ofertas = await lerOfertas(tx, empresaId, [...new Set(escolhidos.map((e) => e.item.substance_id))]);
    const aMover: { item: ItemOrigem; caixas: number; o: any; caixasDestino: number }[] = [];
    const naoMovidos: ResultadoMover["naoMovidos"] = [];
    for (const { item, caixas } of escolhidos) {
      const validas = (ofertas.get(item.substance_id) ?? []).filter((l) => l.fornecedor_id === destinoId && l.custo_unitario_centavos > 0 && l.custo_embalagem_centavos > 0 && l.quantidade_embalagem > 0);
      validas.sort((a, b) => a.custo_unitario_centavos - b.custo_unitario_centavos || a.variante_id - b.variante_id);
      const o = validas[0];
      if (!o) { naoMovidos.push({ itemId: item.id, descricao: item.descricao, motivo: "sem_oferta_no_destino" }); continue; }
      aMover.push({ item, caixas, o, caixasDestino: Math.min(9999, Math.max(1, Math.ceil((caixas * item.quantidade_embalagem) / o.quantidade_embalagem))) });
    }
    if (!aMover.length) throw new ErroCompra("O fornecedor de destino não tem preço para nenhum dos itens escolhidos.", 409);

    if (!pd) pd = (await tx.query(
      `INSERT INTO pedidos_compra(empresa_id,fornecedor_id,criado_por,frete_centavos) VALUES($1,$2,$3,$4) RETURNING id`, [empresaId, destinoId, profissionalId, freteDestino])).rows[0];

    for (const m of aMover) {
      const descricao = `${m.o.produto} ${m.o.dose_total}`.trim();
      await tx.query(
        `INSERT INTO pedido_compra_itens(empresa_id,pedido_id,variante_id,substance_id,descricao,caixas,quantidade_embalagem,custo_embalagem_centavos,custo_unitario_centavos,necessidade_unidades,preco_em,preco_documento)
         SELECT $1::int,$2::int,$3::int,$4::int,$5::text,$6::int,$7::int,$8::int,$9::int,necessidade_unidades,$10::timestamptz,$11::text FROM pedido_compra_itens WHERE empresa_id=$1 AND id=$12
         ON CONFLICT (pedido_id,variante_id) DO UPDATE SET caixas = LEAST(9999, pedido_compra_itens.caixas + EXCLUDED.caixas)`,
        [empresaId, pd.id, m.o.variante_id, m.item.substance_id, descricao, m.caixasDestino, m.o.quantidade_embalagem, m.o.custo_embalagem_centavos, m.o.custo_unitario_centavos,
          m.o.criado_em ? new Date(m.o.criado_em) : null, m.o.documento, m.item.id]);
      if (m.caixas >= m.item.caixas) await tx.query(`DELETE FROM pedido_compra_itens WHERE empresa_id=$1 AND pedido_id=$2 AND id=$3`, [empresaId, pedidoId, m.item.id]);
      else await tx.query(`UPDATE pedido_compra_itens SET caixas=caixas-$4 WHERE empresa_id=$1 AND pedido_id=$2 AND id=$3`, [empresaId, pedidoId, m.item.id, m.caixas]);
    }

    await recalcular(tx, empresaId, pedidoId);
    await recalcular(tx, empresaId, pd.id);
    const restantes = (await tx.query(`SELECT count(*)::int AS n FROM pedido_compra_itens WHERE empresa_id=$1 AND pedido_id=$2`, [empresaId, pedidoId])).rows[0].n;
    const detalhe = aMover.map((m) => ({ item: m.item.id, descricao: m.item.descricao, caixas: m.caixas, caixasDestino: m.caixasDestino, varianteDestino: m.o.variante_id }));
    if (restantes === 0) {
      await tx.query(`UPDATE pedidos_compra SET status='cancelado', cancelado_em=now() WHERE empresa_id=$1 AND id=$2`, [empresaId, pedidoId]);
      await evento(tx, empresaId, pedidoId, "cancelado", profissionalId, { motivo: "esvaziado por transferência de itens", destinoPedidoId: pd.id });
    }
    await evento(tx, empresaId, pedidoId, "movido_saida", profissionalId, { destinoPedidoId: pd.id, destinoFornecedorId: destinoId, itens: detalhe });
    await evento(tx, empresaId, pd.id, "movido_entrada", profissionalId, { origemPedidoId: pedidoId, origemFornecedorId: po.fornecedor_id, itens: detalhe });

    const origemDepois = await resumo(tx, empresaId, pedidoId, po.fornecedor_id, po.nome, false);
    const destinoDepois = await resumo(tx, empresaId, pd.id, destinoId, fd.nome, novoDestino);
    const depois = origemDepois.totalCentavos + destinoDepois.totalCentavos;
    const diferenca = depois - antes;
    if (simular && novoDestino) destinoDepois.id = null; // o rascunho simulado não existe depois do desfazer
    const res: ResultadoMover = {
      simulado: simular, movidos: aMover.length, naoMovidos, antesCentavos: antes, depoisCentavos: depois, diferencaCentavos: diferenca,
      veredito: diferenca < 0 ? "ganho" : diferenca > 0 ? "prejuizo" : "igual", origem: origemDepois, destino: destinoDepois,
    };
    await tx.query(simular ? "ROLLBACK" : "COMMIT");
    return res;
  } catch (e) { await tx.query("ROLLBACK"); throw e; } finally { tx.release(); }
}
