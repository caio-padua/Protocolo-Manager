/**
 * Ecossistema PAX (visão do titular).
 * Dois grupos de números, sempre com a fonte à vista:
 *  - "medido": lido agora do banco do Manager (empresas, clientes, planos, cobranças, potencial da transição).
 *  - "informado": números que o CEO forneceu no blueprint de 14/12/2026 (não são lidos de nenhum sistema).
 * Nenhuma função daqui cria cobrança, contrato ou toca em dados de pacientes (só contagens).
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { brtISODate } from "./brt";
import { montarTransicao, somaMes } from "./transicao-comercial";

type Linha = Record<string, unknown>;
async function uma(q: ReturnType<typeof sql>): Promise<Linha | null> {
  try { return ((await db.execute(q)) as unknown as { rows: Linha[] }).rows[0] ?? null; } catch { return null; }
}
async function varias(q: ReturnType<typeof sql>): Promise<Linha[]> {
  try { return ((await db.execute(q)) as unknown as { rows: Linha[] }).rows; } catch { return []; }
}
const n = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export const FONTE_BLUEPRINT = "Informado pelo CEO no blueprint de 14/12/2026";

export const INFORMADO = {
  fonte: FONTE_BLUEPRINT,
  corporate: {
    aumCentavos: 485_000_000, clinicasAtivas: 38, investidoresPF: 142, investidoresPJ: 9,
    mrrCentavos: 11_840_000, marketingAcumuladoCentavos: 24_500_000, roi: 4.8,
    repassePaxongCentavos: 12_125_000, repassePaxongPct: 2.5, reservaB2gCentavos: 62_000_000,
  },
  paxong: { atendimentos: 418, implantes: 64, sessoesVitaminas: 354, clinicasCredenciadas: 19, fundoCentavos: 12_125_000 },
  catalogoPrecoCusto: [
    { item: "Implante dentário unitário completo (custo do material)", centavos: 48_000 },
    { item: "Protocolo Imunidade e Energia (ampolas de vitaminas e minerais)", centavos: 9_500 },
    { item: "Check-up metabólico completo (exames e consulta)", centavos: 11_000 },
  ],
  rentabilidade: [
    { prazoMeses: 12, aoMesPct: 1.15, aoAnoPct: 14.7 },
    { prazoMeses: 24, aoMesPct: 1.35, aoAnoPct: 17.5 },
    { prazoMeses: 36, aoMesPct: 1.55, aoAnoPct: 20.3 },
  ],
  carteira: [
    { clinica: "Instituto Pádua", especialidade: "Medicina Integrativa", plano: "Full Enterprise", mensalidade: 490_000, aporte: 1_500_000, saldo: 68_000_000, prazo: 36 },
    { clinica: "Padumann Clínica Médica", especialidade: "Endocrinologia e Performance", plano: "Full Enterprise", mensalidade: 490_000, aporte: 1_200_000, saldo: 54_000_000, prazo: 36 },
    { clinica: "Clínica Odonto Esteves", especialidade: "Odontologia Estética", plano: "Full Enterprise", mensalidade: 380_000, aporte: 850_000, saldo: 39_000_000, prazo: 36 },
    { clinica: "Dental Bridge Center", especialidade: "Reabilitação e Implantes", plano: "Full Enterprise", mensalidade: 380_000, aporte: 700_000, saldo: 31_000_000, prazo: 24 },
    { clinica: "VitaDerm Estética Avançada", especialidade: "Harmonização e Laser", plano: "Médio Pro", mensalidade: 220_000, aporte: 400_000, saldo: 21_500_000, prazo: 24 },
    { clinica: "FisioMove Reabilitação", especialidade: "Fisioterapia Esportiva", plano: "Médio Pro", mensalidade: 220_000, aporte: 350_000, saldo: 18_000_000, prazo: 24 },
    { clinica: "Clínica Prime Saúde", especialidade: "Medicina Preventiva", plano: "Médio Pro", mensalidade: 220_000, aporte: 300_000, saldo: 16_500_000, prazo: 12 },
    { clinica: "OdontoSmile Jardins", especialidade: "Ortodontia e Lentes", plano: "Médio Pro", mensalidade: 220_000, aporte: 250_000, saldo: 14_000_000, prazo: 24 },
    { clinica: "Studio Personal e Nutri", especialidade: "Performance Física", plano: "Básico Start", mensalidade: 99_000, aporte: 120_000, saldo: 7_200_000, prazo: 12 },
    { clinica: "Clínica Bem Estar SP", especialidade: "Clínica Geral", plano: "Básico Start", mensalidade: 99_000, aporte: 100_000, saldo: 5_800_000, prazo: 12 },
    { clinica: "Demais 28 clínicas da rede", especialidade: "Multiespecialidades", plano: "Mix Básico e Médio", mensalidade: 4_622_000, aporte: 3_850_000, saldo: 125_000_000, prazo: 18 },
    { clinica: "Investidores externos (PF e PJ)", especialidade: "Capital privado", plano: "Aporte direto", mensalidade: 0, aporte: 4_200_000, saldo: 85_000_000, prazo: 30 },
  ],
};

export const SITES = [
  { nome: "PAXMED", situacao: "Publicado", url: "https://lovable.dev/projects/eb745d14-e232-4648-83f2-896318deef79", dominio: "https://paxmed.com.br" },
  { nome: "PAXCARE", situacao: "Publicado", url: "https://lovable.dev/projects/dea1937b-ef36-4d07-a9ed-bba601c30494", dominio: "https://paxcare.com.br" },
  { nome: "Cícero João: Progresso em Ação", situacao: "Publicado", url: "https://lovable.dev/projects/417e5491-c0af-493a-9c30-d9bd35d36c25" },
  { nome: "Daiana's Authority Platform", situacao: "Publicado", url: "https://lovable.dev/projects/acc95ac0-0ad9-4f27-9d72-56a03a74abb5" },
  { nome: "Gabriela Severo", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/5ed950ff-8cd0-403d-8fe8-f58b66365278" },
  { nome: "Dr. Caio Padua's Hub", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/a8a034f4-7190-4a5b-94ff-9d17cb9411de" },
  { nome: "CARLUCIA SITE", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/a182a3a0-93d3-4eef-a341-5fd59152eb81" },
  { nome: "Portfolio Compass", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/94bf9438-e0cf-4d99-9fc8-16f2d6700204" },
  { nome: "Patrium Flow", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/cb901902-a922-42ff-a401-3705fe37a03d" },
  { nome: "Core Allocation Matrix", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/da97aa1b-2446-472d-a744-a085977bf206" },
  { nome: "Patrium Command Center", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/3ab986e7-b531-4235-b23e-056695d63898" },
  { nome: "Property Insight", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/49a434fc-13d8-4235-82da-74b63b33aeb6" },
  { nome: "Aurelian Med", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/d39a2052-dba2-4a32-a880-ec272076d068" },
  { nome: "Golden Gateway Entry", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/08507615-fcbe-446f-93b7-e91d4b7bed40" },
  { nome: "PAWARDS Elevated Return", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/a7eaf90c-4034-42ec-b0cf-0b0a27226cad" },
  { nome: "Medcore Gateway", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/989def3e-50f6-45e0-beb7-68f0b048b34a" },
  { nome: "PAWARDS MEDCORE: Nova Lux", situacao: "Em desenvolvimento", url: "https://lovable.dev/projects/4d8fc6f9-75de-44f3-8366-777ea6e725ba" },
];

export async function montarEcossistema() {
  const base = brtISODate().slice(0, 7);
  const transicao = await montarTransicao(somaMes(base, 1));
  const emp = await varias(sql`SELECT COALESCE(tipo_unidade,'SEM TIPO') AS tipo, count(*)::int AS q FROM empresas WHERE COALESCE(ativa,TRUE) AND status='ATIVO' GROUP BY 1 ORDER BY 2 DESC`);
  const c = async (tabela: string, where = "") => n((await uma(sql.raw(`SELECT count(*)::int AS q FROM ${tabela} ${where}`)))?.q);
  const asaas = await uma(sql`SELECT count(*)::int AS q, COALESCE(sum(bruto_centavos),0)::bigint AS bruto,
      COALESCE(sum(bruto_centavos) FILTER (WHERE status_asaas IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH')),0)::bigint AS recebido
      FROM asaas_cobranca_financeiro WHERE NOT deletada`);
  const planosB2C = await varias(sql`SELECT nome, status, preco_centavos, desconto_excedente_pct FROM paxcare_planos ORDER BY ordem NULLS LAST, id`);
  const planosB2B = transicao.planos;
  const nomes = new Map(transicao.empresas.map((e) => [e.nome.toLowerCase(), e.empresaId]));
  const achar = (nome: string) => {
    const k = nome.toLowerCase().replace(/clínica médica|clinica medica/g, "").trim();
    for (const [nm, id] of nomes) if (nm.includes(k.replace("clínica ", "").replace("odonto ", "odontologia ")) || k.includes(nm)) return id;
    return null;
  };
  const meses = transicao.meses;
  const potencial12 = transicao.totaisMes.slice(0, 12).reduce((s, t) => s + t.licenca + t.mensalidade, 0);
  const potencial36 = transicao.totaisMes.reduce((s, t) => s + t.licenca + t.mensalidade, 0);
  return {
    medido: {
      fonte: "Lido agora do banco do Manager",
      empresasAtivas: transicao.empresas.length, empresasPorTipo: emp.map((r) => ({ tipo: String(r.tipo), qtd: Number(r.q) })),
      clientesAtivos: await c("clients", "WHERE status='active'"), profissionais: await c("professionals"), locais: await c("locations"),
      protocolos: await c("protocols"), sessoes: await c("sessions"), examesLidos: await c("exam_results"),
      orcamentos: await c("budgets"), notasFiscais: await c("notas_fiscais"), substancias: await c("substances"), itensEstoque: await c("stock_items"),
      assinaturasPaxcare: await c("paxcare_assinaturas"), contratosB2BAtivos: transicao.fontes.contratos,
      cobrancasAsaas: n(asaas?.q), cobrancasBrutoCentavos: n(asaas?.bruto), recebidoCentavos: n(asaas?.recebido),
      potencial: {
        padroes: transicao.padroes, mensalidadesMes1Centavos: transicao.totaisMes[0].mensalidade,
        licencasTotalCentavos: transicao.totaisMes.reduce((s, t) => s + t.licenca, 0),
        potencial12Centavos: potencial12, potencial36Centavos: potencial36, primeiroMes: meses[0], ultimoMes: meses[meses.length - 1],
      },
      planosB2B: planosB2B.map((p) => ({ codigo: p.codigo, nome: p.nome })),
      planosB2C: planosB2C.map((p) => ({ nome: String(p.nome), status: String(p.status), precoCentavos: n(p.preco_centavos), descontoPct: n(p.desconto_excedente_pct) })),
    },
    informado: { ...INFORMADO, carteira: INFORMADO.carteira.map((l) => ({ ...l, empresaId: achar(l.clinica) })) },
    sites: SITES,
  };
}
