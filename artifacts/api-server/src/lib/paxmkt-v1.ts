import type { Pool } from "pg";
import { ErroPaxmkt, definirLicenca, evento, travarLicenca } from "./paxmkt";

type Db = Pick<Pool, "query">;

export const MODULOS_V1 = ["traffic", "lead", "crm", "brand"] as const;
export type ModuloV1 = (typeof MODULOS_V1)[number];
export const ESTADOS_V1 = ["nao_contratado", "solicitado", "em_implantacao", "ativo", "suspenso"] as const;
export type EstadoV1 = (typeof ESTADOS_V1)[number];
/** Entre os submodulos da base anterior (paxtraffic...) e os identificadores do contrato v1. */
const ANTIGO: Record<ModuloV1, string> = { traffic: "paxtraffic", lead: "paxlead", crm: "paxcrm", brand: "paxbrand" };
/** Estados que contam na mensalidade (regra do pacote do Lovable). */
const COBRA: EstadoV1[] = ["em_implantacao", "ativo", "suspenso"];

export type PapelCliente = "titular" | "gestor" | "colaborador";
export type PapelCorporate = "proprietario" | "comercial" | "operacoes" | "financeiro" | "leitura";
export const podePedirAtivacao = (p: PapelCliente | PapelCorporate, corporate: boolean) =>
  corporate ? ["proprietario", "comercial", "operacoes"].includes(p) : p === "titular" || p === "gestor";
export const podeTrocarLicenca = (p: PapelCorporate) => ["proprietario", "comercial", "operacoes"].includes(p);

export async function licencasDaEmpresa(db: Db, empresaId: number): Promise<Record<ModuloV1, EstadoV1>> {
  const r = await db.query(`SELECT modulo, estado FROM paxmkt_licenca_modulo WHERE empresa_id=$1`, [empresaId]);
  const base = { traffic: "nao_contratado", lead: "nao_contratado", crm: "nao_contratado", brand: "nao_contratado" } as Record<ModuloV1, EstadoV1>;
  for (const l of r.rows) base[l.modulo as ModuloV1] = l.estado;
  return base;
}

/** Grava o estado do modulo e mantem a base anterior (paxmkt_licencas) coerente: uma fonte, sem duplicar a verdade. */
export async function gravarEstado(db: Db, empresaId: number, modulo: ModuloV1, estado: EstadoV1, ator: number | null, acao: string) {
  await travarLicenca(db, empresaId, true);
  const antes = (await licencasDaEmpresa(db, empresaId))[modulo];
  await db.query(
    `INSERT INTO paxmkt_licenca_modulo (empresa_id, modulo, estado, atualizado_por, atualizado_em) VALUES ($1,$2,$3,$4,now())
     ON CONFLICT (empresa_id, modulo) DO UPDATE SET estado=EXCLUDED.estado, atualizado_por=EXCLUDED.atualizado_por, atualizado_em=now()`,
    [empresaId, modulo, estado, ator]);
  await evento(db, empresaId, acao, { modulo, de: antes, para: estado }, ator);
  const l = await licencasDaEmpresa(db, empresaId);
  const contaAlgum = MODULOS_V1.some((m) => COBRA.includes(l[m]));
  const ativos = MODULOS_V1.filter((m) => l[m] === "ativo").map((m) => ANTIGO[m]);
  const existe = await db.query(`SELECT status, revogada_pelo_dono FROM paxmkt_licencas WHERE empresa_id=$1`, [empresaId]);
  const geral = existe.rows[0]?.status as string | undefined;
  const donoRevogou = geral === "revogada" && existe.rows[0]?.revogada_pelo_dono === true;
  // Regra canônica: a licença GERAL só muda por decisão explícita do dono (PUT /paxmkt/licenca). Revogada continua revogada
  // mesmo que um módulo mude; o estado do módulo fica gravado e só vale quando a licença geral voltar (interseção na leitura).
  if (!donoRevogou) {
    if (contaAlgum) await definirLicenca(db, empresaId, "ativa", ativos, ator, "sincronia");
    else if (geral === "ativa" && acao !== "ativacao_solicitada") await definirLicenca(db, empresaId, "revogada", [], ator, "sincronia");
  }
  return { antes, depois: estado };
}

