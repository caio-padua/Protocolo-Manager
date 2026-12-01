export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_POLICY_MESSAGE =
  "A senha deve ter de 10 a 128 caracteres, começar com letra maiúscula e incluir pelo menos um número e um caractere especial.";

export function isAppPasswordValid(value: unknown): value is string {
  return typeof value === "string" &&
    value.length >= PASSWORD_MIN_LENGTH &&
    value.length <= PASSWORD_MAX_LENGTH &&
    /^\p{Lu}/u.test(value) &&
    /\p{N}/u.test(value) &&
    /[\p{P}\p{S}]/u.test(value);
}

// ── Senhas provisorias (decisao do Dr. Caio, 01/12/2026) ────────────────────
// Sempre com troca obrigatoria no primeiro acesso; nunca sao a senha definitiva.
export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_LOCK_MINUTES = 15;

function semAcento(v: string): string {
  return v.normalize("NFD").replace(/\p{M}/gu, "");
}

/** Profissional: ultimo sobrenome com a 1a letra maiuscula + "1234@". Sem nome valido = null. */
export function senhaProvisoriaProfissional(nome: unknown): string | null {
  if (typeof nome !== "string") return null;
  const partes = semAcento(nome).split(/\s+/).map((p) => p.replace(/[^\p{L}]/gu, "")).filter(Boolean);
  const ultimo = partes[partes.length - 1];
  if (!ultimo) return null;
  return `${ultimo.charAt(0).toUpperCase()}${ultimo.slice(1).toLowerCase()}1234@`;
}

/** Cliente: os seis primeiros digitos do CPF. Sem CPF completo (11 digitos) = null. */
export function senhaProvisoriaCliente(cpf: unknown): string | null {
  if (typeof cpf !== "string") return null;
  const d = cpf.replace(/\D/g, "");
  return d.length === 11 ? d.slice(0, 6) : null;
}
