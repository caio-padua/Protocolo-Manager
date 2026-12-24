// PAX DentalWorks (Coroa): regras e consultas por empresa. Tudo lido do banco; nada de texto de negócio fixo aqui.
import { sql } from "drizzle-orm";
import type { Executor } from "../odonto/odonto-servico";
import { brtISODate } from "../brt";
import {
  STATUS_EQUIPAMENTO, abaixoDoMinimo, agruparClinicas, atrasado, comAlerta, custoReposicaoCentavos, espessuraCritica, estadoEspessura, indicadores,
  limiteDeEspessura, quantidadeCasoValida, quantidadeEntradaValida, resumoFinanceiro, sugestaoCompra, ultimaEtapa, valorCentavosValido, type StatusEquipamento,
} from "./calculos";
import {
  ATALHOS_DENTALWORKS, POSICOES_ATALHO, ehAtalhoValido, ehBotaoSubstituivel, liberado, mapaDeAcessos, mensagemBloqueio, type MapaAcesso, type ModuloLinha,
} from "./licenca";

export class ErroProtetico extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) { super(message); }
}

export const ROTULO_MAX = 40;
export const ROTULOS_PERMITIDOS = ["botao_recepcao", "produto_nome", "produto_subtitulo"] as const;

export { abaixoDoMinimo, espessuraCritica } from "./calculos";

/** Minutos restantes do lote no forno; null quando ainda não iniciou. Nunca negativo. */
export function minutosRestantes(iniciadoEm: string | null, duracaoMin: number, agora: Date): number | null {
  if (!iniciadoEm) return null;
  const t = new Date(iniciadoEm).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, duracaoMin - Math.floor((agora.getTime() - t) / 60000));
}

export function rotuloValido(v: unknown): string {
  if (typeof v !== "string" || !v.trim()) throw new ErroProtetico(400, "Rótulo obrigatório.");
  const t = v.trim();
  if (t.length > ROTULO_MAX) throw new ErroProtetico(400, `Rótulo deve ter no máximo ${ROTULO_MAX} caracteres.`);
  return t;
}

/** valorCentavos = valor TOTAL da ordem (quantidade x unitário). */
export interface NovoCaso { clinicaOrigemNome?: string; clienteRef: string; dente: string; servico: string; material?: string; cor?: string; prazo?: string; valorCentavos: number; quantidade: number }

export function casoValido(b: Record<string, unknown>): NovoCaso {
  const txt = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const clienteRef = txt(b.clienteRef, 80), dente = txt(b.dente, 40), servico = txt(b.servico, 80);
  if (!clienteRef || !dente || !servico) throw new ErroProtetico(400, "Informe cliente, dente e serviço.");
  const prazo = txt(b.prazo, 10);
  if (prazo && !/^\d{4}-\d{2}-\d{2}$/.test(prazo)) throw new ErroProtetico(400, "Prazo deve ser AAAA-MM-DD.");
  const valorCentavos = valorCentavosValido(b.valorCentavos);
  if (valorCentavos === null) throw new ErroProtetico(400, "Valor inválido.");
  const quantidade = quantidadeCasoValida(b.quantidade);
  if (quantidade === null) throw new ErroProtetico(400, "A quantidade deve ser um número inteiro de 1 a 99.");
  return { clinicaOrigemNome: txt(b.clinicaOrigemNome, 80), clienteRef, dente, servico, material: txt(b.material, 60), cor: txt(b.cor, 20), prazo, valorCentavos, quantidade };
}

/** Módulos da empresa (assinatura e perfis permitidos). */
export async function carregarModulos(exec: Executor, empresaId: number): Promise<ModuloLinha[]> {
  const r = await exec(sql`SELECT chave, nome, descricao, estado, perfis FROM protetico_modulos WHERE empresa_id = ${empresaId} ORDER BY ordem, chave`);
  return r.rows.map((m: any) => ({
    chave: String(m.chave), nome: String(m.nome), descricao: String(m.descricao), estado: m.estado === "ativo" ? "ativo" : "disponivel",
    perfis: Array.isArray(m.perfis) ? m.perfis.map(String) : [],
  }));
}

