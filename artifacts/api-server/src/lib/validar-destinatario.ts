/**
 * Validação do destinatário do painel de teste de e-mail. Só valida e explica; NÃO envia nada.
 *  1) sintaxe: exatamente um "@", parte local e domínio válidos (rejeita "a@b@gmail.com" antes de qualquer envio);
 *  2) endereço de domínio clínico cadastrado só é aceito se o endereço foi provisionado de verdade (caixa criada ou duplicado
 *     reconhecido no Zoho) E o domínio está verificado no Zoho; caso contrário o motivo concreto é devolvido.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

export type MotivoDestinatario =
  | "vazio" | "varios_arrobas" | "sem_arroba" | "espacos" | "parte_local_invalida" | "dominio_invalido"
  | "endereco_institucional_nao_cadastrado" | "endereco_institucional_nao_provisionado" | "dominio_institucional_nao_verificado_no_zoho";
export type ResultadoDestinatario = { ok: true; endereco: string; dominio: string; institucional: boolean } | { ok: false; codigo: MotivoDestinatario; motivo: string };

const rec = (codigo: MotivoDestinatario, motivo: string): ResultadoDestinatario => ({ ok: false, codigo, motivo });

export function validarSintaxeEmail(bruto: string): ResultadoDestinatario {
  const v = (bruto ?? "").trim();
  if (!v) return rec("vazio", "Digite o endereço de destino.");
  if (/\s/.test(v)) return rec("espacos", "O endereço não pode ter espaços.");
  const n = (v.match(/@/g) ?? []).length;
  if (n === 0) return rec("sem_arroba", "Falta o arroba (@) entre o nome e o domínio.");
  if (n > 1) return rec("varios_arrobas", `O endereço tem ${n} arrobas (@); um endereço tem exatamente um. Nada foi enviado. Exemplo correto: nome@dominio.com.br.`);
  const [local, dominio] = v.toLowerCase().split("@");
  if (!/^[a-z0-9]([a-z0-9._+-]*[a-z0-9])?$/.test(local) || local.includes("..")) return rec("parte_local_invalida", "A parte antes do arroba tem caracteres inválidos.");
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(dominio)) return rec("dominio_invalido", "A parte depois do arroba não é um domínio válido (exemplo: institutopadua.com.br).");
  return { ok: true, endereco: `${local}@${dominio}`, dominio, institucional: false };
}

/** Validação completa. `empresaId` limita a verificação institucional à empresa do painel. */
export async function validarDestinatarioTeste(bruto: string, empresaId: number): Promise<ResultadoDestinatario> {
  const s = validarSintaxeEmail(bruto);
  if (!s.ok) return s;
  const d = (await db.execute(sql`SELECT id,zoho_verificado FROM dominios WHERE lower(dominio)=${s.dominio} AND empresa_id=${empresaId}`)).rows[0] as { id: number; zoho_verificado: boolean } | undefined;
  if (!d) return s; // domínio externo (ex.: gmail.com): sintaxe válida basta
  const e = (await db.execute(sql`SELECT estado FROM email_departamento_enderecos WHERE empresa_id=${empresaId} AND lower(endereco)=${s.endereco} LIMIT 1`).catch(() => ({ rows: [] }))).rows[0] as { estado: string } | undefined;
  if (!e) return rec("endereco_institucional_nao_cadastrado", `${s.endereco} não é um endereço cadastrado desta clínica. Endereços previstos: atendimento, financeiro, ouvidoria, documentos, agendamento e administrativo.`);
  if (!["criado", "duplicado_existente"].includes(e.estado)) return rec("endereco_institucional_nao_provisionado", `${s.endereco} ainda não foi criado no Zoho (estado atual: ${e.estado.replace(/_/g, " ")}). Enviar agora perderia a mensagem.`);
  if (!d.zoho_verificado) return rec("dominio_institucional_nao_verificado_no_zoho", `O domínio ${s.dominio} ainda não foi verificado no Zoho; ele não recebe e-mail.`);
  return { ...s, institucional: true };
}
