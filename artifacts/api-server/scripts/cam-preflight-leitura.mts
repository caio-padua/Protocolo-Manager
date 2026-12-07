/**
 * Diagnóstico local da configuração e das evidências já registradas.
 * Não envia mensagens, não declara presença e não aprova rodadas.
 * Usa os inicializadores existentes de metadados da homologação.
 */
import { db, pool } from "@workspace/db";
import { preflightRodada1 } from "../src/lib/homologacao-preflight.ts";
import { consultarCandidatosDocumentais } from "../src/lib/clinical-document-candidates.ts";

const empresaId = Number(process.argv[2] ?? 5);
if (![5, 14].includes(empresaId)) throw new Error("clinica_fora_do_escopo_da_verificacao");
try {
  let catalogoSql: unknown;
  try {
    const vazio = await consultarCandidatosDocumentais(db, { clientId: 2147483647, empresaId, locationId: 2147483647 });
    catalogoSql = { estado: "PASSOU", fontesConsultadas: vazio.length, quantidades: vazio.map(r => r.rows.length) };
  } catch (e) {
    const texto = e instanceof Error ? e.message : "";
    catalogoSql = { estado: "FALHOU", erro: texto.match(/column "[a-z0-9_]+" does not exist/i)?.[0] ?? "consulta_catalogo_incompativel" };
  }
  const preflight = await preflightRodada1(empresaId);
  const rodadaUm = await pool.query(`SELECT canal,rodada,status_envio,status_final,provider_id,
    entrada_em IS NOT NULL AS entrada_comprovada,resposta_real_em IS NOT NULL AS resposta_comprovada,
    status_provedor_resposta FROM homologacao_execucoes WHERE empresa_id=$1 AND rodada=1 ORDER BY canal`, [empresaId]);
  const departamentos = await pool.query(`SELECT departamento_codigo,modo,estado,
    zoho_ref IS NOT NULL AS tem_referencia FROM email_departamento_enderecos
    WHERE empresa_id=$1 ORDER BY departamento_codigo`, [empresaId]);
  console.log(JSON.stringify({
    origem: "consulta_real_sem_envios",
    empresaId,
    catalogoSql,
    preflight,
    rodadaUm: rodadaUm.rows,
    departamentosZoho: departamentos.rows,
  }, (_k, value) => typeof value === "string"
    ? value.replace(/https?:\/\/\S+/g, "[endereço oculto]")
    : value, 2));
} finally {
  await pool.end();
}
