// Provedor de Pagamento — implementacao Asaas (gateway brasileiro).
// A chave e a base URL sao resolvidas pelo cofre/config (DB) com fallback ao
// ambiente: cofre cifrado (asaas.apiKey) -> env ASAAS_API_KEY; config
// (asaas.baseUrl) -> env ASAAS_BASE_URL -> producao. Nenhuma credencial e
// logada ou exposta ao frontend.

import { getSecret, getSetting } from "./secure-settings.js";

const DEFAULT_BASE_URL = "https://api.asaas.com/v3";

export type AsaasAmbiente = "producao" | "sandbox";

const SANDBOX_BASE_URL = "https://api-sandbox.asaas.com/v3";

// Chave e URL andam SEMPRE juntas por ambiente (docs.asaas.com/docs/sandbox:
// "chave de Sandbox na URL de Sandbox e chave de Producao na URL de Producao").
// Sandbox usa credencial PROPRIA (asaas.sandbox.apiKey); nunca reaproveita a
// chave de producao e nunca altera a configuracao de producao.
async function resolveCredenciais(ambiente: AsaasAmbiente): Promise<{ key: string; baseUrl: string }> {
  if (ambiente === "sandbox") {
    const key = await getSecret("asaas.sandbox.apiKey");
    if (!key) {
      throw new Error("Asaas SANDBOX nao configurado: falta a chave propria do sandbox (cofre asaas.sandbox.apiKey).");
    }
    const base = ((await getSetting("asaas.sandbox.baseUrl")) || SANDBOX_BASE_URL).trim();
    const url = new URL(base);
    if (url.protocol !== "https:" || url.origin + url.pathname.replace(/\/$/, "") !== SANDBOX_BASE_URL || url.search || url.hash) {
      throw new Error("URL do sandbox invalida: precisa apontar exatamente para https://api-sandbox.asaas.com/v3.");
    }
    if (/\$aact_prod_/i.test(key)) throw new Error("A chave informada e de PRODUCAO; o sandbox exige chave propria de sandbox.");
    return { key, baseUrl: base };
  }
  const key = await getSecret("asaas.apiKey");
  if (!key) throw new Error("Chave do Asaas nao configurada. Defina em Configuracoes > Portas de Pagamento.");
  const base = ((await getSetting("asaas.baseUrl")) || "").trim() || process.env.ASAAS_BASE_URL || DEFAULT_BASE_URL;
  let url: URL;
  try { url = new URL(base); } catch { throw new Error("URL do Asaas invalida."); }
  if (url.protocol !== "https:" || url.origin + url.pathname.replace(/\/$/, "") !== DEFAULT_BASE_URL || url.search || url.hash || /\$aact_hmlg_/i.test(key)) {
    throw new Error("Configuracao de PRODUCAO aponta para sandbox ou usa chave de sandbox: ambientes nao podem se misturar.");
  }
  return { key, baseUrl: base };
}

export async function asaasSandboxConfigurado(): Promise<boolean> {
  return Boolean(await getSecret("asaas.sandbox.apiKey"));
}

async function asaasFetch(path: string, init?: RequestInit, ambiente: AsaasAmbiente = "producao"): Promise<any> {
  const { key, baseUrl } = await resolveCredenciais(ambiente);
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    // Limite de tempo (20s) para nunca pendurar a requisicao se o Asaas travar.
    // Importante: a geracao da cobranca roda dentro de uma transacao com trava
    // (pg_advisory_xact_lock); sem este teto a trava ficaria presa esperando.
    signal: init?.signal ?? AbortSignal.timeout(20000),
    headers: {
      access_token: key,
      "Content-Type": "application/json",
      "User-Agent": "PaxterManager",
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const msg = json?.errors?.[0]?.description || `Asaas erro HTTP ${res.status}`;
    // httpStatus permite distinguir recusa definitiva (4xx) de falha incerta (rede/5xx).
    throw Object.assign(new Error(msg), { httpStatus: res.status });
  }
  return json;
}

export interface AsaasCustomerInput {
  name: string;
  cpfCnpj: string;
  email?: string | null;
  phone?: string | null;
}

