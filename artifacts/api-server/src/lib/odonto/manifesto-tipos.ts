// PX-ODONTO-08 (E1 + R3): tipos e constantes do manifesto, compartilhados entre o núcleo (manifesto.ts) e as conferências do perfil EXP (manifesto-exp.ts).
// Nada aqui lê banco nem arquivo.
import { sha256Hex } from "./odonto-servico";
import type { PapelIA } from "../odonto-ia/contratos";
import type { MedidaMargem } from "./espessura-stl";
import type { DesvioMedido } from "./distancia-superficies";
import type { EstadoGlb } from "./glb-leitura";

export const SLOTS_STL = ["stl1", "stl2", "stl3", "stl4"] as const;
export const SLOTS_GLB_LEGADO = ["glb1", "glb2"] as const;
export const SLOTS_GLB = ["glb1", "glb2", "glb3", "glb4"] as const;
/** Perfis autorizados. LEGADO = 4 STL + 2 GLB (E1, semântica e selo preservados). EXP = 4 STL + 4 GLB. A lista de cada perfil é FECHADA: nem sobra nem falta posição. */
export const perfis = {
  legado: [...SLOTS_STL, "glb1", "glb2"],
  exp: [...SLOTS_STL, "glb1", "glb2", "glb3", "glb4"],
} as const;
export type PerfilChave = keyof typeof perfis;
export const PERFIS_CHAVES = Object.keys(perfis) as PerfilChave[];
/** Todas as posições que existem em algum perfil. Use `perfis[perfil]` para saber as do manifesto em curso. */
export const SLOTS = perfis.legado; // compatível com o E1: seis posições
export const SLOTS_TODOS = perfis.exp;
export type SlotChave = (typeof perfis.exp)[number];
export const CONTRATO_VERSAO: Readonly<Record<PerfilChave, number>> = { legado: 1, exp: 2 };
/** GLB -> STL de origem exigido no perfil EXP (um GLB por finalidade; exame vinculado a qualquer STL não basta). */
export const PAI_DO_GLB: Readonly<Record<(typeof SLOTS_GLB)[number], (typeof SLOTS_STL)[number]>> = { glb1: "stl1", glb2: "stl2", glb3: "stl3", glb4: "stl4" };
export const ROTULO_SLOT: Readonly<Record<SlotChave, string>> = {
  stl1: "STL1 original da arcada", stl2: "STL2 superfícies de estudo", stl3: "STL3 projeto individual do dente", stl4: "STL4 peça de estudo e fabricação",
  glb1: "GLB1 cockpit leve da arcada", glb2: "GLB2 plano de tratamento em camadas (prévia visual)",
  glb3: "GLB3 projeto, margens, contatos e implantes (inspeção)", glb4: "GLB4 apresentação antes e depois (prévia visual)",
};
/** Rótulo do GLB2 no perfil EXP: superfícies do STL2. O rótulo do legado fica em ROTULO_SLOT (E1). */
export const ROTULO_GLB2_EXP = "GLB2 superfícies de estudo por dente, gengiva, cervical, papila e incerteza (prévia visual)";

export const PARAMETROS = ["tolerancia_escala_mm", "tolerancia_posicao_mm", "tolerancia_arcada_mm", "tolerancia_glb_mm", "dimensao_maior_eixo_minima_mm", "dimensao_maior_eixo_maxima_mm",
  "volume_minimo_mm3", "margem_lente_minima_mm", "margem_grade_amostras", "margem_amostras_minimas", "glb_unidade_para_mm", "glb2_camadas_minimas", "aceita_duble_homologacao"] as const;
/** Parâmetros do R3. Opcionais no perfil legado (banco sem a migração do R3 continua lendo como no E1); obrigatórios no perfil EXP. */
export const PARAMETROS_R3 = ["perfil_exp_habilitado", "glb_recusar_invalido_no_envio", "glb_max_bytes", "glb_max_json_bytes", "glb_max_nos", "glb_max_acessores", "glb_max_vertices",
  "superficie_amostras_max", "superficie_triangulos_max", "superficie_celulas_mapa", "tolerancia_superficie_glb1_mm", "tolerancia_superficie_glb2_mm",
  "tolerancia_cobertura_glb3_mm", "tolerancia_cobertura_glb4_mm", "glb3_excesso_max_mm", "glb4_excesso_max_mm"] as const;
