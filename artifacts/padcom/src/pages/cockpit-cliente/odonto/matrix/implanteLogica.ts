// Lógica pura do IMPLANTE no Estúdio do MATRIX. Cálculo = motor DRESTEVES (assento, ajuste, eixo, catálogo), sem edição.
// Simulação de estudo no navegador: sem osso, nervo ou seio (não há tomografia carregada). Nada é gravado, cobrado ou enviado.
import { BufferGeometry, Matrix4, Quaternion, Vector3 } from "three";
import { catalogFixture } from "@/motor-dresteves/components/odontogram/Implant3D";
import { referenceSeat } from "@/motor-dresteves/components/odontogram/DesignCrown";
import { implantAxisExit } from "@/motor-dresteves/lib/implant-exit";
import { implantSide, type AnatomicalImplantSeat } from "@/motor-dresteves/lib/implant-placement";
import { binaryStl } from "@/motor-dresteves/lib/scan-restorations";
import { fitsMaterial, fitsTooth, implantMaterials, implantTypes, recommendedImplant, type ImplantAdjustment, type PlacedImplant } from "@/motor-dresteves/lib/implants";

export const SEM_AJUSTE: ImplantAdjustment = { xMm: 0, yMm: 0, zMm: 0, tiltXDeg: 0, tiltYDeg: 0 };
export const LIMITES_AJUSTE = { mm: 3, graus: 20 } as const;

export const tiposDoDente = (fdi: number) => implantTypes.filter((t) => fitsTooth(t.id, fdi));
export const materiaisDoTipo = (tipo: string) => implantMaterials.filter((m) => fitsMaterial(m.id, tipo));

/** Implante sugerido pelo motor para a posição do dente. Titânio grau 4, com coroa. */
export function implanteInicial(fdi: number): PlacedImplant {
  return { type: recommendedImplant(fdi), material: "ti4", crown: true, adjustment: SEM_AJUSTE };
}

/** Troca o tipo respeitando o dente e o material (zircônia só em parafuso reto). Nunca devolve combinação que o motor recusa. */
export function trocarTipo(atual: PlacedImplant, fdi: number, tipo: string): PlacedImplant {
  if (!fitsTooth(tipo, fdi)) return atual;
  return { ...atual, type: tipo, material: fitsMaterial(atual.material, tipo) ? atual.material : "ti4" };
}
export function trocarMaterial(atual: PlacedImplant, material: string): PlacedImplant {
  return fitsMaterial(material, atual.type) ? { ...atual, material } : atual;
}
export const ajustar = (atual: PlacedImplant, patch: Partial<ImplantAdjustment>): PlacedImplant => ({ ...atual, adjustment: { ...(atual.adjustment ?? SEM_AJUSTE), ...patch } });
export const temAjuste = (i: PlacedImplant): boolean => Object.values(i.adjustment ?? SEM_AJUSTE).some((v) => v !== 0);

/** Assento no quadro do dente (mm): plataforma 2 mm abaixo da junção, eixo para a coroa; ajuste fino aplicado. */
export const assentoDoImplante = (fdi: number, implante: PlacedImplant): AnatomicalImplantSeat => referenceSeat(fdi, implante);

/** Rotação que leva o eixo local Y do implante ao eixo do assento. */
export const giroDoAssento = (assento: AnatomicalImplantSeat): Quaternion => new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...assento.axis));

/** Distância da plataforma até onde o eixo de acesso sai pela coroa; null se o eixo não cruza a coroa. */
export function saidaDoEixoMm(coroa: BufferGeometry | null, assento: AnatomicalImplantSeat): number | null {
  if (!coroa) return null;
  const saida = implantAxisExit(coroa, assento);
  return saida === null ? null : new Vector3(...saida).distanceTo(new Vector3(...assento.platform));
}

export const formaDoTipo = (tipo: string) => implantTypes.find((t) => t.id === tipo)?.form;

/** STL (mm, quadro da arcada) do corpo do implante. Subperiosteal é montado de peças soltas e não tem STL único: falha explícita. */
export function stlDoImplante(fdi: number, implante: PlacedImplant, matrizDoDente: Matrix4): Uint8Array<ArrayBuffer> {
  if (formaDoTipo(implante.type) === "subperiosteo") throw new Error("O implante subperiosteal é montado de várias peças; não há STL único para ele nesta etapa.");
  const base = catalogFixture(implante.type, implantSide(fdi));
  if (!base) throw new Error("Tipo de implante desconhecido.");
  const assento = assentoDoImplante(fdi, implante);
  const geo = base.clone();
  try {
    geo.applyMatrix4(new Matrix4().compose(new Vector3(...assento.platform), giroDoAssento(assento), new Vector3(1, 1, 1)).premultiply(matrizDoDente));
    const pos = geo.getAttribute("position"); const idx = geo.getIndex();
    if (!idx || pos.itemSize !== 3) throw new Error("O corpo do implante não tem malha indexada.");
    return binaryStl(Float32Array.from(pos.array), Uint32Array.from(idx.array));
  } finally { geo.dispose(); }
}
