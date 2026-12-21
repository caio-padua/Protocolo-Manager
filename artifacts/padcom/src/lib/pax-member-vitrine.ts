// PAX MEMBER > recomendações, vitrine e nota: tipos da resposta do servidor e funções puras (sem tela, testáveis).
import { normalizar, type DiretorioDto } from "./pax-member-diretorio";

export interface NotaDto { total: number; geral: number | null; atendimento: number | null; qualidade: number | null; distribuicao: [number, number, number, number, number] }
export interface RecomendacaoDto {
  empresaId: number; nome: string; cidade: string | null; estado: string | null; regiao: string | null;
  categorias: { slug: string; nome: string }[]; especialidades: string[]; chamada: string; diferencial: string; nota: NotaDto;
}
export interface FacetasDto {
  categorias: { slug: string; nome: string }[]; especialidades: string[]; regioes: string[]; estados: { uf: string; nome: string }[]; cidades: string[];
}
export interface RecomendacoesDto { total: number; facetas: FacetasDto; recomendacoes: RecomendacaoDto[] }
export interface VitrineTelaDto {
  empresaId: number; nome: string; cidade: string | null; estado: string | null; regiao: string | null;
  categorias: { slug: string; nome: string }[]; especialidades: string[];
  chamada: string; diferencial: string; sobre: string; destaques: string[]; nota: NotaDto;
  avaliacoes: { em: string; atendimento: number; qualidade: number; comentario: string }[]; souCliente: boolean;
}
export interface AvaliacaoEntrada { atendimento: number; qualidade: number; comentario: string }
export interface AvaliacaoTitularDto { empresaId: number; clinica: string; podeAvaliar: boolean; minha: AvaliacaoEntrada | null; nota: NotaDto }
export interface PedidoClinicaDto {
  id: number; empresaId: number; clinica: string; cidade: string | null; estado: string | null; categorias: string[]; finalidade: string; criadoEm: string; expiraEm: string;
}

/** Evento de janela: aceitar um pedido avisa o painel de clínicas para recarregar sozinho. */
export const EVENTO_VINCULO_MUDOU = "pax-member:vinculo-mudou";

// ------------------------------------------------------------------ filtros das recomendações
export interface Filtros { categoria: string; especialidade: string; regiao: string; estado: string; cidade: string }
export const FILTROS_VAZIOS: Filtros = { categoria: "", especialidade: "", regiao: "", estado: "", cidade: "" };
export type ChaveFiltro = keyof Filtros;

const igual = (a: string | null | undefined, b: string): boolean => a != null && normalizar(a) === normalizar(b);

function passa(r: RecomendacaoDto, f: Filtros, ignorar?: ChaveFiltro): boolean {
  return (ignorar === "categoria" || !f.categoria || r.categorias.some((c) => c.slug === f.categoria))
    && (ignorar === "especialidade" || !f.especialidade || r.especialidades.some((e) => igual(e, f.especialidade)))
    && (ignorar === "regiao" || !f.regiao || igual(r.regiao, f.regiao))
    && (ignorar === "estado" || !f.estado || igual(r.estado, f.estado))
    && (ignorar === "cidade" || !f.cidade || igual(r.cidade, f.cidade));
}

/** Filtros combináveis (E), sem acento e sem diferença de maiúscula. Mesma regra do servidor. A ordem do servidor é preservada. */
export const filtrarRecomendacoes = (lista: RecomendacaoDto[], f: Filtros): RecomendacaoDto[] => lista.filter((r) => passa(r, f));

export const filtrosAtivos = (f: Filtros): number => Object.values(f).filter((v) => v.trim() !== "").length;

