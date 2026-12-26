// PAXODONTO · ETAPA 3 · RÉGUA NO DENTE REAL. Liga a ponte da 2B (medirEncaixe, NÃO alterada) ao dente separado do STL real do Dr. Caio.
// Dente = triângulos separados do STL real. Lente = casca construída pelo sistema com a RECEITA gravada (sem receita, sem lente: NÃO MEDIDO).
// Verdades que este arquivo declara no resultado, não esconde:
//  1) a face interna da lente é cópia da face labial do dente (construirLente): a FOLGA medida é ~0 POR CONSTRUÇÃO, não prova de encaixe clínico;
//  2) a coroa escaneada é malha ABERTA (sem base): a ponte roda com permitirDenteAberto e o sinal da distância não é verificável;
//  3) a fronteira (BORDA) viria das fotos, mas as fotos não estão registradas no STL (não existe correspondência foto->3D): sem fronteira, BORDA = NAO_MEDIDO;
//  4) os valores de aprovação abaixo são VALORES DE TESTE da 2B, não tolerância clínica.
import { medirEncaixe, type ParametrosPonte, type ResultadoPonte, type NomeMedidor } from "../ponte-malha-regua-odonto/ponte";
import { construirLente, type Receita, type Regiao } from "../src/lib/odonto-ia/lente-real";

type V3 = [number, number, number]; type Tri = [V3, V3, V3];
export const PARAMETROS_DE_TESTE_2B: ParametrosPonte = {
  regua: { folga: { minMm: 0.02, maxMm: 0.08, areaForaToleradaPct: 0 }, entrada: { coneMinGraus: 6, areaRetentivaToleradaPct: 0 }, bercoLimiteRelativo: 1e-3, bercoLivresTolerados: 1, bordaDesvioMaxMm: 0.1 },
  malha: { incertezaBaseMm: 0.005, subdivisoes: 2, passoAmostraMaxMm: 0.5, coberturaMm: 0.2, contatoMm: 0.1, alinhamentoMaxMm: 0.5, escalaMinMm: 2, escalaMaxMm: 200, passoBordaMm: 0.1, permitirDenteAberto: true, toleranciaRigida: 1e-6, amostrasMax: 100_000, paresMax: 5e9 },
};
const CH = 1e5;
/** Soldagem de vértices por coordenada; NÃO remove triângulo (os índices da lista de entrada continuam valendo para a face interna). */
export function malhaDeTriangulos(tris: Tri[]): { vertices: Float64Array; triangulos: Uint32Array } {
  const idx = new Map<string, number>(), v: number[] = [], t: number[] = [];
  for (const tr of tris) for (const p of tr) { const k = `${Math.round(p[0] * CH)},${Math.round(p[1] * CH)},${Math.round(p[2] * CH)}`; let i = idx.get(k); if (i === undefined) { i = v.length / 3; idx.set(k, i); v.push(p[0], p[1], p[2]); } t.push(i); }
  return { vertices: Float64Array.from(v), triangulos: Uint32Array.from(t) };
}
export interface MedidorReal { nome: NomeMedidor; status: string; motivo: string; numero: string | null }
export interface ReguaDenteReal { id: string; temLente: boolean; status: string; motivoGeral: string | null; medidores: MedidorReal[]; declaracoes: string[]; ponte: ResultadoPonte | null }
const nf = (x: number | null | undefined, c = 3) => (typeof x === "number" && Number.isFinite(x) ? (Math.abs(x) < 0.5 * 10 ** -c ? 0 : x).toLocaleString("pt-BR", { maximumFractionDigits: c }) : null);
const NOMES: NomeMedidor[] = ["FOLGA", "ENTRADA", "BERCO", "BORDA"];
const DECLARACOES = [
  "A face interna da lente é cópia da face labial do dente: a folga medida é próxima de zero por construção, não prova encaixe clínico.",
  "A coroa escaneada é malha aberta: a ponte rodou com permitirDenteAberto e o sinal da distância não é verificável.",
  "A fronteira viria das fotos, mas as fotos não estão registradas no STL (não existe correspondência foto para 3D): sem fronteira, BORDA = NAO_MEDIDO.",
  "Valores de aprovação são valores de teste da etapa 2B, não tolerância clínica.",
];
export function medirDenteReal(id: string, regiao: Regiao, receita: Receita | null, shaDente: string, parametros: ParametrosPonte = PARAMETROS_DE_TESTE_2B): ReguaDenteReal {
  if (!receita) return { id, temLente: false, status: "NAO_MEDIDO", motivoGeral: "sem receita de espessura gravada para este dente: a lente não pode ser montada e nada foi inventado", medidores: NOMES.map((nome) => ({ nome, status: "NAO_MEDIDO", motivo: "sem_lente_sem_receita", numero: null })), declaracoes: DECLARACOES, ponte: null };
  const lente = construirLente(regiao, receita, `regua ${id}`), d = malhaDeTriangulos(regiao.tris), l = malhaDeTriangulos(lente.casca);
  const faceInterna = Array.from({ length: lente.interna.length }, (_, k) => lente.externa.length + k);
  const r = medirEncaixe({
    dente: { vertices: d.vertices, triangulos: d.triangulos, unidade: "mm", versao: { id: `dente-${id}`, sha256: undefined } },
    lente: { vertices: l.vertices, triangulos: l.triangulos, unidade: "mm", versao: { id: `lente-${id}` }, faceInterna },
    fronteira: null, parametros,
  });
  void shaDente;
  const numero = (n: NomeMedidor): string | null => {
    const m = r.medidores[n].laudo as unknown as Record<string, unknown> | null; if (!m) return null;
    if (n === "FOLGA") return `mediana ${nf(m.p50Mm as number)} mm, mínima ${nf(m.minMm as number)} mm, máxima ${nf(m.maxMm as number)} mm, ${nf(m.areaNaFaixaPct as number, 1)}% da área na faixa de teste`;
    if (n === "ENTRADA") return `cone de ${nf(m.aberturaConeGraus as number, 1)} graus, área retentiva ${nf(m.areaRetentivaPct as number, 1)}%`;
    if (n === "BERCO") return `${nf(m.direcoesLivres as number, 0)} direção(ões) livre(s)`;
    return `desvio pior ${nf(m.piorMm as number)} mm`;
  };
  return { id, temLente: true, status: r.status, motivoGeral: r.motivoGeral, medidores: NOMES.map((nome) => ({ nome, status: r.medidores[nome].status, motivo: r.medidores[nome].motivo, numero: numero(nome) })), declaracoes: DECLARACOES, ponte: r };
}
