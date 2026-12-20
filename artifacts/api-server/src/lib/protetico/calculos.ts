// PAX DentalWorks: cálculos puros dos painéis (sem banco, sem relógio). Dinheiro em centavos inteiros; datas civis AAAA-MM-DD.
export interface CasoCalc {
  id: number; clinicaOrigemNome: string | null; etapaOrdem: number; prazo: string | null;
  espessuraMinMm: number | null; /** mínimo cadastrado para o material e a indicação do caso; null = sem limite cadastrado */ limiteEspessuraMm: number | null;
  valorCentavos: number;
}
export interface EstoqueCalc { quantidade: number; minimo: number; maximo: number; custoCentavos: number }
export interface EtapaCalc { ordem: number; rotulo: string }

/** Chave de comparação: sem acento, sem caixa, sem espaço nas pontas (os dois lados passam por aqui). */
export const chaveTexto = (t: string | null | undefined): string => (t ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();

export interface LimiteEspessura { material: string; indicacao: string; minimoMm: number }

/** Mínimo de espessura cadastrado para o material E a indicação do caso. Nunca há valor único para todos: sem linha = null. */
export function limiteDeEspessura(limites: readonly LimiteEspessura[], material: string | null, indicacao: string): number | null {
  const m = chaveTexto(material), i = chaveTexto(indicacao);
  if (!m || !i) return null;
  return limites.find((l) => chaveTexto(l.material) === m && chaveTexto(l.indicacao) === i)?.minimoMm ?? null;
}

export type EstadoEspessura = "sem_medida" | "sem_limite" | "abaixo" | "ok";
export function estadoEspessura(medidaMm: number | null, limiteMm: number | null): EstadoEspessura {
  if (medidaMm === null) return "sem_medida";
  if (limiteMm === null) return "sem_limite";
  return medidaMm < limiteMm ? "abaixo" : "ok";
}
export const espessuraCritica = (medidaMm: number | null, limiteMm: number | null): boolean => estadoEspessura(medidaMm, limiteMm) === "abaixo";

/** Estoque abaixo do mínimo (mínimo 0 = sem controle). */
export const abaixoDoMinimo = (quantidade: number, minimo: number): boolean => minimo > 0 && quantidade < minimo;

/** Reposição: até o máximo; sem máximo definido, até o mínimo. Só quando abaixo do mínimo; nunca negativa. Arredonda em 2 casas. */
export function sugestaoCompra(quantidade: number, minimo: number, maximo: number): number {
  if (!abaixoDoMinimo(quantidade, minimo)) return 0;
  const alvo = maximo > 0 ? Math.max(maximo, minimo) : minimo;
  return Math.max(0, Math.round((alvo - quantidade) * 100) / 100);
}

/** Custo da reposição em centavos inteiros. */
export const custoReposicaoCentavos = (e: EstoqueCalc): number =>
  Math.round(sugestaoCompra(e.quantidade, e.minimo, e.maximo) * e.custoCentavos);

export const ultimaEtapa = (etapas: EtapaCalc[]): number => (etapas.length ? Math.max(...etapas.map((e) => e.ordem)) : 0);

export const emProducao = (c: CasoCalc, ultima: number): boolean => c.etapaOrdem < ultima;
export const atrasado = (c: CasoCalc, ultima: number, hoje: string): boolean => emProducao(c, ultima) && c.prazo !== null && c.prazo < hoje;
export const comAlerta = (c: CasoCalc, ultima: number, hoje: string): boolean => atrasado(c, ultima, hoje) || espessuraCritica(c.espessuraMinMm, c.limiteEspessuraMm);

export function indicadores(casos: CasoCalc[], estoque: EstoqueCalc[], etapas: EtapaCalc[], hoje: string) {
  const ultima = ultimaEtapa(etapas);
  const prod = casos.filter((c) => emProducao(c, ultima));
  return {
    ordensEmProducao: prod.length,
    entregasHoje: casos.filter((c) => c.prazo === hoje).length,
    ordensComAlerta: casos.filter((c) => comAlerta(c, ultima, hoje)).length,
    itensParaRepor: estoque.filter((e) => abaixoDoMinimo(e.quantidade, e.minimo)).length,
    valorEmProducaoCentavos: prod.reduce((s, c) => s + c.valorCentavos, 0),
  };
}

export function agruparClinicas(casos: CasoCalc[], ultima: number) {
  const mapa = new Map<string, { nome: string; ordens: number; emProducao: number; prontas: number; valorCentavos: number }>();
  for (const c of casos) {
    const nome = c.clinicaOrigemNome?.trim() || "Sem clínica informada";
    const g = mapa.get(nome) ?? { nome, ordens: 0, emProducao: 0, prontas: 0, valorCentavos: 0 };
    g.ordens += 1; g.valorCentavos += c.valorCentavos;
    if (emProducao(c, ultima)) g.emProducao += 1; else g.prontas += 1;
    mapa.set(nome, g);
  }
  return [...mapa.values()].sort((a, b) => b.valorCentavos - a.valorCentavos || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function resumoFinanceiro(casos: CasoCalc[], estoque: EstoqueCalc[], etapas: EtapaCalc[]) {
  const ultima = ultimaEtapa(etapas);
  const total = casos.reduce((s, c) => s + c.valorCentavos, 0);
  const prontoParaEnviar = casos.filter((c) => !emProducao(c, ultima)).reduce((s, c) => s + c.valorCentavos, 0);
  return {
    valorTotalCentavos: total,
    valorEmProducaoCentavos: total - prontoParaEnviar,
    valorProntoParaEnviarCentavos: prontoParaEnviar,
    porEtapa: etapas.map((e) => {
      const g = casos.filter((c) => c.etapaOrdem === e.ordem);
      return { ordem: e.ordem, rotulo: e.rotulo, ordens: g.length, valorCentavos: g.reduce((s, c) => s + c.valorCentavos, 0) };
    }),
    custoReposicaoCentavos: estoque.reduce((s, e) => s + custoReposicaoCentavos(e), 0),
  };
}

export type StatusEquipamento = "disponivel" | "em_producao" | "manutencao";
export const STATUS_EQUIPAMENTO: readonly StatusEquipamento[] = ["disponivel", "em_producao", "manutencao"];

/** Entrada de estoque: número finito, > 0, até 100.000, duas casas. */
export function quantidadeEntradaValida(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(",", ".")) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 100000) return null;
  return Math.round(n * 100) / 100;
}

/** Valor do caso em centavos inteiros (>= 0, até R$ 1.000.000,00); ausente = 0. */
export function valorCentavosValido(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return 0;
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 0 && n <= 100_000_000 ? n : null;
}

/** Quantidade de peças da ordem: inteiro de 1 a 99; ausente = 1; qualquer outra coisa é inválida. */
export function quantidadeCasoValida(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return 1;
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN;
  return Number.isSafeInteger(n) && n >= 1 && n <= 99 ? n : null;
}

/** Valor unitário em centavos: só existe quando o total se divide exatamente pela quantidade (nunca arredonda para "fechar" a conta). */
export function valorUnitarioCentavos(totalCentavos: number, quantidade: number): number | null {
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos < 0 || !Number.isSafeInteger(quantidade) || quantidade < 1) return null;
  return totalCentavos % quantidade === 0 ? totalCentavos / quantidade : null;
}