export type Params = Record<(typeof PARAMETROS)[number], number> & Partial<Record<(typeof PARAMETROS_R3)[number], number>>;

export type V3 = [number, number, number];
export const inteiroPos = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
export const fdiOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 11 && v <= 85;
export const fmt = (n: number) => n.toFixed(3).replace(".", ",");

/** JSON com chaves em ordem: a mesma coisa sempre gera os mesmos bytes (e portanto o mesmo hash). */
export function jsonCanonico(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(jsonCanonico).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${jsonCanonico(o[k])}`).join(",")}}`;
}
export const hashDe = (v: unknown): string => sha256Hex(Buffer.from(jsonCanonico(v), "utf8"));

export interface SlotLido {
  chave: SlotChave; id: number; exameId: number | null; nome: string | null; sha256Registrado: string | null; sha256: string | null; bytes: number | null; erro: "nao_encontrado" | "indisponivel" | null;
  tipo: "stl" | "glb"; valido: boolean; motivo: string | null;
  triangulos?: number; caixaMm?: { min: V3; max: V3 }; dimensoesMm?: V3; volumeMm3?: number;
  camadas?: string[]; camadasReais?: number; caixaGlbMm?: { min: V3; max: V3 } | null; temTransformacao?: boolean; estadoGlb?: EstadoGlb; margem?: MedidaMargem;
  /** Só GLB: finalidade e hash do STL de origem gravados pelo servidor no envio (nulos no GLB do E1). */
  finalidade?: string | null; origemSha256?: string | null;
  /** PX-E1-24G: papéis das camadas declarados no envio autenticado (nulos = não declarados). */
  camadasPapeis?: Array<{ malha: number; papel: string }> | null;
  /** PX-E1-24G: triângulos de cada camada real (milímetros), por índice de malha. Só perfil EXP; nunca vão para o banco. */
  malhasTri?: Array<{ malha: number; tri: Float64Array }>;
  /** PX-E1-24G: camada(s) que entram na medição de superfície; no glb4 com papéis declarados, SÓ a peça (a caixa de contexto fica de fora). */
  camadaMedida?: "todas" | "peca";
  /** Só perfil EXP: triângulos reais (em milímetros) para comparar superfícies. Nunca vão para o banco. */
  tri?: Float64Array;
  superficie?: DesvioMedido | { medido: false; motivo: string };
}
export type PapelLido = { estado: "ausente" } | {
  estado: "presente"; saidaSha256: string; gravadoSha256: string; provedor: string; duble: boolean; fdis: number[];
  entradaSha256: string | null; contratoVersao: number | null; modelo: string | null; origemSha256: string | null;
};
export type PecaLida = { estado: "sem_ordem" } | { estado: "ordem_ambigua"; casos: number } | { estado: "fora_da_ordem"; fdisDaOrdem: number[] }
  | { estado: "na_ordem"; casoId: number; versao: number; sha256: string; laboratorioEmpresaId: number; vinculoAtivo: boolean };
export interface Entrada { perfil: PerfilChave; clientId: number; ordemRef: string; fdi: number; slots: Partial<Record<SlotChave, number>> }
export interface Estado extends Entrada { lidos: Partial<Record<SlotChave, SlotLido>>; papeis: Record<PapelIA, PapelLido>; peca: PecaLida; params: Params;
  /** PX-E1-24H: revalidação do vínculo proposta da IA 2 -> peça reaberta -> medidas (só perfil EXP, só com rodada consolidada). */
  vinculoPeca?: { estado: "sem_rodada" } | { estado: "ok" | "falha"; detalhe: string; resumoSha256: string | null; fdi?: number; rodadaId?: number; revisao?: number; pecas?: Array<{ fdi: number; origem: "receita" | "baseline"; stl4Sha256: string; glb4Sha256: string }> } }
export interface Verificacao { codigo: string; ok: boolean | null; detalhe: string }
