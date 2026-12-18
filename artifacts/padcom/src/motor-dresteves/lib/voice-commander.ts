import { z } from "zod";
import { findingKinds } from "./odontogram";
import type { Face } from "./odontogram";
import type { VeneerProfileId } from "./scan-restorations";

export type VoiceAction =
  | { kind: "tooth"; id: number }
  | { kind: "face"; face: Face }
  | { kind: "finding"; id: string }
  | { kind: "note"; text: string }
  | { kind: "implant" | "landmarks" | "canal"; on: boolean }
  | { kind: "veneer"; profile: VeneerProfileId | null };
export type SubscribeFinalTranscript = (accept: (json: string) => void) => () => void;
export type VoicePlan = { actions: Array<VoiceAction>; error: string };
const faces: ReadonlyArray<Face> = [
  "vestibular",
  "mesial",
  "distal",
  "lingual",
  "palatina",
  "apical",
  "oclusal",
  "incisal",
];
function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036F]/gu, "")
    .toLowerCase()
    .trim();
}
const units = ["", "um", "dois", "tres", "quatro", "cinco", "seis", "sete", "oito"];
const teens = [
  "",
  "onze",
  "doze",
  "treze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
];
function toothId(word: string): number {
  if (/^[1-4][1-8]$/u.test(word)) {
    return Number(word);
  }
  if (word === "catorze") {
    return 14;
  }
  const teen = teens.indexOf(word);
  if (teen > 0) {
    return 10 + teen;
  }
  const [t, u] = word.split(" e ");
  const q = ["", "", "vinte", "trinta", "quarenta"].indexOf(t ?? "");
  const unit = units.indexOf(u ?? "");
  return word === t + " e " + u && q >= 2 && unit > 0 ? q * 10 + unit : 0;
}
function parseClause(raw: string): VoiceAction | null {
  const s = normalize(raw);
  if (s.startsWith("anotar ")) {
    return { kind: "note", text: raw.trim().slice(7).trim() };
  }
  if (s.startsWith("dente ")) {
    const id = toothId(s.slice(6));
    return id === 0 ? null : { kind: "tooth", id };
  }
  const face = faces.find((f): boolean => f === s.replace(/^(face|vista) /u, ""));
  if (face !== undefined) {
    return { kind: "face", face };
  }
  const switches =
    /^(?:(mostrar|ativar|colocar|por|adicionar|tirar|remover|desativar|ocultar) (?:o |os )?)?(implante|acidentes|canal)$/u.exec(
      s,
    );
  if (switches !== null) {
    return {
      kind:
        switches[2] === "implante" ? "implant" : switches[2] === "canal" ? "canal" : "landmarks",
      on: !["tirar", "remover", "desativar", "ocultar"].includes(switches[1] ?? ""),
    };
  }
  if (/^(remover|tirar) (?:a )?lente$/u.test(s)) {
    return { kind: "veneer", profile: null };
  }
  const lens = /^(?:colocar )?lente(?: de)? (porcelana|resina|ultrafina)$/u.exec(s);
  if (lens !== null) {
    return {
      kind: "veneer",
      profile:
        lens[1] === "resina" ? "resina" : lens[1] === "ultrafina" ? "ultrafina" : "porcelana",
    };
  }
  const finding = findingKinds.find(
    (f): boolean =>
      normalize(f.label) === s.replace(/^achado /u, "") || f.id === s.replace(/^achado /u, ""),
  );
  return finding === undefined ? null : { kind: "finding", id: finding.id };
}

// Parse the whole utterance before dispatch. Never execute the recognized subset of a rejected sentence.
export function parseClinicalVoice(text: string): VoicePlan {
  const actions: Array<VoiceAction> = [];
  if (text.length > 2000) {
    return { actions: [], error: "Comando muito longo." };
  }
  for (const clause of text.split(/[,;.!?\n]+/u)) {
    const words = clause.trim().split(/\s+/u).filter(Boolean);
    let start = 0;
    while (start < words.length) {
      let end = words.length;
      if (normalize(words[start] ?? "") === "anotar") {
        const minimum = start + 1;
        const next = words.findIndex(
          (w, i): boolean =>
            i > minimum &&
            /^(dente|face|vista|achado|lente|mostrar|ocultar|colocar|tirar|ativar|desativar)$/u.test(
              normalize(w),
            ),
        );
        if (next >= 0) {
          end = next;
        }
      } else {
        end = Math.min(end, start + 7);
      }
      let action: VoiceAction | null = null;
      while (end > start && action === null) {
        action = parseClause(words.slice(start, end).join(" "));
        if (action === null) {
          end--;
        }
      }
      if (action === null) {
        return { actions: [], error: "Comando não reconhecido: " + words.slice(start).join(" ") };
      }
      actions.push(action);
      start = end;
      if (normalize(words[start] ?? "") === "e") {
        start++;
      }
    }
  }
  return { actions, error: actions.length === 0 ? "Diga um comando." : "" };
}

// Same allowlist for a future Replit transcription response; no backend or audio traffic by default.
const responseSchema = z.object({ transcript: z.string().trim().min(1).max(2000) });
export function parseTranscriptionResponse(payload: string): VoicePlan {
  let decoded;
  try {
    decoded = responseSchema.safeParse(JSON.parse(payload));
  } catch {
    return { actions: [], error: "JSON de transcrição inválido." };
  }
  return decoded.success
    ? parseClinicalVoice(decoded.data.transcript)
    : { actions: [], error: "Transcrição inválida." };
}