/** Recusa (403) quando o módulo não está contratado pela empresa ou o perfil não tem permissão. A resposta diz qual dos dois. */
export function exigirAcesso(linhas: readonly ModuloLinha[], perfil: string, chave: string): MapaAcesso {
  const mapa = mapaDeAcessos(linhas, perfil);
  const a = mapa[chave];
  if (!a?.liberado) {
    const nome = linhas.find((l) => l.chave === chave)?.nome ?? chave;
    const motivo = a?.motivo ?? "nao_contratado";
    throw new ErroProtetico(403, mensagemBloqueio(nome, motivo), { modulo: chave, motivo });
  }
  return mapa;
}

export async function exigirModulo(exec: Executor, empresaId: number, perfil: string, chave: string): Promise<MapaAcesso> {
  return exigirAcesso(await carregarModulos(exec, empresaId), perfil, chave);
}

export async function panorama(exec: Executor, empresaId: number, agora: Date = new Date(), perfil = "admin") {
  const [rotulos, etapas, casos, estoque, forno, equipamentos, moduloLinhas, limitesRows, atalhosRows, aceites] = await Promise.all([
    exec(sql`SELECT chave, valor FROM protetico_rotulos WHERE empresa_id = ${empresaId}`),
    exec(sql`SELECT id, ordem, rotulo, exige_aceite FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ativa ORDER BY ordem`),
    exec(sql`SELECT id, clinica_origem_nome, cliente_ref, dente, servico, material, cor, etapa_ordem, to_char(prazo,'YYYY-MM-DD') AS prazo,
               espessura_min_mm::float8 AS espessura_min_mm, valor_centavos, quantidade, atualizado_em, simulado
             FROM protetico_casos WHERE empresa_id = ${empresaId} ORDER BY etapa_ordem DESC, prazo NULLS LAST, id`),
    exec(sql`SELECT id, item, cor, unidade, quantidade::float8 AS quantidade, minimo::float8 AS minimo, maximo::float8 AS maximo, custo_centavos
             FROM protetico_estoque WHERE empresa_id = ${empresaId} AND ativo ORDER BY item, cor`),
    exec(sql`SELECT id, programa, casos, duracao_min, iniciado_em FROM protetico_forno_lotes WHERE empresa_id = ${empresaId} ORDER BY id`),
    exec(sql`SELECT id, tipo, nome, status, caso_id, observacao FROM protetico_equipamentos WHERE empresa_id = ${empresaId} AND ativo ORDER BY tipo, nome`),
    carregarModulos(exec, empresaId),
    exec(sql`SELECT id, material, indicacao, minimo_mm::float8 AS minimo_mm, ativo FROM protetico_espessura_minima WHERE empresa_id = ${empresaId} ORDER BY material, indicacao`),
    exec(sql`SELECT slot, substitui, atalho, rotulo, ativo FROM protetico_atalhos WHERE empresa_id = ${empresaId} ORDER BY slot`),
    // Mesma função do banco que trava o avanço (leitura única do aceite vigente): painel e trava não podem divergir.
    exec(sql`SELECT c.id AS caso_id, NOT protetico_aceite_pendente(${empresaId}, c.id, c.etapa_ordem) AS aceito FROM protetico_casos c WHERE c.empresa_id = ${empresaId}`),
  ]);
  const nome = await exec(sql`SELECT nome FROM empresas WHERE id = ${empresaId}`);
  const hoje = brtISODate(agora);
  const acessos = mapaDeAcessos(moduloLinhas, perfil);
  const okMaquinas = liberado(acessos, "maquinas"), okEstoque = liberado(acessos, "estoque"), okFinanceiro = liberado(acessos, "financeiro");
  const limites = limitesRows.rows.filter((r: any) => r.ativo).map((r: any) => ({ material: String(r.material), indicacao: String(r.indicacao), minimoMm: Number(r.minimo_mm) }));
  const etapasLista = etapas.rows.map((r: any) => ({ id: Number(r.id), ordem: Number(r.ordem), rotulo: String(r.rotulo), exigeAceite: Boolean(r.exige_aceite) }));
  const exigeAceiteNaOrdem = new Set(etapasLista.filter((e) => e.exigeAceite).map((e) => e.ordem));
  const aceitoPorCaso = new Map<number, boolean>(aceites.rows.map((r: any) => [Number(r.caso_id), Boolean(r.aceito)]));
  const ultima = ultimaEtapa(etapasLista);
  const casosLista = casos.rows.map((r: any) => {
    const servico = r.servico as string, material = r.material as string | null;
    const espessuraMinMm = r.espessura_min_mm as number | null;
    const limiteEspessuraMm = limiteDeEspessura(limites, material, servico);
    return {
      id: Number(r.id), clinicaOrigemNome: r.clinica_origem_nome as string | null, clienteRef: r.cliente_ref as string, dente: r.dente as string,
      servico, material, cor: r.cor as string | null, etapaOrdem: Number(r.etapa_ordem),
      prazo: r.prazo as string | null, espessuraMinMm, limiteEspessuraMm, valorCentavos: Number(r.valor_centavos), quantidade: Number(r.quantidade),
      atualizadoEm: r.atualizado_em ? new Date(r.atualizado_em).toISOString() : null, simulado: Boolean(r.simulado),
      // "pendente" = a etapa atual pede aceite da peça e ainda não há aceite válido; "aceito" = há; null = a etapa não pede.
      aceite: (exigeAceiteNaOrdem.has(Number(r.etapa_ordem)) ? (aceitoPorCaso.get(Number(r.id)) === true ? "aceito" : "pendente") : null) as "pendente" | "aceito" | null,
    };
  });
  const estoqueLista = estoque.rows.map((r: any) => {
    const e = { quantidade: Number(r.quantidade), minimo: Number(r.minimo), maximo: Number(r.maximo), custoCentavos: Number(r.custo_centavos) };
    return {
      id: Number(r.id), item: r.item as string, cor: r.cor as string | null, unidade: r.unidade as string, ...e,
      abaixoDoMinimo: abaixoDoMinimo(e.quantidade, e.minimo), sugestaoCompra: sugestaoCompra(e.quantidade, e.minimo, e.maximo),
      custoReposicaoCentavos: custoReposicaoCentavos(e),
    };
  });
  const ind = indicadores(casosLista, estoqueLista, etapasLista, hoje);
  const fin = resumoFinanceiro(casosLista, estoqueLista, etapasLista);
  return {
    empresaId, empresaNome: (nome.rows[0]?.nome ?? null) as string | null, hoje,
    rotulos: Object.fromEntries(rotulos.rows.map((r: any) => [r.chave, r.valor])) as Record<string, string>,
    etapas: etapasLista,
    // Valores em dinheiro pertencem ao módulo Financeiro: sem acesso, o servidor nem envia o número.
    casos: casosLista.map((c) => ({
      ...c, valorCentavos: okFinanceiro ? c.valorCentavos : null,
      espessuraEstado: estadoEspessura(c.espessuraMinMm, c.limiteEspessuraMm),
      espessuraCritica: espessuraCritica(c.espessuraMinMm, c.limiteEspessuraMm), atrasado: atrasado(c, ultima, hoje), comAlerta: comAlerta(c, ultima, hoje),
    })),
    estoque: okEstoque ? estoqueLista : [],
    forno: !okMaquinas ? [] : forno.rows.map((r: any) => {
      const inicio = r.iniciado_em ? new Date(r.iniciado_em).toISOString() : null;
      return { id: Number(r.id), programa: r.programa as string, casos: Number(r.casos), duracaoMin: Number(r.duracao_min), iniciadoEm: inicio,
        minutosRestantes: minutosRestantes(inicio, Number(r.duracao_min), agora) };
    }),
    equipamentos: !okMaquinas ? [] : equipamentos.rows.map((r: any) => ({
      id: Number(r.id), tipo: r.tipo as "fresadora" | "impressora", nome: r.nome as string, status: r.status as StatusEquipamento,
      casoId: r.caso_id === null ? null : Number(r.caso_id), observacao: r.observacao as string | null,
    })),
    modulos: moduloLinhas.map((m) => ({
      chave: m.chave, nome: m.nome, descricao: m.descricao, estado: m.estado, liberado: acessos[m.chave].liberado, motivo: acessos[m.chave].motivo,
    })),
    acessos,
    indicadores: {
      ...ind, itensParaRepor: okEstoque ? ind.itensParaRepor : null, valorEmProducaoCentavos: okFinanceiro ? ind.valorEmProducaoCentavos : null,
    },
    clinicas: agruparClinicas(casosLista, ultima).map((c) => ({ ...c, valorCentavos: okFinanceiro ? c.valorCentavos : null })),
    financeiro: okFinanceiro ? { ...fin, custoReposicaoCentavos: okEstoque ? fin.custoReposicaoCentavos : null } : null,
    espessuras: limitesRows.rows.map((r: any) => ({ id: Number(r.id), material: String(r.material), indicacao: String(r.indicacao), minimoMm: Number(r.minimo_mm), ativo: Boolean(r.ativo) })),
    atalhos: atalhosRows.rows.map((r: any) => {
      const chave: string = String(r.atalho);
      const def = ehAtalhoValido(chave) ? ATALHOS_DENTALWORKS[chave] : null;
      const acesso = def ? acessos[def.modulo] : { liberado: false, motivo: "nao_contratado" as const };
      return { slot: Number(r.slot), substitui: String(r.substitui), atalho: String(r.atalho), rotulo: String(r.rotulo), ativo: Boolean(r.ativo),
        secao: def?.secao ?? null, liberado: acesso.liberado, motivo: acesso.motivo };
    }),
  };
}

