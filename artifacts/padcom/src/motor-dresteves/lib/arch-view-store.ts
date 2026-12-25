import { z } from "zod";

const viewsSchema = z.array(z.string().nullable());
const DB = "paxmed-arch-views";
const STORE = "views";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.addEventListener("upgradeneeded", (): void => { req.result.createObjectStore(STORE); });
    req.addEventListener("success", (): void => { resolve(req.result); });
    req.addEventListener("error", (): void => { reject(req.error ?? new Error("indexedDB")); });
  });
}

/**
 * Saves the generated arch views in this browser.
 * @param key - Exam, jaw and shade key.
 * @param views - Image data URLs in view order.
 * @returns Resolves when stored.
 */
export async function saveArchViews(key: string, views: ReadonlyArray<string | null>): Promise<void> {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put([...views], key);
    tx.addEventListener("complete", (): void => { resolve(); });
    tx.addEventListener("error", (): void => { reject(tx.error ?? new Error("indexedDB")); });
  });
}

/**
 * Loads saved arch views, if any.
 * @param key - Exam, jaw and shade key.
 * @returns The views or null.
 */
export async function loadArchViews(key: string): Promise<Array<string | null> | null> {
  try {
    const db = await open();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
      req.addEventListener("success", (): void => {
        const parsed = viewsSchema.safeParse(req.result);
        resolve(parsed.success ? parsed.data : null);
      });
      req.addEventListener("error", (): void => { resolve(null); });
    });
  } catch {
    return null;
  }
}
