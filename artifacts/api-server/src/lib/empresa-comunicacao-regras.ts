/**
 * Regras puras (sem banco) dos canais oficiais de comunicação da EMPRESA.
 * Fonte única dos canais e da validação; o banco e a tela usam estes mesmos nomes.
 */
export const CANAIS = ["whatsapp_meta", "whatsapp_api", "telegram", "instagram", "telefone_voz"] as const;
export type Canal = (typeof CANAIS)[number];

export const ehCanal = (v: unknown): v is Canal => typeof v === "string" && (CANAIS as readonly string[]).includes(v);
export const canalDeNumero = (c: Canal): boolean => c === "whatsapp_meta" || c === "whatsapp_api" || c === "telefone_voz";
export const canalWhatsapp = (c: Canal): boolean => c === "whatsapp_meta" || c === "whatsapp_api";

export class ErroCanal extends Error {
  constructor(readonly http: number, readonly codigo: string, mensagem: string) { super(mensagem); }
}

const soDigitos = (v: string): string => v.replace(/\D/g, "");

/** Número de telefone/WhatsApp: 10 a 13 dígitos, guardado só com dígitos e código do país (55). Vazio = sem número. */
export function normalizarNumero(bruto: unknown): string {
  const t = typeof bruto === "string" ? bruto.trim() : "";
  if (!t) return "";
  if (/[A-Za-z]/.test(t)) throw new ErroCanal(400, "numero_invalido", "Número inválido: use só dígitos, com DDD (exemplo: (11) 97715-4000).");
  let d = soDigitos(t);
  // Com "+" o código do país foi digitado de propósito: não se completa com 55 (número de outro país é recusado abaixo).
  if (!t.startsWith("+") && (d.length === 10 || d.length === 11)) d = `55${d}`;
  if (d.length < 12 || d.length > 13 || !d.startsWith("55")) {
    throw new ErroCanal(400, "numero_invalido", "Número inválido: informe DDD e número (10 ou 11 dígitos), com ou sem +55.");
  }
  return d;
}

/** Nome de usuário do Telegram ou do Instagram: guarda com @ na frente. Vazio = sem usuário. */
export function normalizarUsuario(bruto: unknown): string {
  const t = typeof bruto === "string" ? bruto.trim().replace(/^@+/, "") : "";
  if (!t) return "";
  if (!/^[A-Za-z0-9._]{3,32}$/.test(t)) {
    throw new ErroCanal(400, "usuario_invalido", "Usuário inválido: use de 3 a 32 letras, números, ponto ou sublinhado (exemplo: @institutopadua).");
  }
  return `@${t}`;
}

export function normalizarIdentificador(canal: Canal, bruto: unknown): string {
  return canalDeNumero(canal) ? normalizarNumero(bruto) : normalizarUsuario(bruto);
}

export function normalizarTexto(bruto: unknown, max: number, rotulo: string): string {
  const t = typeof bruto === "string" ? bruto.trim().replace(/\s+/g, " ") : "";
  if (t.length > max) throw new ErroCanal(400, "texto_longo", `${rotulo} aceita até ${max} caracteres.`);
  return t;
}

export type EstadoConexao = "conectado" | "configurado" | "pendente" | "em_preparacao";

export interface FatosConexao {
  waMetaCredenciais: boolean;
  evolutionInstancia: boolean;
  telegramCredenciais: boolean;
  instagramContaConectada: boolean;
  twilioCredenciais: boolean;
}

/** Estado calculado só com fatos lidos; "conectado" só quando há prova (conta do Instagram conectada). */
export function estadoDaConexao(canal: Canal, f: FatosConexao): { estado: EstadoConexao; detalhe: string } {
  switch (canal) {
    case "whatsapp_meta":
      return f.waMetaCredenciais
        ? { estado: "configurado", detalhe: "Credenciais da Meta gravadas. A conexão real não é testada nesta tela." }
        : { estado: "pendente", detalhe: "Faltam o identificador do número e o token da Meta." };
    case "whatsapp_api":
      return f.evolutionInstancia
        ? { estado: "configurado", detalhe: "Instância de API cadastrada. Leia o QR Code na tela do WhatsApp por API para conectar." }
        : { estado: "pendente", detalhe: "Nenhuma instância de API cadastrada para esta empresa." };
    case "telegram":
      return f.telegramCredenciais
        ? { estado: "configurado", detalhe: "Bot do Telegram cadastrado." }
        : { estado: "pendente", detalhe: "Faltam o usuário e o token do bot." };
    case "instagram":
      return f.instagramContaConectada
        ? { estado: "conectado", detalhe: "Conta do Instagram conectada." }
        : { estado: "pendente", detalhe: "Nenhuma conta do Instagram conectada." };
    case "telefone_voz":
      return { estado: "em_preparacao", detalhe: f.twilioCredenciais
        ? "Credenciais Twilio gravadas. As ligações pelo sistema ainda serão construídas."
        : "Ligações pelo Twilio estão previstas. O cadastro já fica pronto." };
  }
}
