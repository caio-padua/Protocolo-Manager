import type { JawScan } from "./real-tooth";
import { BASE_REFORM } from "@/motor-dresteves/lib/veneer-reform";
import type { VeneerReform } from "@/motor-dresteves/lib/veneer-reform";
import type { VeneerProfileId } from "@/motor-dresteves/lib/scan-restorations";

export type Piece = "tooth" | "root" | "lens" | "layered" | "fixture" | "assembly" | "proposal";
export const pieces: ReadonlyArray<[Piece, string]> = [
  ["tooth", "Dente"],
  ["root", "Dente + raiz"],
  ["lens", "Lente isolada"],
  ["layered", "Dente + lente"],
  ["fixture", "Implante"],
  ["assembly", "Implante + coroa"],
  ["proposal", "Proposta para dente ausente"],
];
export function available(piece: Piece, present: boolean): boolean {
  if (piece === "proposal") {
    return !present;
  }
  return present || piece === "assembly" || piece === "fixture";
}
export function defaultPiece(present: boolean, crown: boolean | undefined, lens: boolean): Piece {
  if (crown !== undefined) {
    return crown ? "assembly" : "fixture";
  }
  if (!present) {
    return "proposal";
  }
  return lens ? "layered" : "root";
}

export type Draft = { design: VeneerReform; versions: ReadonlyArray<VeneerReform> };
const empty: Draft = { design: BASE_REFORM, versions: [] };
export type DraftBook = Partial<
  Record<"upper" | "lower", { scan: JawScan; entries: Readonly<Record<string, Draft>> }>
>;
export function readDraft(
  book: DraftBook | undefined,
  scan: JawScan,
  tooth: number,
  profile: VeneerProfileId,
): Draft {
  const page = book?.[scan.jaw];
  return (page?.scan === scan ? page.entries[[tooth, profile].join("/")] : undefined) ?? empty;
}
export function writeDraft(
  book: DraftBook,
  scan: JawScan,
  tooth: number,
  profile: VeneerProfileId,
  draft: Draft,
): DraftBook {
  const page = book[scan.jaw];
  const entries = page?.scan === scan ? page.entries : {};
  return {
    ...book,
    [scan.jaw]: { scan, entries: { ...entries, [[tooth, profile].join("/")]: draft } },
  };
}
export function draftVersion(draft: Draft): string {
  const index = draft.versions.findIndex(
    (v): boolean =>
      v.mode === draft.design.mode &&
      v.strength === draft.design.strength &&
      v.wrap === draft.design.wrap &&
      v.contour === draft.design.contour,
  );
  return index < 0 ? "Rascunho" : "V" + String(index + 1);
}

const DOUBLE_CLICK_MS = 700;
export type ImplantTap = { id: number; at: number; scan: JawScan | undefined };

export function confirmsImplant(previous: ImplantTap | null, current: ImplantTap): boolean {
  if (previous === null || previous.scan !== current.scan || previous.id !== current.id) {
    return false;
  }
  const elapsed = current.at - previous.at;
  return elapsed >= 0 && elapsed < DOUBLE_CLICK_MS;
}
