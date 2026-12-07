/**
 * Dados de hidratação dos cadernos jurídicos a partir de DADOS REAIS
 * (empresa, unidade, profissional, cliente e protocolo). Nada é inventado:
 * campo sem origem fica vazio e entra em `ausentes`, e o caderno que o usa
 * não deve ser emitido.
 */

export interface EntradaHidratacao {
  protocolo: { titulo: string; startDate: string | null; totalSessions: number | null; totalValue: number | null; empresaId: number | null };
  cliente: { name: string; cpf: string | null; email: string | null; phone: string | null; birthDate: string | null; empresaId: number | null } | null;
  profissional: { name: string; crm: string | null; registrationNumber: string | null } | null;
  empresa: { nome: string; nomeFantasia: string | null; endereco: string | null; numero: string | null; bairro: string | null; cidade: string | null; estado: string | null; emailGeral: string | null } | null;
  /** Unidade (local) do protocolo, quando casada por nome dentro da mesma empresa. */
  local: { name: string; address: string | null; logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; estado: string | null } | null;
  substanciasTexto: string;
  viasTexto: string;
}

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
const data = (iso: string | null | undefined) => (iso ? new Date(iso + "T12:00:00").toLocaleDateString("pt-BR") : "");
const juntar = (...p: Array<string | null | undefined>) => p.map((x) => (x ?? "").trim()).filter(Boolean).join(", ");

/** CRM e UF: o número do registro pode vir como "123456/SP"; UF nunca é presumida. */
export function separarRegistro(bruto: string | null | undefined): { numero: string; uf: string } {
  const t = (bruto ?? "").trim();
  const m = t.match(/^(?:CRM)?\s*([0-9.]+)\s*[\/\-\s]\s*([A-Za-z]{2})$/i);
  if (m) return { numero: m[1]!, uf: m[2]!.toUpperCase() };
  return { numero: /^[0-9.]+$/.test(t) ? t : "", uf: "" };
}

export function montarHidratacao(e: EntradaHidratacao): { dados: Record<string, string>; ausentes: string[]; bloqueios: string[] } {
  const bloqueios: string[] = [];
  if (!e.protocolo.empresaId) bloqueios.push("protocolo_sem_empresa");
  if (e.cliente && e.protocolo.empresaId && e.cliente.empresaId !== e.protocolo.empresaId) bloqueios.push("cliente_de_outra_empresa");

  const reg = separarRegistro(e.profissional?.registrationNumber || e.profissional?.crm);
  const l = e.local;
  const em = e.empresa;
  const enderecoLocal = l ? (l.address?.trim() || juntar(l.logradouro, l.numero, l.bairro, l.cidade, l.estado)) : "";
  const enderecoEmpresa = em ? juntar(em.endereco, em.numero, em.bairro, em.cidade, em.estado) : "";
  const valor = e.protocolo.totalValue && e.protocolo.totalValue > 0 ? brl(e.protocolo.totalValue) : "";
  const sessoes = e.protocolo.totalSessions && e.protocolo.totalSessions > 0 ? String(e.protocolo.totalSessions) : "";

  const dados: Record<string, string> = {
    "cliente.nome": e.cliente?.name ?? "",
    "cliente.cpf": e.cliente?.cpf ?? "",
    "cliente.dataNascimento": data(e.cliente?.birthDate),
    "cliente.email": e.cliente?.email ?? "",
    "cliente.telefone": e.cliente?.phone ?? "",
    "medico.nome": e.profissional?.name ?? "",
    "medico.crm": reg.numero,
    "medico.uf": reg.uf,
    "protocolo.titulo": e.protocolo.titulo,
    "protocolo.substancias": e.substanciasTexto,
    "protocolo.vias": e.viasTexto,
    "protocolo.dataInicio": data(e.protocolo.startDate),
    "protocolo.totalSessoes": sessoes,
    "protocolo.sessoes": sessoes,
    "protocolo.valorTotal": valor,
    "protocolo.valor": valor,
    "clinica.nome": (l?.name || em?.nomeFantasia || em?.nome || "").trim(),
    "clinica.endereco": enderecoLocal || enderecoEmpresa,
    "clinica.email": em?.emailGeral ?? "",
    "data.hoje": new Date().toLocaleDateString("pt-BR"),
    // Sem origem cadastrada: nunca presumir PIX nem parcela única.
    "pagamento.metodo": "",
    "pagamento.parcelas": "",
  };
  const ausentes = Object.entries(dados).filter(([, v]) => !v.trim()).map(([k]) => k);
  return { dados, ausentes, bloqueios };
}

/** Chaves {{...}} que o corpo do caderno usa e que ficariam sem valor no PDF. */
export function placeholdersAusentes(corpoHtml: string, dados: Record<string, string>): string[] {
  const usados = new Set([...corpoHtml.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)].map((m) => m[1]!));
  return [...usados].filter((k) => !(dados[k] ?? "").trim());
}
