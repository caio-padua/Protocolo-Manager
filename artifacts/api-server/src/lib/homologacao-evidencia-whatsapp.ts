import { sql, type SQL } from "drizzle-orm";
import { identificadorProvedor } from "./cam-identificador-provedor";

/** Tentativa registrada não é prova de aceite: conserva falha e incerteza sem identificador. */
export async function listarTentativasWhatsappCorrelacionadas(
  exec: { execute(q: SQL): Promise<{ rows: unknown[] }> },
  p: { empresaId: number; clienteId: number; entradaId: number },
) {
  const r = await exec.execute(sql`SELECT s.id,s.corpo AS texto,s.criado_em AS recebida_em,s.provider_id,s.status AS estado,
      s.erro,s.desfecho_atendimento,s.reissue_request_id
    FROM evolution_mensagens ent
    JOIN evolution_vinculos_cliente v ON v.empresa_id=ent.empresa_id AND v.telefone=ent.contato AND v.cliente_id=${p.clienteId}
    JOIN clients c ON c.id=v.cliente_id AND c.empresa_id=v.empresa_id AND c.status='active' AND c.deleted_at IS NULL
    JOIN evolution_mensagens s ON s.mensagem_origem_id=ent.id AND s.empresa_id=ent.empresa_id
      AND s.cliente_id=c.id AND s.contato=ent.contato AND s.direcao='saida'
    WHERE ent.id=${p.entradaId} AND ent.empresa_id=${p.empresaId} AND ent.cliente_id=${p.clienteId}
      AND ent.direcao='entrada' AND COALESCE(ent.provider_id,'')<>'' ORDER BY s.id LIMIT 2`);
  return r.rows as Array<{ id:number; texto:string; recebida_em:string; provider_id:string|null; estado:string;
    erro:string|null; desfecho_atendimento:string|null; reissue_request_id:string|null }>;
}

/** Uma única saída com identificador válido; a aprovação ainda exige estado de aceite. */
export async function buscarSaidaWhatsappCorrelacionada(
  exec: Parameters<typeof listarTentativasWhatsappCorrelacionadas>[0],
  p: Parameters<typeof listarTentativasWhatsappCorrelacionadas>[1],
) {
  const tentativas=await listarTentativasWhatsappCorrelacionadas(exec,p);
  if(tentativas.length!==1)return undefined;
  const v=tentativas[0];
  return identificadorProvedor({providerId:v.provider_id}, "whatsapp") ? v : undefined;
}