/** Texto de consulta para a API (só filtros preenchidos). */
export function consultaDosFiltros(f: Filtros): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v.trim()) p.set(k, v.trim());
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Opções de cada filtro dadas as OUTRAS escolhas: nenhuma opção oferecida leva a uma lista vazia. */
export function opcoesDisponiveis(lista: RecomendacaoDto[], f: Filtros): FacetasDto {
  const de = (ignorar: ChaveFiltro) => lista.filter((r) => passa(r, f, ignorar));
  const cats = new Map<string, string>(); for (const r of de("categoria")) for (const c of r.categorias) cats.set(c.slug, c.nome);
  const esp = new Map<string, string>(); for (const r of de("especialidade")) for (const e of r.especialidades) if (!esp.has(normalizar(e))) esp.set(normalizar(e), e);
  const reg = new Map<string, string>(); for (const r of de("regiao")) if (r.regiao && !reg.has(normalizar(r.regiao))) reg.set(normalizar(r.regiao), r.regiao);
  const uf = new Set<string>(); for (const r of de("estado")) if (r.estado?.trim()) uf.add(r.estado.trim().toUpperCase());
  const cid = new Map<string, string>(); for (const r of de("cidade")) if (r.cidade?.trim() && !cid.has(normalizar(r.cidade))) cid.set(normalizar(r.cidade), r.cidade.trim());
  const ord = (a: string, b: string) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });
  return {
    categorias: [...cats].map(([slug, nome]) => ({ slug, nome })).sort((a, b) => ord(a.nome, b.nome)),
    especialidades: [...esp.values()].sort(ord), regioes: [...reg.values()].sort(ord),
    estados: [...uf].map((u) => ({ uf: u, nome: u })).sort((a, b) => ord(a.uf, b.uf)), cidades: [...cid.values()].sort(ord),
  };
}

/**
 * Depois que a lista muda (ex.: aceitar um pedido tira uma clínica das recomendações), um filtro cuja opção sumiu é solto,
 * do mais específico (cidade) ao mais amplo. Sem isso o seletor voltaria a mostrar "Todas" enquanto a lista ficaria vazia.
 */
export function limparFiltrosOrfaos(lista: RecomendacaoDto[], f: Filtros): Filtros {
  let atual = f;
  for (let i = 0; i < 5; i++) {
    const op = opcoesDisponiveis(lista, atual);
    const orfao = (["cidade", "estado", "regiao", "especialidade", "categoria"] as const).find((k) => {
      const v = atual[k]; if (!v) return false;
      if (k === "categoria") return !op.categorias.some((c) => c.slug === v);
      if (k === "estado") return !op.estados.some((e) => e.uf === v);
      const opcoes = k === "cidade" ? op.cidades : k === "regiao" ? op.regioes : op.especialidades;
      return !opcoes.some((o) => igual(o, v));
    });
    if (!orfao) return atual;
    atual = { ...atual, [orfao]: "" };
  }
  return atual;
}

/** Nome do estado por sigla, tirado das facetas do servidor (que vêm do cadastro de estados do banco). */
export const nomeDoEstado = (facetas: FacetasDto, uf: string): string => facetas.estados.find((e) => e.uf === uf.toUpperCase())?.nome ?? uf;

// ------------------------------------------------------------------ nota
/** Sem avaliação = sem nota: mostra texto, nunca zero. Vírgula decimal. */
export function notaTexto(n: number | null | undefined): string {
  return typeof n === "number" && Number.isFinite(n) ? n.toFixed(1).replace(".", ",") : "Sem avaliações";
}
/** Estrelas cheias (0 a 5): arredonda para a mais próxima; sem nota = 0. */
export const estrelasCheias = (n: number | null | undefined): number => (typeof n === "number" && Number.isFinite(n) ? Math.min(5, Math.max(0, Math.round(n))) : 0);
export const temNota = (n: NotaDto): boolean => n.total > 0 && n.geral !== null;
/** Largura (0 a 100) de cada barra da distribuição; sem avaliação = tudo zero. */
export function barrasDistribuicao(n: NotaDto): { estrelas: number; quantidade: number; percentual: number }[] {
  const maior = Math.max(0, ...n.distribuicao);
  return [5, 4, 3, 2, 1].map((e) => ({ estrelas: e, quantidade: n.distribuicao[e - 1] ?? 0, percentual: maior > 0 ? Math.round(((n.distribuicao[e - 1] ?? 0) / maior) * 100) : 0 }));
}
export const COMENTARIO_MAX = 500;
/** A avaliação só pode ser enviada com as duas notas de 1 a 5 e comentário dentro do limite. */
export function avaliacaoValida(a: { atendimento: number; qualidade: number; comentario: string }): boolean {
  const ok = (v: number) => Number.isInteger(v) && v >= 1 && v <= 5;
  return ok(a.atendimento) && ok(a.qualidade) && a.comentario.length <= COMENTARIO_MAX;
}

