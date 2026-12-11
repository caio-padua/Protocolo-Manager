// ============================================================================
// GOVERNANCA — Fonte unica de permissoes por papel (Quem pode o que).
//
// Um so lugar define: os PAPEIS (colunas), as FERRAMENTAS agrupadas (linhas),
// os DEFAULTS plausiveis e os helpers de leitura. O front (tela da matriz + o
// menu que obedece) e o back (rotas de settings) importam daqui — sem copia.
//
// Papel = coluna `category` da tabela `professionals`. O proprietário global
// (isPlatformOwner)
// nunca e uma coluna editavel: ele ve e faz tudo, e e o unico que altera a
// matriz. Ferramentas com `soCeo` sao reservadas ao CEO (cadeado, nunca chave).
// ============================================================================

export type PapelId =
  | "medico"
  | "enfermagem"
  | "recepcao"
  | "administrativo"
  | "financeiro";

export interface Papel {
  id: PapelId;
  nome: string;
}

// As colunas da matriz. O CEO nao entra aqui (e o dono, nao um papel comum).
export const PAPEIS: Papel[] = [
  { id: "medico", nome: "Médico" },
  { id: "enfermagem", nome: "Enfermagem" },
  { id: "recepcao", nome: "Recepção" },
  { id: "administrativo", nome: "Administrativo" },
  { id: "financeiro", nome: "Financeiro" },
];

export interface Ferramenta {
  id: string;
  nome: string;
  /** reservada ao CEO: renderiza cadeado no lugar da chave, sempre bloqueada */
  soCeo?: boolean;
  /** rota da tela desta ferramenta (usada pelo menu que obedece a matriz) */
  href?: string;
}

export interface GrupoFerramentas {
  grupo: string;
  itens: Ferramenta[];
}

// As linhas da matriz, agrupadas. Os `id` sao estaveis e batem com as telas.
export const GRUPOS: GrupoFerramentas[] = [
  {
    grupo: "Exames",
    itens: [
      { id: "exames_importar", nome: "Importar Exames" },
      { id: "exames_triagem", nome: "Sala de Triagem" },
      { id: "exames_config", nome: "Configuração de Exames", soCeo: true, href: "/cadastros/config-exames" },
      { id: "exames_faixas", nome: "Curadoria de Faixas / Console" },
      { id: "exames_mesa", nome: "Mesa de Validação (C1/C2)" },
    ],
  },
  {
    grupo: "Documentos",
    itens: [
      { id: "prescricao", nome: "Prescrição" },
      { id: "pedido_exames", nome: "Pedido de exames" },
      { id: "aprovacoes_clinicas", nome: "Fila de aprovações clínicas", href: "/cadastros/governanca/aprovacoes" },
      { id: "atestado", nome: "Atestado" },
      { id: "encaminhamento", nome: "Encaminhamento" },
      { id: "laudo_saude", nome: "Laudo · Estado de Saúde" },
      { id: "laudo_inss", nome: "Laudo · Afastamento INSS" },
      { id: "laudo_insumo", nome: "Laudo · Requisição de Insumo" },
    ],
  },
  {
    grupo: "Clínico",
    itens: [
      { id: "protocolo", nome: "Lançar Protocolo" },
      { id: "ras", nome: "RAS / Aplicação" },
      { id: "anamnese", nome: "Anamnese" },
      { id: "agenda", nome: "Agenda" },
      { id: "agenda_gerenciamento", nome: "Agenda Gerenciamento (Pit Stop: confirmar e enviar ao Google)" },
      { id: "agenda_encaixe_interno", nome: "Agenda · Encaixe rápido interno (antecedência curta, sem liberação em cadeia)" },
    ],
  },
  {
    grupo: "Gestão",
    itens: [
      { id: "financeiro", nome: "Financeiro" },
      { id: "politica_comercial", nome: "Política comercial (descontos, parcelas e balizadores)" },
      { id: "aprovar_excecao", nome: "Aprovar exceção comercial (gerente financeiro)" },
      { id: "estoque", nome: "Estoque" },
      { id: "corpo_clinico", nome: "Corpo Clínico" },
      { id: "documentos_profissionais", nome: "Documentos dos profissionais (enviar e ver)" },
      { id: "gerenciar_liberacoes_clinicas", nome: "Gerenciar liberações clínicas" },
      { id: "governanca", nome: "Governança", soCeo: true, href: "/cadastros/governanca" },
    ],
  },
];

