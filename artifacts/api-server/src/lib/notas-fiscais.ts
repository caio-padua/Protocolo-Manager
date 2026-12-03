/**
 * Notas fiscais de serviço (NFS-e) emitidas pelo Asaas: guarda cada nota ligada ao cliente.
 * Aditivo e idempotente (sem DROP). Serviços recebem `pool` por parâmetro para rodar em banco descartável.
 * A situação da nota muda depois (agendada -> autorizada): a linha é atualizada pelo código da nota no Asaas.
 */
import type { Pool } from "pg";

export async function criarTabelaNotasFiscais(pool: Pool): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS notas_fiscais (
    id SERIAL PRIMARY KEY,
    client_id INTEGER NOT NULL,
    empresa_id INTEGER,
    payment_id INTEGER,
    asaas_invoice_id TEXT NOT NULL,
    status TEXT,
    valor_centavos INTEGER NOT NULL,
    data_emissao TEXT,
    descricao TEXT,
    numero TEXT,
    pdf_url TEXT,
    xml_url TEXT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS notas_fiscais_asaas_uq ON notas_fiscais (asaas_invoice_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS notas_fiscais_cliente_idx ON notas_fiscais (client_id, criado_em DESC)`);
}

export type NotaFiscalEntrada = {
  clientId: number; empresaId: number | null; paymentId: number | null;
  asaasInvoiceId: string; status: string | null; valor: number; dataEmissao: string | null;
  descricao: string | null; numero: string | null; pdfUrl: string | null; xmlUrl: string | null;
};

/** Grava (ou atualiza, se o código da nota já existe). Valor em reais vira centavos inteiros. */
export async function gravarNotaFiscal(pool: Pool, n: NotaFiscalEntrada): Promise<void> {
  if (!n.asaasInvoiceId) throw new Error("Nota sem código do Asaas: não dá para guardar.");
  await pool.query(
    `INSERT INTO notas_fiscais (client_id, empresa_id, payment_id, asaas_invoice_id, status, valor_centavos, data_emissao, descricao, numero, pdf_url, xml_url)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (asaas_invoice_id) DO UPDATE SET status=EXCLUDED.status, numero=EXCLUDED.numero,
       pdf_url=EXCLUDED.pdf_url, xml_url=EXCLUDED.xml_url, atualizado_em=now()`,
    [n.clientId, n.empresaId, n.paymentId, n.asaasInvoiceId, n.status, Math.round(n.valor * 100), n.dataEmissao, n.descricao, n.numero, n.pdfUrl, n.xmlUrl],
  );
}

/** Notas do cliente, da mais recente para a mais antiga. Isolamento: filtra pelo cliente informado. */
export async function notasDoCliente(pool: Pool, clientId: number, limite = 20) {
  const r = await pool.query(
    `SELECT id, asaas_invoice_id, status, valor_centavos, data_emissao, descricao, numero, pdf_url, xml_url, criado_em
       FROM notas_fiscais WHERE client_id=$1 ORDER BY criado_em DESC LIMIT $2`, [clientId, limite]);
  return r.rows;
}