// ------------------------------------------------------------------ "onde sou cliente" por categoria e especialidade
export interface MinhaNaCategoria { empresaId: number; nome: string; cidade: string | null; estado: string | null; especialidades: string[]; origens: string[] }
export interface GrupoMinhas { categoria: string; slug: string; clinicas: MinhaNaCategoria[] }

/** Clínicas onde sou cliente agrupadas por categoria (ordem do servidor). Clínica de duas categorias aparece em cada uma, com as especialidades daquela categoria. */
export function minhasPorCategoria(d: DiretorioDto): GrupoMinhas[] {
  const grupos: GrupoMinhas[] = [];
  for (const cat of d.categorias) {
    const clinicas = cat.lista.filter((c) => c.souCliente).map((c) => ({
      empresaId: c.empresaId, nome: c.nome, cidade: c.cidade, estado: c.estado, especialidades: c.especialidades, origens: c.origens.map((o) => o.rotulo),
    }));
    if (clinicas.length) grupos.push({ categoria: cat.nome, slug: cat.slug, clinicas });
  }
  return grupos;
}

// ------------------------------------------------------------------ edição da vitrine (aba do cadastro da empresa)
/** Limites iguais aos do servidor (que é quem manda): a tela só avisa antes. */
export const LIMITES_VITRINE = { chamada: 120, diferencial: 600, sobre: 2000, destaques: 6, destaque: 80 } as const;
export interface VitrineAdminDto {
  empresaId: number; clinica: string; moduloAtivo: boolean; moduloAtivadoEm: string | null; publicada: boolean;
  chamada: string; diferencial: string; sobre: string; destaques: string[]; nota: NotaDto; podeAlterarModulo: boolean;
}

/** Um destaque por linha; linhas em branco são ignoradas. */
export const destaquesDoTexto = (t: string): string[] => t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Erros que impedem salvar (a tela mostra antes de enviar). Lista vazia = pode salvar. */
export function errosDaVitrine(v: { chamada: string; diferencial: string; sobre: string; destaquesTexto: string; publicada: boolean }): string[] {
  const e: string[] = []; const d = destaquesDoTexto(v.destaquesTexto);
  if (v.chamada.trim().length > LIMITES_VITRINE.chamada) e.push(`A chamada pode ter até ${LIMITES_VITRINE.chamada} caracteres.`);
  if (v.diferencial.trim().length > LIMITES_VITRINE.diferencial) e.push(`O diferencial pode ter até ${LIMITES_VITRINE.diferencial} caracteres.`);
  if (v.sobre.trim().length > LIMITES_VITRINE.sobre) e.push(`O texto "Sobre" pode ter até ${LIMITES_VITRINE.sobre} caracteres.`);
  if (d.length > LIMITES_VITRINE.destaques) e.push(`No máximo ${LIMITES_VITRINE.destaques} destaques.`);
  if (d.some((x) => x.length > LIMITES_VITRINE.destaque)) e.push(`Cada destaque pode ter até ${LIMITES_VITRINE.destaque} caracteres.`);
  if (v.publicada && (!v.chamada.trim() || !v.diferencial.trim())) e.push("Preencha a chamada e o diferencial para publicar a vitrine.");
  return e;
}

/** O que falta para a clínica aparecer nas recomendações dos clientes. Vazio = já aparece. */
export function pendenciasDeExibicao(v: { moduloAtivo: boolean; publicada: boolean; chamada: string; diferencial: string }): string[] {
  const p: string[] = [];
  if (!v.moduloAtivo) p.push("O módulo ainda não foi ligado pelo titular da plataforma.");
  if (!v.publicada) p.push("A vitrine está como rascunho (não publicada).");
  if (!v.chamada.trim()) p.push("Falta a chamada.");
  if (!v.diferencial.trim()) p.push("Falta o diferencial.");
  return p;
}

export interface PedidoRecepcaoDto { id: number; estado: string; primeiroNome: string; cpfMascarado: string; criadoEm: string; expiraEm: string; decididoEm: string | null }
export const ROTULO_PEDIDO: Record<string, string> = { pendente: "Aguardando o titular", aceito: "Aceito pelo titular", recusado: "Recusado pelo titular", cancelado: "Cancelado pela clínica", expirado: "Venceu sem resposta" };
