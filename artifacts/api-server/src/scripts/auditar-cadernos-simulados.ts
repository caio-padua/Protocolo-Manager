// Diagnóstico e correção AUDITÁVEL de cadernos históricos marcados ENVIADO sem envio real.
// Padrão: somente leitura. Nunca imprime dados pessoais (só ids, contagens e critérios).
//   tsx src/scripts/auditar-cadernos-simulados.ts            -> relatório
//   tsx src/scripts/auditar-cadernos-simulados.ts --aplicar  -> reclassifica SÓ o grupo COMPROVADO
// Grupo COMPROVADO: status ENVIADO + metadata.fallback=true + envelope "MOCK-ZAPSIGN-*" + sem reenvio.
// Grupo AMBÍGUO (ex.: mock=true sem fallback): NUNCA é alterado; fica para decisão humana.
// Atenção: reclassificar libera nova emissão do mesmo protocolo (o controle de duplicidade
// só conta ENVIADO/CONCLUIDO). Aplicar somente com ordem expressa.
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

const aplicar = process.argv.includes("--aplicar");
const comprovado = sql`status = 'ENVIADO' AND provedor_codigo = 'zapsign'
  AND metadata @> '{"fallback":true}'::jsonb AND provedor_envelope_id LIKE 'MOCK-ZAPSIGN-%'
  AND coalesce(metadata->>'reenvioEstado','') = ''`;
const ambiguo = sql`status = 'ENVIADO' AND (metadata @> '{"mock":true}'::jsonb OR provedor_envelope_id LIKE 'MOCK-%')
  AND NOT (${comprovado})`;

(async () => {
  const ids = async (cond: ReturnType<typeof sql>) =>
    (await db.execute(sql`SELECT id FROM assinatura_solicitacoes WHERE ${cond} ORDER BY id`)).rows.map((r: any) => r.id as number);
  const a = await ids(comprovado);
  const b = await ids(ambiguo);
  console.log(JSON.stringify({ comprovado: { total: a.length, ids: a }, ambiguo_preservado: { total: b.length, ids: b }, modo: aplicar ? "APLICAR" : "SOMENTE_LEITURA" }));
  if (aplicar && a.length) {
    const auditoria = JSON.stringify({ statusAnterior: "ENVIADO", reclassificadoEm: new Date().toISOString(), criterio: "fallback402+envelope_MOCK-ZAPSIGN+sem_reenvio" });
    await db.execute(sql`UPDATE assinatura_signatarios SET status='SIMULADO' WHERE status='ENVIADO'
      AND solicitacao_id IN (SELECT id FROM assinatura_solicitacoes WHERE ${comprovado})`);
    await db.execute(sql`UPDATE assinatura_solicitacoes SET status='SIMULADO', metadata = metadata || jsonb_build_object('auditoriaStatus', ${auditoria}::jsonb) WHERE ${comprovado}`);
    console.log(JSON.stringify({ reclassificados: a.length }));
  }
  process.exit(0);
})();
