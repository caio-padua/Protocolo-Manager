/** Fixed credits one complete exam (STL painted in every view and projected onto the 3D) consumes. */
export const CREDITS_PER_EXAM = 10;

/** Ledger description that identifies one charged exam, so later views of the same set are not charged again.
 * @param folder - Painted set folder.
 * @returns Description stored on the charge.
 */
export function examChargeLabel(folder: string): string {
  return `Exame 3D · ${folder}`;
}