export const MSG_ACEITE_PENDENTE = "A peça ainda não foi aceita pelo protético. Registre o aceite antes de avançar.";

/** A etapa de origem pede aceite? A regra mora numa função do banco (protetico_aceite_pendente): caso com peças vinculadas exige aceite vigente de TODOS os dentes;
 *  caso antigo exige que o ÚLTIMO registro seja "aceita" com validação mecânica ok. A mesma função trava o avanço na própria instrução abaixo. */
async function aceitePendente(exec: Executor, empresaId: number, casoId: number, etapaOrdem: number): Promise<boolean> {
  const r = await exec(sql`SELECT protetico_aceite_pendente(${empresaId}, ${casoId}, ${etapaOrdem}) AS pendente`);
  return Boolean(r.rows[0]?.pendente);
}

/** `etapaEsperada` (opcional, aditivo): a tela informa a etapa que ela MOSTRAVA. Se o caso já está em outra, o avanço é recusado (409) em vez de andar mais uma etapa sobre uma tela velha. Sem ela, o comportamento é o de sempre. */
export async function avancarEtapa(exec: Executor, empresaId: number, casoId: number, etapaEsperada?: number) {
  const c = await exec(sql`SELECT etapa_ordem FROM protetico_casos WHERE id = ${casoId} AND empresa_id = ${empresaId}`);
  if (!c.rows[0]) throw new ErroProtetico(404, "Caso não encontrado.");
  const atual = Number(c.rows[0].etapa_ordem);
  if (etapaEsperada !== undefined && etapaEsperada !== atual) throw new ErroProtetico(409, "O caso mudou de etapa em outra tela. Atualize.", { codigo: "etapa_mudou" });
  const prox = await exec(sql`SELECT min(ordem)::int AS o FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ativa AND ordem > ${atual}`);
  const proxima = prox.rows[0]?.o;
  if (proxima === null || proxima === undefined) throw new ErroProtetico(409, "O caso já está na última etapa.");
  if (await aceitePendente(exec, empresaId, casoId, atual)) throw new ErroProtetico(409, MSG_ACEITE_PENDENTE, { codigo: "aceite_pendente" });
  // Uma única instrução: a condição de etapa, a trava de aceite, a mudança e o histórico acontecem juntos ou nenhum acontece.
  // Dois cliques simultâneos não pulam etapa; uma recusa que chega no meio também segura o avanço.
  const r = await exec(sql`
    WITH mudou AS (
      UPDATE protetico_casos SET etapa_ordem = ${Number(proxima)}, atualizado_em = now()
      WHERE id = ${casoId} AND empresa_id = ${empresaId} AND etapa_ordem = ${atual}
        AND NOT protetico_aceite_pendente(${empresaId}, ${casoId}, ${atual})
      RETURNING id, etapa_ordem
    ), registro AS (
      INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo)
      SELECT ${empresaId}::int, mudou.id,
        (SELECT id FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ordem = ${atual}),
        (SELECT id FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ordem = mudou.etapa_ordem),
        'Avanço de etapa'
      FROM mudou RETURNING id
    )
    SELECT etapa_ordem FROM mudou`);
  if (!r.rows[0]) {
    if (await aceitePendente(exec, empresaId, casoId, atual)) throw new ErroProtetico(409, MSG_ACEITE_PENDENTE, { codigo: "aceite_pendente" });
    throw new ErroProtetico(409, "O caso mudou de etapa em outra tela. Atualize.");
  }
  return { id: casoId, etapaOrdem: Number(r.rows[0].etapa_ordem) };
}