/** Matriz de permissoes: { [ferramentaId]: { [papelId]: boolean } }. */
export type Matriz = Record<string, Record<string, boolean>>;

// Papeis liberados por padrao em cada ferramenta (tabela de defaults da spec).
// Ferramentas soCeo ficam OFF para todos (o CEO passa por fora da matriz).
const DEFAULT_ON: Record<string, PapelId[]> = {
  // A matriz define a função; a concessão individual por unidade ainda é exigida.
  prescricao: ["medico", "enfermagem"],
  pedido_exames: ["medico", "enfermagem"],
  aprovacoes_clinicas: ["medico", "enfermagem"],
  gerenciar_liberacoes_clinicas: ["administrativo"],
  exames_importar: ["medico", "enfermagem", "recepcao"],
  exames_triagem: ["medico", "enfermagem"],
  exames_faixas: ["medico"],
  exames_mesa: ["medico", "enfermagem"],
  atestado: ["medico"],
  encaminhamento: ["medico"],
  laudo_saude: ["medico"],
  laudo_inss: ["medico"],
  laudo_insumo: ["medico"],
  protocolo: ["medico"],
  ras: ["medico", "enfermagem"],
  anamnese: ["medico", "enfermagem"],
  agenda: ["medico", "enfermagem"],
  // Recepção NÃO vem ligada: o CEO a autoriza na matriz (Governança). Vale sempre só na empresa da sessão.
  agenda_gerenciamento: ["medico", "enfermagem"],
  // Encaixe interno marcado pela própria equipe, com antecedência em minutos. Nunca vale para paciente.
  agenda_encaixe_interno: ["medico", "enfermagem", "recepcao"],
  financeiro: ["administrativo", "financeiro"],
  // Política comercial muda preço; aprovar exceção libera desconto fora do padrão. Só o financeiro por padrão.
  politica_comercial: ["administrativo", "financeiro"],
  aprovar_excecao: ["financeiro"],
  estoque: ["enfermagem", "administrativo"],
  corpo_clinico: ["administrativo"],
};

/** Lista achatada de todas as ferramentas (fora dos grupos). */
export function todasFerramentas(): Ferramenta[] {
  return GRUPOS.flatMap((g) => g.itens);
}

/** Matriz padrao completa (semeada no primeiro acesso, nao destrutiva). */
export function permissoesDefault(): Matriz {
  const m: Matriz = {};
  for (const it of todasFerramentas()) {
    m[it.id] = {};
    const on = DEFAULT_ON[it.id] ?? [];
    for (const p of PAPEIS) {
      m[it.id][p.id] = it.soCeo ? false : on.includes(p.id);
    }
  }
  return m;
}

/**
 * Reconcilia uma matriz guardada com o modelo atual: comeca do default e, para
 * cada ferramenta x papel conhecidos, adota o booleano guardado quando existir.
 * Descarta chaves desconhecidas e preenche as que faltarem (robusto a evolucao
 * do catalogo de ferramentas). soCeo permanece sempre falso.
 */
export function normalizeMatriz(stored: unknown): Matriz {
  const base = permissoesDefault();
  if (!stored || typeof stored !== "object") return base;
  const raw = stored as Record<string, unknown>;
  for (const it of todasFerramentas()) {
    if (it.soCeo) continue; // reservada ao CEO: nunca liberavel por papel
    const row = raw[it.id];
    if (!row || typeof row !== "object") continue;
    const rrow = row as Record<string, unknown>;
    for (const p of PAPEIS) {
      if (typeof rrow[p.id] === "boolean") base[it.id][p.id] = rrow[p.id] as boolean;
    }
  }
  return base;
}

/** O papel pode usar a ferramenta? Leitura pura, usada pela tela e pelo menu. */
export function podeUsar(
  m: Matriz | null | undefined,
  ferramentaId: string,
  papelId: string,
): boolean {
  return Boolean(m?.[ferramentaId]?.[papelId]);
}

