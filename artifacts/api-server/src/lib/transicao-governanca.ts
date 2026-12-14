/**
 * Governança da transição comercial (titular). Tudo aqui é CONFIGURAÇÃO e ESTIMATIVA:
 * - distribuirPlanos(): atribui um plano do catálogo (faixa mínima, média ou máxima) às empresas ativas que ainda não têm
 *   linha de configuração. Nunca sobrescreve edição humana. Grava só em transicao_comercial_empresa e transicao_comercial_hist.
 *   Não toca em empresas, pacientes, permissões, contratos, cobranças nem cria registro de recebimento.
 * - montarGovernanca(): 12 meses até o mês atual (recebido real separado de estimativa) e projeção dos próximos 12 meses.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { ensureTransicaoTables, montarTransicao, potencialDaEmpresa, somaMes } from "./transicao-comercial";

type Linha = Record<string, unknown>;
const rows = (r: unknown): Linha[] => ((r as { rows?: Linha[] }).rows ?? []);

export type Faixa = "minima" | "media" | "maxima";
export const PLANO_DA_FAIXA: Record<Faixa, string> = { minima: "nucleo", media: "operacao", maxima: "automacao" };
export const ROTULO_FAIXA: Record<Faixa, string> = { minima: "Mínima", media: "Média", maxima: "Máxima" };

/** Faixa pela especialidade: quanto mais protocolo injetável, exame e estoque o atendimento exige, maior a faixa. */
const FAIXA_SEGMENTO: Record<string, Faixa> = {
  "Medicina": "maxima", "Biomedicina e Estética": "maxima", "Enfermagem": "maxima",
  "Odontologia": "media", "Fisioterapia": "media", "Nutrição": "media", "Farmácia Clínica e Estética": "media",
  "Psicologia": "minima", "Fonoaudiologia": "minima", "Terapia Ocupacional": "minima",
  "Terapias Integrativas e Bem-Estar": "minima", "Educação Física": "minima", "Protético": "minima",
};
const ORDEM: Faixa[] = ["minima", "media", "maxima"];

export const CRITERIO_TEXTO = [
  "Faixa Máxima (plano Automação): especialidade Medicina, Biomedicina e Estética ou Enfermagem; OU uso real alto (10 ou mais profissionais, 100 ou mais clientes, 2 ou mais locais).",
  "Faixa Média (plano Operação): Odontologia, Fisioterapia, Nutrição ou Farmácia Clínica e Estética.",
  "Faixa Mínima (plano Núcleo): Psicologia, Fonoaudiologia, Terapia Ocupacional, Terapias Integrativas, Educação Física, Protético ou sem especialidade cadastrada.",
  "Empresa com mais de uma especialidade recebe a maior faixa. O plano Full (2 unidades) não é atribuído automaticamente.",
];

export function decidirFaixa(segmentos: string[], uso: { profissionais: number; clientes: number; locais: number }): { faixa: Faixa; motivo: string } {
  if (uso.profissionais >= 10 || uso.clientes >= 100 || uso.locais >= 2) {
    const partes = [uso.profissionais >= 10 ? `${uso.profissionais} profissionais` : "", uso.clientes >= 100 ? `${uso.clientes} clientes` : "", uso.locais >= 2 ? `${uso.locais} locais` : ""].filter(Boolean);
    return { faixa: "maxima", motivo: `uso real alto (${partes.join(", ")})` };
  }
  let melhor: Faixa | null = null; let nomeMelhor = "";
  for (const s of segmentos) {
    const f = FAIXA_SEGMENTO[s]; if (!f) continue;
    if (melhor === null || ORDEM.indexOf(f) > ORDEM.indexOf(melhor)) { melhor = f; nomeMelhor = s; }
  }
  if (melhor) return { faixa: melhor, motivo: `especialidade ${nomeMelhor}` };
  return { faixa: "minima", motivo: "sem especialidade cadastrada" };
}

