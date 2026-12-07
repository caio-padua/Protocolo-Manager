import { sql, type SQL } from "drizzle-orm";

export interface EscopoCandidatosDocumentais {
  clientId: number;
  empresaId: number;
  locationId: number;
}

/**
 * Seleciona referências às fontes originais, nunca cópias de arquivos.
 * A clínica e a unidade são conferidas ANTES de carregar qualquer PDF/objeto.
 * O consumidor continua obrigado a revalidar a origem, a assinatura e o hash.
 */
export async function consultarCandidatosDocumentais(
  exec: { execute(query: SQL): Promise<{ rows: unknown[] }> },
  input: EscopoCandidatosDocumentais,
) {
  if (![input.clientId, input.empresaId, input.locationId].every(n => Number.isSafeInteger(n) && n > 0)) {
    throw new Error("escopo_documental_invalido");
  }
  return Promise.all([
    exec.execute(sql`SELECT r.id FROM recipes r
      JOIN prescriptions p ON p.id=r.prescription_id
      WHERE p.client_id=${input.clientId} AND p.empresa_id=${input.empresaId}
        AND p.issued_empresa_id=${input.empresaId} AND p.issued_location_id=${input.locationId}
        AND p.status='emitted' AND p.signature_status='signed'
        AND p.emitted_at IS NOT NULL AND r.pdf_data IS NOT NULL AND r.pdf_data<>''
      ORDER BY p.emitted_at DESC,r.id DESC LIMIT 100`),
    exec.execute(sql`SELECT id FROM exam_request_pdfs WHERE client_id=${input.clientId}
      AND issued_empresa_id=${input.empresaId} AND issued_location_id=${input.locationId}
      AND pdf_data IS NOT NULL AND pdf_data<>'' ORDER BY created_at DESC,id DESC LIMIT 100`),
    exec.execute(sql`SELECT id FROM medical_certificates WHERE client_id=${input.clientId}
      AND issued_empresa_id=${input.empresaId} AND issued_location_id=${input.locationId}
      AND status='emitted' AND emitted_at IS NOT NULL AND pdf_data IS NOT NULL AND pdf_data<>''
      ORDER BY emitted_at DESC,id DESC LIMIT 100`),
    exec.execute(sql`SELECT id FROM referrals WHERE client_id=${input.clientId}
      AND issued_empresa_id=${input.empresaId} AND issued_location_id=${input.locationId}
      AND status='emitted' AND emitted_at IS NOT NULL AND pdf_data IS NOT NULL AND pdf_data<>''
      ORDER BY emitted_at DESC,id DESC LIMIT 100`),
    exec.execute(sql`SELECT id,document_type FROM clinical_document_archives
      WHERE client_id=${input.clientId} AND empresa_id=${input.empresaId}
        AND location_id=${input.locationId} AND archive_status='emitted'
      ORDER BY issued_at DESC,id DESC LIMIT 200`),
    exec.execute(sql`SELECT id FROM assinatura_solicitacoes
      WHERE paciente_id=${input.clientId} AND status='CONCLUIDO'
        AND COALESCE(metadata->>'empresaId',metadata->>'empresa_id')=${String(input.empresaId)}
        AND COALESCE(metadata->>'locationId',metadata->>'location_id')=${String(input.locationId)}
        AND pdf_storage_key IS NOT NULL AND hash_assinado IS NOT NULL
      ORDER BY concluido_em DESC,id DESC LIMIT 100`),
  ]);
}