export async function registrarCaso(exec: Executor, empresaId: number, n: NovoCaso) {
  const primeira = await exec(sql`SELECT ordem FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ativa ORDER BY ordem LIMIT 1`);
  if (!primeira.rows[0]) throw new ErroProtetico(409, "O laboratório ainda não tem etapas de produção cadastradas.");
  const ordem0 = Number(primeira.rows[0].ordem);
  const r = await exec(sql`
    WITH novo AS (
      INSERT INTO protetico_casos (empresa_id, clinica_origem_nome, cliente_ref, dente, servico, material, cor, etapa_ordem, prazo, valor_centavos, quantidade, simulado)
      VALUES (${empresaId}, ${n.clinicaOrigemNome ?? null}, ${n.clienteRef}, ${n.dente}, ${n.servico}, ${n.material ?? null}, ${n.cor ?? null}, ${ordem0}, ${n.prazo ?? null}::date, ${n.valorCentavos}, ${n.quantidade}, true)
      RETURNING id, empresa_id
    ), registro AS (
      INSERT INTO protetico_caso_historico (empresa_id, caso_id, etapa_de_id, etapa_para_id, motivo)
      SELECT novo.empresa_id, novo.id, NULL, (SELECT id FROM protetico_etapas WHERE empresa_id = ${empresaId} AND ordem = ${ordem0}), 'Chegada do caso'
      FROM novo RETURNING id
    )
    SELECT id FROM novo`);
  return { id: Number(r.rows[0].id) };
}