export async function asaasCreateCustomer(
  input: AsaasCustomerInput,
  ambiente: AsaasAmbiente = "producao",
  opts: { semNotificacao?: boolean } = {},
): Promise<{ id: string }> {
  const body = {
    name: input.name,
    cpfCnpj: input.cpfCnpj.replace(/\D/g, ""),
    email: input.email || undefined,
    mobilePhone: input.phone ? input.phone.replace(/\D/g, "") : undefined,
    // Piloto: nenhuma notificacao externa (e-mail/SMS) de cobranca de teste.
    ...(ambiente === "sandbox" || opts.semNotificacao ? { notificationDisabled: true } : {}),
  };
  return asaasFetch("/customers", { method: "POST", body: JSON.stringify(body) }, ambiente);
}

// Atualiza um cliente existente no Asaas (ex.: corrigir CPF/CNPJ do titular).
// No Asaas a atualizacao e um POST em /customers/{id}.
export async function asaasUpdateCustomer(
  id: string,
  input: AsaasCustomerInput,
): Promise<{ id: string; cpfCnpj?: string }> {
  const body = {
    name: input.name,
    cpfCnpj: input.cpfCnpj.replace(/\D/g, ""),
    email: input.email || undefined,
    mobilePhone: input.phone ? input.phone.replace(/\D/g, "") : undefined,
  };
  return asaasFetch(`/customers/${id}`, { method: "POST", body: JSON.stringify(body) });
}

export interface AsaasChargeInput {
  customerId: string;
  value: number;
  dueDate: string; // YYYY-MM-DD
  description?: string;
  externalReference?: string;
  // "PIX" gera cobranca PIX (com QR embutido, pago DENTRO do Paxter);
  // "UNDEFINED" abre a pagina hospedada (cliente escolhe PIX/boleto/cartao).
  billingType?: "PIX" | "BOLETO" | "UNDEFINED";
}

export interface AsaasCharge {
  id: string;
  invoiceUrl: string;
  billingType: string;
  status: string;
  value: number;
  netValue?: number;
  paymentDate?: string | null;
  externalReference?: string | null;
  // Campos de leitura usados pela conciliacao (todos opcionais: o Asaas so os preenche conforme o status).
  clientPaymentDate?: string | null;
  creditDate?: string | null;
  estimatedCreditDate?: string | null;
  dateCreated?: string | null;
  deleted?: boolean;
  refunds?: Array<{ value?: number; status?: string }> | null;
}

export interface AsaasCustomerView {
  id: string;
  name: string;
  cpfCnpj: string | null;
  email: string | null;
  notificationDisabled: boolean;
  deleted: boolean;
}

/** Leitura (sem alterar nada) do cliente no Asaas, para conferir identidade antes de cobrar. */
export async function asaasGetCustomer(id: string, ambiente: AsaasAmbiente = "producao"): Promise<AsaasCustomerView> {
  return asaasFetch(`/customers/${encodeURIComponent(id)}`, { method: "GET" }, ambiente);
}

export async function asaasCreateCharge(input: AsaasChargeInput, ambiente: AsaasAmbiente = "producao"): Promise<AsaasCharge> {
  const body = {
    customer: input.customerId,
    billingType: input.billingType ?? "UNDEFINED",
    value: input.value,
    dueDate: input.dueDate,
    description: input.description,
    externalReference: input.externalReference,
    ...(ambiente === "sandbox" ? { notificationDisabled: true } : {}),
  };
  return asaasFetch("/payments", { method: "POST", body: JSON.stringify(body) }, ambiente);
}

export async function asaasGetCharge(id: string, ambiente: AsaasAmbiente = "producao"): Promise<AsaasCharge> {
  return asaasFetch(`/payments/${id}`, { method: "GET" }, ambiente);
}

export interface AsaasPixQrCode {
  // Imagem do QR em base64 (PNG, SEM o prefixo data:) — o front monta o data URI.
  encodedImage: string;
  // Codigo "copia-e-cola" (payload EMV do PIX).
  payload: string;
  // Vencimento do QR (ISO), quando o Asaas informa.
  expirationDate: string | null;
}

// Busca o QR Code PIX de uma cobranca (so existe se a cobranca for billingType PIX).
// GET /payments/{id}/pixQrCode -> { success, encodedImage, payload, expirationDate }.
export async function asaasGetPixQrCode(paymentId: string, ambiente: AsaasAmbiente = "producao"): Promise<AsaasPixQrCode> {
  const raw = await asaasFetch(`/payments/${paymentId}/pixQrCode`, { method: "GET" }, ambiente);
  return {
    encodedImage: String(raw?.encodedImage ?? ""),
    payload: String(raw?.payload ?? ""),
    expirationDate: raw?.expirationDate ?? null,
  };
}

