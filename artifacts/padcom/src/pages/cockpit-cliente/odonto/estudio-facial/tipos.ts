import type { Object3D } from "three";
import type { EspecialidadeFacial } from "@/lib/categoria-contexto";

export type Vista = "frente" | "perfil_dir" | "perfil_esq";
export const VISTAS: ReadonlyArray<{ id: Vista; rotulo: string; lado: string }> = [
  { id: "frente", rotulo: "Frente", lado: "Frontal" },
  { id: "perfil_dir", rotulo: "Perfil direito 90°", lado: "Direito" },
  { id: "perfil_esq", rotulo: "Perfil esquerdo 90°", lado: "Esquerdo" },
];
export const rotuloVista = (v: Vista) => VISTAS.find((x) => x.id === v)!.rotulo;

export type Conteudo = "vazio" | "antes" | "cenario" | "depois" | "face3d" | "referencia" | "exame" | "implante";
export interface ConteudoDef { id: Conteudo; rotulo: string }
const BASE: ConteudoDef[] = [
  { id: "antes", rotulo: "Antes real" }, { id: "cenario", rotulo: "Cenário visual" }, { id: "depois", rotulo: "Depois real" },
  { id: "face3d", rotulo: "Face 3D" }, { id: "referencia", rotulo: "Foto ou vídeo de referência" },
];
export const conteudosDe = (esp: EspecialidadeFacial): ConteudoDef[] =>
  [...BASE, ...(esp === "bucomaxilo" ? [{ id: "exame" as const, rotulo: "Exame importado" }, { id: "implante" as const, rotulo: "Camada de implante" }] : []),
    { id: "vazio", rotulo: "Deixar o painel vazio" }];

export interface Midia { id?: number; nome: string; url: string; tipo: "imagem" | "video"; data: string; origem: string }
export type FotosPorVista = Partial<Record<Vista, Midia>>;
export interface Modelo3d { id?: number; nome: string; objeto: Object3D; formato: string; triangulos: number; origem: "cliente" | "demonstracao"; detalhe?: string }

export interface ConfigPainel { ativo: boolean; conteudo: Conteudo; vista: Vista; zoom: number; reinicio: number }
export interface Implante { opacidade: number; modo: "ambos" | "face" | "implante"; lateralidade: "nao_informada" | "direita" | "esquerda" | "bilateral" }

export interface EstadoEstudio {
  antes: FotosPorVista; depois: FotosPorVista; cenario: FotosPorVista; exame: FotosPorVista;
  referencia: Midia | null;
  modelo: Modelo3d | null; demo: Modelo3d | null; camadaImplante: Modelo3d | null;
  implante: Implante;
  paineis: ConfigPainel[]; vincular: boolean; expandido: number | null;
  regioes: string[];
}
export const REGIOES_HOF = ["Lábios", "Malar", "Têmporas", "Queixo", "Nariz"] as const;