// ============================================================================
// TETO x REDUCAO (decisao do CEO): o CEO define o TETO (a matriz acima); cada
// empresa so REDUZ telas abaixo do teto. Tela liberada = teto E NAO reduzida.
// Reducoes = { [ferramentaId]: { [papelId]: true } }, onde true = a empresa desligou.
// ============================================================================

export type Reducoes = Record<string, Record<string, boolean>>;

/** Mantem so reducoes conhecidas e verdadeiras; descarta o resto (nunca amplia nada). */
export function normalizeReducoes(stored: unknown): Reducoes {
  const out: Reducoes = {};
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return out;
  const raw = stored as Record<string, unknown>;
  for (const it of todasFerramentas()) {
    const row = raw[it.id];
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const rrow = row as Record<string, unknown>;
    for (const p of PAPEIS) {
      if (rrow[p.id] === true) (out[it.id] ??= {})[p.id] = true;
    }
  }
  return out;
}

/** Matriz que o servidor obedece para uma empresa: teto menos reducoes. Nunca excede o teto. */
export function matrizEfetiva(teto: unknown, reducoes: unknown): Matriz {
  const base = normalizeMatriz(teto);
  const red = normalizeReducoes(reducoes);
  for (const it of todasFerramentas()) {
    for (const p of PAPEIS) {
      if (red[it.id]?.[p.id]) base[it.id][p.id] = false;
    }
  }
  return base;
}

/** Estado de uma celula para a tela: fora do teto, reduzida pela empresa ou liberada. */
export type EstadoCelula = "fora_do_teto" | "reduzida" | "liberada";

export function estadoCelula(teto: Matriz, reducoes: Reducoes, ferramentaId: string, papelId: string): EstadoCelula {
  if (!teto[ferramentaId]?.[papelId]) return "fora_do_teto";
  return reducoes[ferramentaId]?.[papelId] ? "reduzida" : "liberada";
}

// ============================================================================
// VAGAS e PRECO (simulados ate o CEO definir os valores reais). Preco e da VAGA
// do cargo (em centavos inteiros), nao da tela ligada. Vagas sao por empresa.
// ============================================================================

export interface VagasEmpresa { [papelId: string]: number }
export interface PrecosVaga { [papelId: string]: number }

const inteiroNaoNegativo = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= max ? v : null;

/** Mantem so cargos conhecidos com inteiro valido (vagas ate 1000). Valor invalido e descartado. */
export function normalizeVagas(stored: unknown): VagasEmpresa {
  const out: VagasEmpresa = {};
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return out;
  const raw = stored as Record<string, unknown>;
  for (const p of PAPEIS) {
    const n = inteiroNaoNegativo(raw[p.id], 1000);
    if (n !== null) out[p.id] = n;
  }
  return out;
}

/** Precos em centavos inteiros (ate R$ 1.000.000,00 por vaga). */
export function normalizePrecos(stored: unknown): PrecosVaga {
  const out: PrecosVaga = {};
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return out;
  const raw = stored as Record<string, unknown>;
  for (const p of PAPEIS) {
    const n = inteiroNaoNegativo(raw[p.id], 100_000_000);
    if (n !== null) out[p.id] = n;
  }
  return out;
}

export interface ResumoLinha { papelId: string; vagas: number; usadas: number; livres: number; excedente: number; precoCentavos: number; subtotalCentavos: number }

/** Resumo mensal por cargo, em centavos inteiros. Excedente = colaboradores acima das vagas contratadas. */
export function resumoVagas(vagas: VagasEmpresa, precos: PrecosVaga, usadas: Record<string, number>): { linhas: ResumoLinha[]; totalCentavos: number } {
  const linhas = PAPEIS.map((p) => {
    const v = vagas[p.id] ?? 0;
    const u = usadas[p.id] ?? 0;
    const preco = precos[p.id] ?? 0;
    return { papelId: p.id, vagas: v, usadas: u, livres: Math.max(0, v - u), excedente: Math.max(0, u - v), precoCentavos: preco, subtotalCentavos: v * preco };
  });
  return { linhas, totalCentavos: linhas.reduce((a, l) => a + l.subtotalCentavos, 0) };
}
