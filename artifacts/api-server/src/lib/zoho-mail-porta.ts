import type { PortaGmail } from "./gmail-canal";
import type { MensagemGmailApi } from "./gmail-mime";

/** Apenas transporte: a identidade clínica, consentimento e catálogo continuam no motor existente. */
export interface RequisicaoZoho {
  (caminho: string, init?: { method?: "GET" | "POST"; body?: string | Uint8Array; contentType?: string }): Promise<unknown>;
}
type Meta = { messageId: string; folderId: string; fromAddress: string; toAddress: string; ccAddress?: string; subject?: string; receivedTime?: string; threadId?: string };
type Pasta = { folderId: string; folderType?: string; path?: string };
const textoCabecalho = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const enderecos = (s: string) => (textoCabecalho(s).toLowerCase().match(/[^\s,;<>"]+@[^\s,;<>"]+/g) ?? []);
const identificador = (v: string | number) => {
  if (typeof v === "number" && !Number.isSafeInteger(v)) throw new Error("zoho_identificador_sem_precisao");
  if (!/^\d+$/.test(String(v))) throw new Error("zoho_identificador_invalido");
  return String(v);
};

export function criarPortaTransporteZoho(p: {
  accountId: string; enderecoPrincipal: string; destinatarioInstitucional: string; remetentesPermitidos: string[];
  destinatariosPermitidos?: string[]; remetentesEntradaPermitidos?: string[];
  requisitar: RequisicaoZoho; autorizarEnvio: (destinatario: string) => Promise<void>;
}): PortaGmail {
  const base = `/api/accounts/${identificador(p.accountId)}`;
  const permitidos = new Set(p.remetentesPermitidos.map(x => x.toLowerCase()));
  const destinosPermitidos = new Set((p.destinatariosPermitidos ?? [p.destinatarioInstitucional]).map(x => x.toLowerCase()));
  const participantes = p.remetentesEntradaPermitidos ? new Set(p.remetentesEntradaPermitidos.map(x => x.toLowerCase())) : null;
  const entradaPermitida = (m: Meta) => {
    const remetentes = enderecos(m.fromAddress ?? "");
    return enderecos(`${m.toAddress ?? ""},${m.ccAddress ?? ""}`).some(x => destinosPermitidos.has(x)) &&
      (!participantes || (remetentes.length === 1 && participantes.has(remetentes[0])));
  };
  const metadados = new Map<string, Meta>();
  const pastas = async () => await p.requisitar(`${base}/folders`) as Pasta[];
  const saidaOuEntrada = async (id: string): Promise<{ meta: Meta; enviada: boolean }> => {
    const cached = metadados.get(id);
    if (cached) return { meta: cached, enviada: false };
    identificador(id);
    // Não inferir "enviado" do aceite: procurar a mensagem na pasta oficial do provedor.
    const sent = (await pastas()).filter(f => f.folderType?.toLowerCase() === "sent");
    for (const f of sent) {
      const itens = await p.requisitar(`${base}/messages/view?folderId=${identificador(String(f.folderId))}&limit=200&includesent=true`) as Meta[];
      const m = itens.find(x => String(x.messageId) === id);
      if (m) {
        const remetentes = enderecos(m.fromAddress ?? "");
        if (remetentes.length !== 1 || !permitidos.has(remetentes[0])) throw new Error("zoho_saida_de_outro_remetente");
        return { meta: m, enviada: true };
      }
    }
    throw new Error("zoho_saida_ainda_nao_localizada_na_pasta_enviados");
  };
  return {
    provedor: "zoho",
    endereco: async () => p.enderecoPrincipal,
    async listarNovas({ max, historyId }) {
      const inbox = (await pastas()).filter(f => f.folderType?.toLowerCase() === "inbox");
      if (!inbox.length) throw new Error("zoho_pasta_entrada_nao_identificada");
      const cursor: { tempo: number; id: string } = historyId ? JSON.parse(historyId) : { tempo: 0, id: "0" };
      if (!Number.isSafeInteger(cursor.tempo) || cursor.tempo < 0 || !/^\d+$/.test(cursor.id)) throw new Error("zoho_cursor_invalido");
      const posterior = (m: Meta) => {
        const tempo = Number(m.receivedTime);
        if (!Number.isSafeInteger(tempo) || tempo <= 0) throw new Error("zoho_data_da_mensagem_indisponivel");
        return tempo > cursor.tempo || (tempo === cursor.tempo && BigInt(identificador(m.messageId)) > BigInt(cursor.id));
      };
      const novas: Meta[] = [];
      const ids: string[] = [];
      for (const f of inbox) {
        let completo = false;
        for (let pagina = 0; pagina < 10; pagina++) {
          const itens = await p.requisitar(`${base}/messages/view?folderId=${identificador(f.folderId)}&limit=200&start=${pagina * 200 + 1}&sortBy=date&sortorder=false&includeto=true`) as Meta[];
          for (const item of itens) {
          // Uma caixa física pode ter aliases; nunca ingerir mensagem de outro departamento/clínica por acidente.
            identificador(item.messageId); identificador(item.folderId);
            if (posterior(item) && entradaPermitida(item)) novas.push(item);
          }
          if (itens.length < 200 || itens.some(m => !posterior(m))) { completo = true; break; }
        }
        if (!completo) throw new Error("zoho_fila_excede_limite_requer_conferencia");
      }
      novas.sort((a,b) => Number(a.receivedTime) - Number(b.receivedTime) || (BigInt(a.messageId) < BigInt(b.messageId) ? -1 : 1));
      const lote = novas.slice(0, Math.max(1, Math.min(max, 200)));
      for (const item of lote) {
        const id = `${item.folderId}:${item.messageId}`; metadados.set(id, item); ids.push(id);
      }
      const ultimo = lote.at(-1);
      return { ids, historyId: ultimo ? JSON.stringify({tempo:Number(ultimo.receivedTime),id:String(ultimo.messageId)}) : historyId };
    },
    async obter(id) {
      let encontrado = metadados.get(id);
      let enviada = false;
      if (!encontrado && /^\d+:\d+$/.test(id)) {
        const [folderId, messageId] = id.split(":");
        encontrado = await p.requisitar(`${base}/folders/${folderId}/messages/${messageId}/details`) as Meta;
        if (String(encontrado.messageId) !== messageId || String(encontrado.folderId) !== folderId) throw new Error("zoho_mensagem_divergente");
      }
      if (!encontrado) { const r = await saidaOuEntrada(id); encontrado = r.meta; enviada = r.enviada; }
      const m = encontrado;
      if (!enviada && !entradaPermitida(m)) throw new Error("zoho_destinatario_fora_do_escopo");
      const conteudo = await p.requisitar(`${base}/folders/${identificador(String(m.folderId))}/messages/${identificador(String(m.messageId))}/content`) as { content?: string };
      if (typeof conteudo.content !== "string") throw new Error("zoho_conteudo_indisponivel");
      return {
        // Referência opaca da mensagem original; o adaptador a traduz para o endpoint oficial de resposta.
        id, threadId: `${m.folderId}:${m.messageId}`, internalDate: m.receivedTime,
        labelIds: enviada ? ["SENT"] : ["INBOX"], payload: {
          mimeType: "text/html",
          headers: [{ name: "From", value: textoCabecalho(m.fromAddress) }, { name: "To", value: textoCabecalho(m.toAddress) },
            { name: "Cc", value: textoCabecalho(m.ccAddress ?? "") }, { name: "Subject", value: m.subject ?? "" }],
          body: { data: Buffer.from(conteudo.content).toString("base64url") },
        },
      } satisfies MensagemGmailApi;
    },
    async enviar(o) {
      const remetente = (o.from ?? p.destinatarioInstitucional).trim().toLowerCase();
      if (!permitidos.has(remetente)) return { success: false, error: "zoho_remetente_nao_autorizado" };
      if (!/^[^\s,;<>@]+@[^\s,;<>@]+$/.test(o.to)) return { success: false, error: "zoho_destino_invalido" };
      // Antes de subir qualquer byte ao provedor, reconferir supervisor, destinatário e escopo.
      await p.autorizarEnvio(o.to.toLowerCase());
      const anexos: { storeName: string; attachmentName: string; attachmentPath: string }[] = [];
      for (const a of o.attachments ?? []) {
        const nome = a.filename.replace(/[\\/\r\n]/g, "_");
        const r = await p.requisitar(`${base}/messages/attachments?fileName=${encodeURIComponent(nome)}&isInline=false`,
          { method: "POST", body: new Uint8Array(a.content), contentType: a.contentType }) as Partial<(typeof anexos)[number]>;
        if (!r.storeName || !r.attachmentName || !r.attachmentPath) throw new Error("zoho_anexo_nao_confirmado");
        anexos.push({ storeName: r.storeName, attachmentName: r.attachmentName, attachmentPath: r.attachmentPath });
      }
      const origem = o.threadId && /^\d+:\d+$/.test(o.threadId) ? o.threadId.split(":")[1] : null;
      const r = await p.requisitar(`${base}/messages${origem ? `/${origem}` : ""}`, { method: "POST", contentType: "application/json",
        body: JSON.stringify({ fromAddress: remetente, toAddress: o.to, subject: o.subject, content: o.html,
          mailFormat: "html", encoding: "UTF-8", ...(origem ? { action: "reply" } : {}),
          ...(anexos.length ? { attachments: anexos } : {}) }) }) as { messageId?: string | number; threadId?: string | number };
      // Resposta perdida ou sem identificador não autoriza uma repetição automática.
      if (!r.messageId) throw new Error("zoho_envio_sem_identificador_confirmar_no_provedor");
      return { success: true, messageId: identificador(r.messageId), threadId: origem ? o.threadId : r.threadId ? identificador(r.threadId) : undefined };
    },
  };
}