// ----- NFS-e (Nota Fiscal de Servico eletronica) — Onda 2 -----

export interface AsaasMunicipalService {
  id: string;
  description: string | null;
  issTax: number | null; // aliquota ISS (%) sugerida pelo Asaas, se houver
}

// Lista os servicos municipais cadastrados/sugeridos para a conta (para obter o
// municipalServiceId correto). `description` filtra por texto (ex.: "medicina").
export async function asaasListMunicipalServices(
  description?: string,
): Promise<AsaasMunicipalService[]> {
  const qs = description ? `?description=${encodeURIComponent(description)}` : "";
  const page = await asaasFetch(`/invoices/municipalServices${qs}`, { method: "GET" });
  const data: any[] = Array.isArray(page?.data) ? page.data : [];
  return data.map((s) => ({
    id: String(s.id ?? s.municipalServiceId ?? ""),
    description: s.description ?? s.name ?? null,
    issTax: s.issTax != null ? Number(s.issTax) : null,
  }));
}

export interface AsaasInvoiceInput {
  // Vinculo: pelo menos UM (payment OU customer OU installment).
  payment?: string;
  customer?: string;
  installment?: string;
  serviceDescription: string;
  value: number;
  effectiveDate: string; // YYYY-MM-DD
  observations?: string;
  deductions?: number;
  // Servico municipal (id da listagem) OU codigo/nome manual.
  municipalServiceId?: string;
  municipalServiceCode?: string;
  municipalServiceName?: string;
}

export interface AsaasInvoice {
  id: string;
  status: string; // SCHEDULED | SYNCHRONIZED | AUTHORIZED | PROCESSING_CANCELLATION | CANCELED | ERROR
  value: number;
  effectiveDate: string | null;
  pdfUrl: string | null;
  xmlUrl: string | null;
  rpsSerie: string | null;
  rpsNumber: string | null;
  number: string | null;
}

export async function asaasCreateInvoice(input: AsaasInvoiceInput): Promise<AsaasInvoice> {
  const body: Record<string, unknown> = {
    serviceDescription: input.serviceDescription,
    value: input.value,
    effectiveDate: input.effectiveDate,
  };
  if (input.payment) body.payment = input.payment;
  if (input.customer) body.customer = input.customer;
  if (input.installment) body.installment = input.installment;
  if (input.observations) body.observations = input.observations;
  if (input.deductions != null) body.deductions = input.deductions;
  if (input.municipalServiceId) body.municipalServiceId = input.municipalServiceId;
  if (input.municipalServiceCode) body.municipalServiceCode = input.municipalServiceCode;
  if (input.municipalServiceName) body.municipalServiceName = input.municipalServiceName;
  const raw = await asaasFetch("/invoices", { method: "POST", body: JSON.stringify(body) });
  return {
    id: String(raw?.id ?? ""),
    status: String(raw?.status ?? ""),
    value: Number(raw?.value ?? input.value),
    effectiveDate: raw?.effectiveDate ?? null,
    pdfUrl: raw?.pdfUrl ?? null,
    xmlUrl: raw?.xmlUrl ?? null,
    rpsSerie: raw?.rpsSerie ?? null,
    rpsNumber: raw?.rpsNumber ?? null,
    number: raw?.number ?? null,
  };
}

export interface AsaasChargeListItem {
  id: string;
  status: string;
  value: number;
  dueDate: string | null;
  invoiceUrl: string | null;
  customer: string | null;
  description: string | null;
}

// Lista cobrancas do Asaas (pagina a pagina). Usado pela Conciliacao.
// `max` limita o total varrido para nao estourar a janela em contas grandes.
export async function asaasListCharges(max = 300): Promise<AsaasChargeListItem[]> {
  const out: AsaasChargeListItem[] = [];
  let offset = 0;
  const limit = 100;
  while (out.length < max) {
    const page = await asaasFetch(`/payments?offset=${offset}&limit=${limit}`, { method: "GET" });
    const data: any[] = Array.isArray(page?.data) ? page.data : [];
    for (const c of data) {
      out.push({
        id: String(c.id),
        status: String(c.status ?? ""),
        value: Number(c.value ?? 0),
        dueDate: c.dueDate ?? null,
        invoiceUrl: c.invoiceUrl ?? null,
        customer: c.customer ?? null,
        description: c.description ?? null,
      });
    }
    if (!page?.hasMore || data.length === 0) break;
    offset += limit;
  }
  return out;
}