/** Histórico das etapas do caso (só acrescenta). Caso de outra empresa = 404. */
export async function historicoDoCaso(exec: Executor, empresaId: number, casoId: number) {
  const c = await exec(sql`SELECT id FROM protetico_casos WHERE id = ${casoId} AND empresa_id = ${empresaId}`);
  if (!c.rows[0]) throw new ErroProtetico(404, "Caso não encontrado.");
  // Ordem por data e depois por identificador. A linha de partida, que não guarda a etapa de origem, herda a etapa da linha anterior (derivação na leitura; nada é editado).
  const r = await exec(sql`SELECT x.id, x.criado_em, x.motivo, x.etapa_de_id, x.etapa_para_id, de.rotulo AS de, para.rotulo AS para
    FROM (
      SELECT h.id, h.criado_em, h.motivo, h.etapa_para_id,
             COALESCE(h.etapa_de_id, LAG(h.etapa_para_id) OVER (ORDER BY h.criado_em, h.id)) AS etapa_de_id
      FROM protetico_caso_historico h
      WHERE h.empresa_id = ${empresaId} AND h.caso_id = ${casoId}
    ) x
    LEFT JOIN protetico_etapas de ON de.id = x.etapa_de_id
    JOIN protetico_etapas para ON para.id = x.etapa_para_id
    ORDER BY x.criado_em, x.id`);
  return r.rows.map((x: any) => ({
    id: Number(x.id), em: new Date(x.criado_em).toISOString(), motivo: String(x.motivo),
    etapaDeId: x.etapa_de_id === null ? null : Number(x.etapa_de_id), etapaParaId: Number(x.etapa_para_id),
    de: (x.de ?? null) as string | null, para: String(x.para),
  }));
}

export async function trocarRotulo(exec: Executor, empresaId: number, chave: string, valor: string) {
  if (!(ROTULOS_PERMITIDOS as readonly string[]).includes(chave)) throw new ErroProtetico(400, "Rótulo desconhecido.");
  await exec(sql`INSERT INTO protetico_rotulos (empresa_id, chave, valor) VALUES (${empresaId}, ${chave}, ${valor})
    ON CONFLICT (empresa_id, chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now()`);
  return { chave, valor };
}

