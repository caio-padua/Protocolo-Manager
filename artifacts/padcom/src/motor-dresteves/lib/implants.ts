/** Formato do corpo que vai dentro do osso. */
export type ImplantForm = "conico" | "cilindrico" | "basal" | "subperiosteo";

export type ImplantType = {
  id: string;
  label: string;
  form: ImplantForm;
  /** Diâmetro e comprimento típicos em mm. */
  diameter: number;
  length: number;
  /** Inclinação clínica típica em graus (zigomático, pterigoide). */
  tilt: number;
  jaws: ReadonlyArray<"upper" | "lower">;
  /** Posições FDI (1 a 8) em que o tipo é usado. */
  positions: ReadonlyArray<number>;
  note: string;
};

export type ImplantMaterial = { id: string; label: string; color: string; metal: boolean; onePieceOnly: boolean };

export type ImplantAdjustment = { xMm: number; yMm: number; zMm: number; tiltXDeg: number; tiltYDeg: number };
export type PlacedImplant = { type: string; material: string; crown: boolean; adjustment?: ImplantAdjustment; channelDiameterMm?: number | null };

const all = [1, 2, 3, 4, 5, 6, 7, 8];
const both: ReadonlyArray<"upper" | "lower"> = ["upper", "lower"];

export const implantTypes: ReadonlyArray<ImplantType> = [
  { id: "conico", label: "Cônico · rosca", form: "conico", diameter: 4.1, length: 11.5, tilt: 0, jaws: both, positions: all, note: "Estabilidade primária · alvéolo pós-extração" },
  { id: "cilindrico", label: "Cilíndrico · rosca paralela", form: "cilindrico", diameter: 4.1, length: 10, tilt: 0, jaws: both, positions: all, note: "Osso denso · fresagem previsível" },
  { id: "estreito", label: "Estreito", form: "conico", diameter: 3.3, length: 11.5, tilt: 0, jaws: both, positions: [1, 2, 3, 4, 5], note: "Pouco espaço · incisivos" },
  { id: "largo", label: "Largo", form: "conico", diameter: 5, length: 10, tilt: 0, jaws: both, positions: [6, 7, 8], note: "Molares · alvéolo amplo" },
  { id: "curto", label: "Curto", form: "cilindrico", diameter: 5, length: 6, tilt: 0, jaws: both, positions: [4, 5, 6, 7, 8], note: "Pouca altura óssea · evita seio e nervo" },
  { id: "zigomatico", label: "Zigomático", form: "cilindrico", diameter: 4, length: 40, tilt: 40, jaws: ["upper"], positions: [4, 5, 6], note: "Maxila atrófica · ancora no osso zigomático" },
  { id: "pterigoide", label: "Pterigoide", form: "conico", diameter: 4, length: 18, tilt: 45, jaws: ["upper"], positions: [7, 8], note: "Túber da maxila · ancora na placa pterigoide" },
  { id: "basal", label: "Basal · discos", form: "basal", diameter: 7, length: 10, tilt: 0, jaws: both, positions: all, note: "Ancoragem cortical lateral" },
  { id: "subperiosteo", label: "Subperiosteal · ganchos", form: "subperiosteo", diameter: 4, length: 5, tilt: 0, jaws: both, positions: all, note: "Estrutura sobre o osso · sem rosca" },
];

export const implantMaterials: ReadonlyArray<ImplantMaterial> = [
  { id: "ti4", label: "Titânio grau 4", color: "#9ba1a8", metal: true, onePieceOnly: false },
  { id: "ti5", label: "Titânio grau 5", color: "#868c95", metal: true, onePieceOnly: false },
  { id: "tizr", label: "Titânio-zircônio", color: "#b0b2bd", metal: true, onePieceOnly: false },
  { id: "zirconia", label: "Zircônia · cerâmica", color: "#f3efe6", metal: false, onePieceOnly: true },
];

const position = (tooth: number): number => tooth % 10;
const jawOf = (tooth: number): "upper" | "lower" => (Math.floor(tooth / 10) <= 2 ? "upper" : "lower");

/**
 * Whether an implant type is used at a FDI tooth position.
 * @param typeId - Implant type id.
 * @param tooth - FDI number.
 * @returns True when the type fits that jaw and position.
 */
export function fitsTooth(typeId: string, tooth: number): boolean {
  const type = implantTypes.find((t) => t.id === typeId);
  if (type === undefined) { return false; }
  return type.jaws.includes(jawOf(tooth)) && type.positions.includes(position(tooth));
}

/**
 * Whether a material is made for an implant type (zircônia only as one-piece screw implants).
 * @param materialId - Material id.
 * @param typeId - Implant type id.
 * @returns True when the combination exists.
 */
export function fitsMaterial(materialId: string, typeId: string): boolean {
  const material = implantMaterials.find((m) => m.id === materialId);
  const type = implantTypes.find((t) => t.id === typeId);
  if (material === undefined || type === undefined) { return false; }
  if (!material.onePieceOnly) { return true; }
  return (type.form === "conico" || type.form === "cilindrico") && type.tilt === 0;
}

/**
 * Usual implant for a tooth position.
 * @param tooth - FDI number.
 * @returns Implant type id.
 */
export function recommendedImplant(tooth: number): string {
  const p = position(tooth);
  if (p <= 2) { return "estreito"; }
  if (p <= 5) { return "conico"; }
  return "largo";
}

/**
 * Typical crown width and height in mm for a FDI position.
 * @param tooth - FDI number.
 * @returns Width and height.
 */
export type CrownSize = { width: number; height: number };

export function crownSize(tooth: number): CrownSize {
  const upper = jawOf(tooth) === "upper";
  const table: Record<number, [number, number]> = upper
    ? { 1: [8.5, 10.5], 2: [6.5, 9], 3: [7.5, 10], 4: [7, 8.5], 5: [6.5, 7.5], 6: [10, 7.5], 7: [9, 7], 8: [8.5, 6.5] }
    : { 1: [5, 9], 2: [5.5, 9.5], 3: [7, 11], 4: [7, 8.5], 5: [7, 8], 6: [11, 7.5], 7: [10.5, 7], 8: [10, 7] };
  const [width, height] = table[position(tooth)] ?? [7, 8];
  const size: CrownSize = { width, height };
  return size;
}