// ----- Transferencias (Onda 3) -----

export type AsaasPixKeyType = "CPF" | "CNPJ" | "EMAIL" | "PHONE" | "EVP";

export interface AsaasTransferInput {
  value: number;
  pixAddressKey: string;
  pixAddressKeyType: AsaasPixKeyType;
  description?: string;
}

export interface AsaasTransfer {
  id: string;
  status: string; // PENDING | BANK_PROCESSING | DONE | FAILED | CANCELLED | ...
  value: number;
  effectiveDate: string | null;
  transferFee: number | null;
  description: string | null;
}

function mapTransfer(raw: any): AsaasTransfer {
  return {
    id: String(raw?.id ?? ""),
    status: String(raw?.status ?? ""),
    value: Number(raw?.value ?? 0),
    effectiveDate: raw?.effectiveDate ?? raw?.dateCreated ?? null,
    transferFee: raw?.transferFee != null ? Number(raw.transferFee) : null,
    description: raw?.description ?? null,
  };
}

// Cria uma transferencia Pix (saldo Asaas -> chave Pix da conta autorizada).
// O status devolvido e SEMPRE o real do Asaas (nunca simulado).
export async function asaasCreateTransfer(input: AsaasTransferInput): Promise<AsaasTransfer> {
  const body = {
    value: input.value,
    operationType: "PIX",
    pixAddressKey: input.pixAddressKey,
    pixAddressKeyType: input.pixAddressKeyType,
    description: input.description,
  };
  const raw = await asaasFetch("/transfers", { method: "POST", body: JSON.stringify(body) });
  return mapTransfer(raw);
}

// Lista transferencias do Asaas (paginado) para o historico.
export async function asaasListTransfers(max = 100): Promise<AsaasTransfer[]> {
  const out: AsaasTransfer[] = [];
  let offset = 0;
  const limit = 100;
  while (out.length < max) {
    const page = await asaasFetch(`/transfers?offset=${offset}&limit=${limit}`, { method: "GET" });
    const data: any[] = Array.isArray(page?.data) ? page.data : [];
    for (const t of data) out.push(mapTransfer(t));
    if (!page?.hasMore || data.length === 0) break;
    offset += limit;
  }
  return out.slice(0, max);
}

/** SOMENTE LEITURA: lista os webhooks configurados na conta Asaas (nenhuma alteracao). */
export async function asaasListWebhooks(): Promise<any[]> {
  const j = await asaasFetch(`/webhooks?limit=100`);
  return Array.isArray(j?.data) ? j.data : [];
}

export interface AsaasLancamentoExtrato {
  id: string;
  valor: number; // negativo = saida/taxa
  tipo: string; // PAYMENT_RECEIVED | PAYMENT_FEE | PAYMENT_MESSAGING_NOTIFICATION_FEE | ...
  data: string; // YYYY-MM-DD
  paymentId: string | null;
  descricao: string | null;
}

/** SOMENTE LEITURA: extrato real da conta (lancamentos efetivos, com taxas), paginado. */
export async function asaasListExtrato(inicio: string, fim: string, max = 1000): Promise<AsaasLancamentoExtrato[]> {
  const out: AsaasLancamentoExtrato[] = [];
  let offset = 0;
  const limit = 100;
  while (out.length < max) {
    const page = await asaasFetch(
      `/financialTransactions?startDate=${encodeURIComponent(inicio)}&finishDate=${encodeURIComponent(fim)}&offset=${offset}&limit=${limit}&order=asc`,
      { method: "GET" },
    );
    const data: any[] = Array.isArray(page?.data) ? page.data : [];
    for (const t of data) {
      out.push({
        id: String(t.id),
        valor: Number(t.value ?? 0),
        tipo: String(t.type ?? ""),
        data: String(t.date ?? ""),
        paymentId: t.paymentId ? String(t.paymentId) : null,
        descricao: t.description ?? null,
      });
    }
    if (!page?.hasMore || data.length === 0) break;
    offset += limit;
  }
  return out;
}