/** Status da máquina. Em produção exige um caso da MESMA empresa; os demais status soltam o caso. */
export async function mudarStatusEquipamento(exec: Executor, empresaId: number, equipId: number, status: unknown, casoId: unknown) {
  if (!(STATUS_EQUIPAMENTO as readonly unknown[]).includes(status)) throw new ErroProtetico(400, "Status inválido.");
  const alvo = status as StatusEquipamento;
  const eq = await exec(sql`SELECT id FROM protetico_equipamentos WHERE id = ${equipId} AND empresa_id = ${empresaId} AND ativo`);
  if (!eq.rows[0]) throw new ErroProtetico(404, "Equipamento não encontrado.");
  let caso: number | null = null;
  if (alvo === "em_producao") {
    const n = Number(casoId);
    if (!Number.isSafeInteger(n) || n <= 0) throw new ErroProtetico(400, "Escolha o caso que está na máquina.");
    const c = await exec(sql`SELECT id FROM protetico_casos WHERE id = ${n} AND empresa_id = ${empresaId}`);
    if (!c.rows[0]) throw new ErroProtetico(404, "Caso não encontrado.");
    const uso = await exec(sql`SELECT nome FROM protetico_equipamentos WHERE empresa_id = ${empresaId} AND caso_id = ${n} AND id <> ${equipId} AND ativo`);
    if (uso.rows[0]) throw new ErroProtetico(409, `Esse caso já está na ${uso.rows[0].nome}.`);
    caso = n;
  }
  await exec(sql`UPDATE protetico_equipamentos SET status = ${alvo}, caso_id = ${caso}, atualizado_em = now() WHERE id = ${equipId} AND empresa_id = ${empresaId}`);
  return { id: equipId, status: alvo, casoId: caso };
}

/** Entrada de estoque: soma atômica no banco e movimento só-acrescenta (nunca edita saldo no cliente). */
export async function entradaEstoque(exec: Executor, empresaId: number, itemId: number, quantidade: unknown) {
  const q = quantidadeEntradaValida(quantidade);
  if (q === null) throw new ErroProtetico(400, "Informe uma quantidade maior que zero.");
  const r = await exec(sql`UPDATE protetico_estoque SET quantidade = quantidade + ${q}
    WHERE id = ${itemId} AND empresa_id = ${empresaId} AND ativo RETURNING quantidade::float8 AS quantidade`);
  if (!r.rows[0]) throw new ErroProtetico(404, "Item de estoque não encontrado.");
  await exec(sql`INSERT INTO protetico_estoque_mov (empresa_id, estoque_id, delta, motivo) VALUES (${empresaId}, ${itemId}, ${q}, 'entrada manual')`);
  return { id: itemId, quantidade: Number(r.rows[0].quantidade) };
}

/** Inicia ciclo do forno só se parado ou concluído; o teste de "rodando" fica na própria atualização (sem corrida). */
export async function iniciarForno(exec: Executor, empresaId: number, loteId: number) {
  const r = await exec(sql`UPDATE protetico_forno_lotes SET iniciado_em = now()
    WHERE id = ${loteId} AND empresa_id = ${empresaId}
      AND (iniciado_em IS NULL OR iniciado_em + (duracao_min * interval '1 minute') <= now())
    RETURNING id`);
  if (r.rows[0]) return { id: loteId };
  const existe = await exec(sql`SELECT id FROM protetico_forno_lotes WHERE id = ${loteId} AND empresa_id = ${empresaId}`);
  if (!existe.rows[0]) throw new ErroProtetico(404, "Lote não encontrado.");
  throw new ErroProtetico(409, "O ciclo já está em andamento.");
}

const violacaoUnica = (e: unknown): boolean => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x?.code === "23505" || x?.cause?.code === "23505";
};