export async function pedirAtivacao(db: Db, empresaId: number, modulo: ModuloV1, ator: number | null): Promise<EstadoV1> {
  const atual = (await licencasDaEmpresa(db, empresaId))[modulo];
  if (atual !== "nao_contratado") throw new ErroPaxmkt(409, "Este módulo já foi solicitado ou contratado.");
  await gravarEstado(db, empresaId, modulo, "solicitado", ator, "ativacao_solicitada");
  return "solicitado";
}

/** Preco calculado SEMPRE no servidor, na tabela vigente; valores em reais (numero) como o contrato exige. */
export async function assinaturaDaEmpresa(db: Db, empresaId: number) {
  const l = await licencasDaEmpresa(db, empresaId);
  const cobrados = MODULOS_V1.filter((m) => COBRA.includes(l[m]));
  const v = await db.query(`SELECT versao FROM paxmkt_precos WHERE vigente_desde <= current_date GROUP BY versao ORDER BY max(vigente_desde) DESC, versao DESC LIMIT 1`);
  if (!v.rowCount) throw new ErroPaxmkt(503, "Tabela de preços indisponível.");
  const versao = v.rows[0].versao as string;
  const p = await db.query(`SELECT modulo, mensalidade_centavos FROM paxmkt_precos WHERE versao=$1`, [versao]);
  const d = await db.query(`SELECT percentual FROM paxmkt_descontos WHERE versao=$1 AND min_modulos <= $2 ORDER BY min_modulos DESC LIMIT 1`, [versao, Math.max(cobrados.length, 1)]);
  const bruto = p.rows.filter((r) => cobrados.includes(r.modulo)).reduce((s, r) => s + Number(r.mensalidade_centavos), 0);
  const pct = cobrados.length ? Number(d.rows[0]?.percentual ?? 0) : 0;
  const reais = Math.round((bruto / 100) * (1 - pct / 100)); // arredonda ao real inteiro, como o frontend
  return { versaoPrecos: versao, subscription: { modules: cobrados, monthly: reais, invoices: [] as unknown[] } };
}

/** Catalogo de fontes. Nenhum conector e simulado: sem credencial homologada, tudo permanece "desconectada". */
export const FONTES = [
  { id: "google-ads", name: "Google Ads", scope: "traffic", purpose: "Investimento, cliques e conversões das campanhas de pesquisa" },
  { id: "meta-ads", name: "Meta Ads", scope: "traffic", purpose: "Campanhas no Instagram e no Facebook" },
  { id: "paginas", name: "Páginas de captura", scope: "lead", purpose: "Visitas, formulários enviados e origem de cada contato" },
  { id: "whatsapp", name: "WhatsApp Business", scope: "crm", purpose: "Conversas e primeiro atendimento" },
  { id: "instagram", name: "Instagram", scope: "brand", purpose: "Publicação e desempenho das peças aprovadas" },
  { id: "search-console", name: "Google Search Console", scope: "presenca", purpose: "Buscas e posições do site no Google" },
  { id: "perfil-google", name: "Perfil da Empresa no Google", scope: "presenca", purpose: "Ligações, rotas e avaliações do perfil" },
].map((f) => ({ ...f, state: "desconectada" as const }));

const CATEGORIA: Record<string, string> = {
  clinica_medica: "medicina", odontologia: "odontologia", fisioterapia_pilates: "fisioterapia", personal: "educacao_fisica",
  nutricao: "nutricao", estetica: "estetica", outra: "outras",
};
export const categoriaV1 = (slug: string | null | undefined) => (slug && CATEGORIA[slug]) || "outras";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const desdeV1 = (d: Date | null) => (d ? `${MESES[d.getUTCMonth()]}/${d.getUTCFullYear()}` : "");