export async function distribuirPlanos(por: string): Promise<{ aplicadas: number; jaConfiguradas: number; porFaixa: Record<Faixa, number>; inicioMes: string }> {
  await ensureTransicaoTables();
  const planos = new Map(rows(await db.execute(sql`SELECT codigo, preco_mensal_centavos FROM cat_planos`)).map((p) => [String(p.codigo), Number(p.preco_mensal_centavos)]));
  for (const c of Object.values(PLANO_DA_FAIXA)) if (!planos.has(c)) throw new Error(`Plano ${c} ausente do catálogo.`);
  const pad = rows(await db.execute(sql`SELECT licenca_centavos FROM transicao_comercial_padroes WHERE id = 1`))[0];
  const licenca = pad ? Number(pad.licenca_centavos) : 500_000;
  const hoje = rows(await db.execute(sql`SELECT to_char((NOW() AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM') AS m`))[0].m as string;
  const inicioMes = somaMes(hoje, 1);
  const alvo = rows(await db.execute(sql`
    SELECT e.id,
      COALESCE((SELECT array_agg(s.nome) FROM empresa_segmentos es JOIN segmentos_catalogo s ON s.id = es.segmento_id WHERE es.empresa_id = e.id), '{}') AS segmentos,
      (SELECT count(*)::int FROM professionals p WHERE p.empresa_id = e.id) AS profissionais,
      (SELECT count(*)::int FROM clients c WHERE c.empresa_id = e.id) AS clientes,
      (SELECT count(*)::int FROM locations l WHERE l.empresa_id = e.id) AS locais,
      EXISTS (SELECT 1 FROM transicao_comercial_empresa t WHERE t.empresa_id = e.id) AS configurada
    FROM empresas e WHERE COALESCE(e.ativa, TRUE) AND e.status = 'ATIVO' ORDER BY e.id`));
  const porFaixa: Record<Faixa, number> = { minima: 0, media: 0, maxima: 0 };
  let aplicadas = 0; let jaConfiguradas = 0;
  await db.transaction(async (tx) => {
    for (const e of alvo) {
      if (e.configurada) { jaConfiguradas++; continue; }
      const segs = Array.isArray(e.segmentos) ? (e.segmentos as string[]) : [];
      const { faixa, motivo } = decidirFaixa(segs, { profissionais: Number(e.profissionais), clientes: Number(e.clientes), locais: Number(e.locais) });
      const plano = PLANO_DA_FAIXA[faixa]; const mensal = planos.get(plano)!;
      const obs = `Proposta de distribuição: faixa ${ROTULO_FAIXA[faixa].toLowerCase()} (${plano}) por ${motivo}. Estimativa, não é contrato.`;
      const ins = rows(await tx.execute(sql`INSERT INTO transicao_comercial_empresa
          (empresa_id, plano_codigo, licenca_centavos, mensalidade_centavos, inicio_mes, modulos, celulas, observacao, atualizado_por)
        VALUES (${Number(e.id)}, ${plano}, ${licenca}, ${mensal}, ${inicioMes}, '[]'::jsonb, '[]'::jsonb, ${obs}, ${por})
        ON CONFLICT (empresa_id) DO NOTHING RETURNING empresa_id`));
      if (!ins.length) { jaConfiguradas++; continue; }
      await tx.execute(sql`INSERT INTO transicao_comercial_hist (empresa_id, antes, depois, por)
        VALUES (${Number(e.id)}, NULL, ${JSON.stringify({ planoCodigo: plano, licencaCentavos: licenca, mensalidadeCentavos: mensal, inicioMes, faixa, motivo })}::jsonb, ${por})`);
      porFaixa[faixa]++; aplicadas++;
    }
  });
  return { aplicadas, jaConfiguradas, porFaixa, inicioMes };
}

/** Origens de cobrança que SÃO mensalidade de plano. Hoje nenhuma origem registrada é plano; cobrança nova de plano deve entrar aqui. */
export const ORIGENS_PLANO = ["plano", "plano_mensalidade", "assinatura_plano", "paxcare_assinaturas", "cat_contratos"];
const PAGO = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
export type Bucket = "plano" | "avulso" | "teste" | "semOrigem";
export function classificarCobranca(origem: string | null): Bucket {
  if (!origem) return "semOrigem";
  if (ORIGENS_PLANO.includes(origem)) return "plano";
  if (origem === "teste") return "teste";
  return "avulso";
}
const media3 = (v: number[], i: number): number | null => (i < 2 ? null : Math.round((v[i] + v[i - 1] + v[i - 2]) / 3));