/** Atalho do cockpit: qual botão de avaliação ele substitui, para onde leva e como se chama. Nada é apagado (ativo = falso devolve o botão original). */
export async function salvarAtalho(exec: Executor, empresaId: number, slotBruto: unknown, b: Record<string, unknown>) {
  const slot = Number(slotBruto);
  if (!Number.isInteger(slot) || slot < 1 || slot > POSICOES_ATALHO) throw new ErroProtetico(400, `Posição de atalho inválida (use de 1 a ${POSICOES_ATALHO}).`);
  if (typeof b.substitui !== "string" || !ehBotaoSubstituivel(b.substitui)) throw new ErroProtetico(400, "Botão a substituir inválido.");
  if (!ehAtalhoValido(b.atalho)) throw new ErroProtetico(400, "Atalho inválido.");
  const rotulo = typeof b.rotulo === "string" ? b.rotulo.trim() : "";
  if (!rotulo || rotulo.length > 24) throw new ErroProtetico(400, "O nome do atalho deve ter de 1 a 24 caracteres.");
  if (b.ativo !== undefined && typeof b.ativo !== "boolean") throw new ErroProtetico(400, "Campo ativo inválido.");
  const ativo = b.ativo === undefined ? true : b.ativo;
  try {
    await exec(sql`INSERT INTO protetico_atalhos (empresa_id, slot, substitui, atalho, rotulo, ativo) VALUES (${empresaId}, ${slot}, ${b.substitui}, ${b.atalho}, ${rotulo}, ${ativo})
      ON CONFLICT (empresa_id, slot) DO UPDATE SET substitui = EXCLUDED.substitui, atalho = EXCLUDED.atalho, rotulo = EXCLUDED.rotulo, ativo = EXCLUDED.ativo, atualizado_em = now()`);
  } catch (e) {
    if (violacaoUnica(e)) throw new ErroProtetico(409, "Outro atalho ativo já substitui esse botão.");
    throw e;
  }
  return { slot, substitui: b.substitui, atalho: b.atalho, rotulo, ativo };
}

/** Espessura mínima por material e indicação. Edita ou desativa; nunca apaga. */
export async function salvarEspessura(exec: Executor, empresaId: number, b: Record<string, unknown>) {
  const txt = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);
  const material = txt(b.material, 60), indicacao = txt(b.indicacao, 80);
  if (!material || !indicacao) throw new ErroProtetico(400, "Informe o material e a indicação.");
  const mm = typeof b.minimoMm === "number" ? b.minimoMm : typeof b.minimoMm === "string" && b.minimoMm.trim() ? Number(b.minimoMm.replace(",", ".")) : NaN;
  if (!Number.isFinite(mm) || mm < 0.05 || mm > 20) throw new ErroProtetico(400, "A espessura mínima deve ficar entre 0,05 e 20 mm.");
  const minimo = Math.round(mm * 100) / 100;
  if (b.ativo !== undefined && typeof b.ativo !== "boolean") throw new ErroProtetico(400, "Campo ativo inválido.");
  const ativo = b.ativo === undefined ? true : b.ativo;
  const r = await exec(sql`INSERT INTO protetico_espessura_minima (empresa_id, material, indicacao, minimo_mm, ativo) VALUES (${empresaId}, ${material}, ${indicacao}, ${minimo}, ${ativo})
    ON CONFLICT (empresa_id, lower(material), lower(indicacao)) DO UPDATE SET minimo_mm = EXCLUDED.minimo_mm, ativo = EXCLUDED.ativo, atualizado_em = now()
    RETURNING id`);
  return { id: Number(r.rows[0].id), material, indicacao, minimoMm: minimo, ativo };
}

const tabelaInexistente = (e: unknown): boolean => {
  const x = e as { code?: string; cause?: { code?: string } };
  return x?.code === "42P01" || x?.cause?.code === "42P01";
};

/**
 * Guarda das rotas do Odontograma 3D (PAX Odonto) para empresas-laboratório.
 * Clínica odontológica (sem linhas em protetico_modulos) passa SEM alteração: o PAX Odonto continua como estava.
 * Laboratório precisa ter o módulo "odontograma_3d" contratado e o perfil permitido.
 * Tabela inexistente (ambiente sem o módulo de laboratório, como a produção) = libera; qualquer outro erro = 503, nunca libera por falha.
 */
export async function guardaOdontogramaLaboratorio(exec: Executor, empresaId: number, perfil: string): Promise<void> {
  let linhas: ModuloLinha[];
  try {
    linhas = await carregarModulos(exec, empresaId);
  } catch (e) {
    if (tabelaInexistente(e)) return;
    throw new ErroProtetico(503, "Não foi possível conferir a licença do laboratório. Tente novamente.");
  }
  if (linhas.length === 0) return;
  exigirAcesso(linhas, perfil, "odontograma_3d");
}
