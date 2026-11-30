import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Trello assina JSON.stringify(body) + callbackURL com HMAC-SHA1 e codifica
 * o resumo em Base64. A comparação é feita em tempo constante.
 */
export function validarAssinaturaWebhookTrello(
  body: unknown,
  callbackUrl: string,
  secret: string,
  assinaturaRecebida: string,
): boolean {
  if (!secret || !assinaturaRecebida || !callbackUrl) return false;

  let bodyJson: string | undefined;
  try {
    bodyJson = JSON.stringify(body);
  } catch {
    return false;
  }
  if (typeof bodyJson !== "string") return false;

  const assinaturaEsperada = createHmac("sha1", secret)
    .update(bodyJson + callbackUrl, "utf8")
    .digest();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(assinaturaRecebida)) return false;

  const assinaturaBuffer = Buffer.from(assinaturaRecebida, "base64");
  if (
    assinaturaBuffer.length !== assinaturaEsperada.length ||
    assinaturaBuffer.toString("base64") !== assinaturaRecebida
  ) {
    return false;
  }

  return timingSafeEqual(assinaturaEsperada, assinaturaBuffer);
}