export async function montarGovernanca(mesBase: string) {
  const base = await montarTransicao(mesBase);
  const janela = Array.from({ length: 12 }, (_, i) => somaMes(mesBase, i - 11));
  const futuros = Array.from({ length: 12 }, (_, i) => somaMes(mesBase, i + 1));
  const faixaDoPlano = (c: string) => (Object.entries(PLANO_DA_FAIXA).find(([, v]) => v === c)?.[0] as Faixa | undefined) ?? null;
  const catalogo = new Map(base.planos.map((p) => [p.codigo, p]));
  const precos = new Map(rows(await db.execute(sql`SELECT codigo, preco_mensal_centavos FROM cat_planos`)).map((p) => [String(p.codigo), Number(p.preco_mensal_centavos)]));

  let fonte = true;
  const pagos: Linha[] = [];
  try {
    pagos.push(...rows(await db.execute(sql`SELECT origem_tabela, bruto_centavos, left(data_pagamento::text, 7) AS mes FROM asaas_cobranca_financeiro
      WHERE NOT deletada AND status_asaas IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH') AND data_pagamento IS NOT NULL`)));
  } catch { fonte = false; }
  const real: Record<Bucket, number[]> = { plano: Array(12).fill(0), avulso: Array(12).fill(0), teste: Array(12).fill(0), semOrigem: Array(12).fill(0) };
  for (const p of pagos) {
    const i = janela.indexOf(String(p.mes)); if (i < 0) continue;
    real[classificarCobranca((p.origem_tabela as string | null) ?? null)][i] += Number(p.bruto_centavos);
  }
  const estimado = janela.map(() => base.empresas.reduce((s, e) => s + e.mensalidadeCentavos, 0));
  const meses = janela.map((m, i) => ({
    mes: m, estimadoMensalidades: estimado[i], recebidoPlano: fonte ? real.plano[i] : null,
    recebidoAvulso: fonte ? real.avulso[i] : null, recebidoTeste: fonte ? real.teste[i] : null, recebidoSemOrigem: fonte ? real.semOrigem[i] : null,
    mediaEstimado3m: media3(estimado, i), mediaRecebidoPlano3m: fonte ? media3(real.plano, i) : null,
  }));
  const ultimos3 = (v: number[]) => Math.round(v.slice(-3).reduce((s, x) => s + x, 0) / 3);
  const projecao = futuros.map((m) => {
    let lic = 0, men = 0, ativas = 0;
    for (const e of base.empresas) {
      const p = potencialDaEmpresa({ licenca: e.licencaCentavos, mensalidade: e.mensalidadeCentavos, inicioMes: e.inicioMes }, [m])[0];
      lic += p.licenca; men += p.mensalidade; if (p.mensalidade > 0) ativas++;
    }
    return { mes: m, licenca: lic, mensalidade: men, total: lic + men, empresasComMensalidade: ativas };
  });
  const distrib = new Map<string, { qtd: number; mensalidade: number; licenca: number }>();
  for (const e of base.empresas) {
    const d = distrib.get(e.planoCodigo) ?? { qtd: 0, mensalidade: 0, licenca: 0 };
    d.qtd++; d.mensalidade += e.mensalidadeCentavos; d.licenca += e.licencaCentavos; distrib.set(e.planoCodigo, d);
  }
  return {
    mesBase, janela, avisoEstimativa: "Valores estimados são calculados a partir dos planos propostos. Não são pagamentos recebidos, contratos firmados nem histórico comprovado.",
    fontePagamentos: fonte,
    empresas: base.empresas.map((e) => ({
      empresaId: e.empresaId, nome: e.nome, categoria: e.categoria, tipoUnidade: e.tipoUnidade, planoCodigo: e.planoCodigo,
      planoNome: catalogo.get(e.planoCodigo)?.nome ?? e.planoCodigo, faixa: faixaDoPlano(e.planoCodigo),
      modulos: e.modulos, mensalidadeCentavos: e.mensalidadeCentavos, licencaCentavos: e.licencaCentavos,
      inicioMes: e.inicioMes, editada: e.editada, observacao: e.observacao, celulas: e.celulas,
      contratado: e.contratado, situacaoCobranca: e.situacaoCobranca,
    })),
    planos: base.planos.map((p) => ({ codigo: p.codigo, nome: p.nome, modulos: p.modulos, precoMensalCentavos: precos.get(p.codigo) ?? null, faixa: faixaDoPlano(p.codigo) })),
    distribuicao: [...distrib.entries()].map(([codigo, v]) => ({ codigo, nome: catalogo.get(codigo)?.nome ?? codigo, faixa: faixaDoPlano(codigo), ...v })).sort((a, b) => a.mensalidade / a.qtd - b.mensalidade / b.qtd),
    criterio: CRITERIO_TEXTO,
    semPlanoProposto: base.empresas.filter((e) => !e.editada).length,
    meses, resumo3m: {
      estimadoMensalidades: ultimos3(estimado), recebidoPlano: fonte ? ultimos3(real.plano) : null,
      recebidoAvulso: fonte ? ultimos3(real.avulso) : null, recebidoTeste: fonte ? ultimos3(real.teste) : null, recebidoSemOrigem: fonte ? ultimos3(real.semOrigem) : null,
    },
    totais12m: {
      estimadoMensalidades: estimado.reduce((s, x) => s + x, 0), recebidoPlano: fonte ? real.plano.reduce((s, x) => s + x, 0) : null,
      recebidoAvulso: fonte ? real.avulso.reduce((s, x) => s + x, 0) : null, recebidoTeste: fonte ? real.teste.reduce((s, x) => s + x, 0) : null,
      recebidoSemOrigem: fonte ? real.semOrigem.reduce((s, x) => s + x, 0) : null,
    },
    projecao, projecaoTotal: projecao.reduce((s, p) => s + p.total, 0),
    contratosAtivos: base.fontes.contratos,
  };
}
