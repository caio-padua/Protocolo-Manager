/**
 * PAX MEMBER — serviço de identidade cadastral (módulo portátil).
 * Regras que não podem ser quebradas:
 *  - aceite só nasce de ação do próprio titular (PAXCARE autenticado, link com prova de identidade ou terminal presencial);
 *    nenhum caminho de funcionário aceita pelo paciente; abrir/entregar/silêncio nunca é aceite;
 *  - conhecer CPF, nome, nascimento e telefone NÃO é autorização;
 *  - nada aqui lê ou concede prontuário, exame, agenda ou financeiro;
 *  - nunca apaga: revogar marca estado e data; decisões são append-only.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirPaxMember } from "./schema";
import { INSTITUTOS_IDS } from "./catalogo";
import { renderizarTermo, TERMO_VERSAO, CLAUSULAS, type EmpresaTermo, type DadosTermo } from "./termo";

type Linhas<T> = { rows: T[] };
const rows = async <T>(q: SQL): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;
const um = async <T>(q: SQL): Promise<T | undefined> => (await rows<T>(q))[0];

// Arrays do Postgres: o drizzle expande array JS em tupla, então montamos ARRAY[...] explicitamente.
export const arrI = (a: number[]): SQL => a.length ? sql`ARRAY[${sql.join(a.map((x) => sql`${x}`), sql`, `)}]::int[]` : sql`'{}'::int[]`;
export const arrT = (a: string[]): SQL => a.length ? sql`ARRAY[${sql.join(a.map((x) => sql`${x}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;

export class ErroMember extends Error {
  constructor(public readonly http: number, public readonly codigo: string, mensagem: string) { super(mensagem); }
}

// ------------------------------------------------------------------ identificação
const segredo = (): string => { const s = process.env["SESSION_SECRET"]; if (!s) throw new Error("SESSION_SECRET ausente"); return s; };
export const soDigitos = (v: unknown): string => String(v ?? "").replace(/\D/g, "");
export const hashCpf = (d: string): string => createHmac("sha256", segredo()).update(`paxmember|cpf|${d}`).digest("hex");
export const hashToken = (t: string): string => createHash("sha256").update(t).digest("hex");
export const mascaraCpf = (d: string): string => `***.***.***-${d.slice(9, 11)}`;
export function cpfValido(d: string): boolean {
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
/** DD/MM/AAAA ou AAAA-MM-DD (ou /) -> DDMMAAAA. Vazio se não for data. */
export function nascimentoNorm(v: unknown): string {
  const s = String(v ?? "").trim(); const d = soDigitos(s);
  if (d.length !== 8) return "";
  return /^\d{4}[-/]/.test(s) ? d.slice(6, 8) + d.slice(4, 6) + d.slice(0, 4) : d;
}
const primeiroNome = (n: string) => n.trim().split(/\s+/)[0] ?? "";
const novoPaxId = (): string => `PAX-${randomBytes(5).toString("hex").toUpperCase()}`;
const novoToken = (): string => randomBytes(32).toString("base64url");

export async function evento(tipo: string, ator: string, d: { pedidoId?: number | null; identidadeId?: number | null; clientId?: number | null; empresaId?: number | null; detalhe?: object }) {
  await db.execute(sql`INSERT INTO pax_member_eventos (tipo, pedido_id, identidade_id, client_id, empresa_id, ator, detalhe)
    VALUES (${tipo}, ${d.pedidoId ?? null}, ${d.identidadeId ?? null}, ${d.clientId ?? null}, ${d.empresaId ?? null}, ${ator}, ${JSON.stringify(d.detalhe ?? {})}::jsonb)`);
}

// ------------------------------------------------------------------ empresas e termo
type EmpresaRow = { id: number; razao_social: string | null; nome: string; cnpj: string | null; endereco: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null; estado: string | null; cep: string | null; email_geral: string | null };
export async function carregarEmpresa(id: number): Promise<EmpresaTermo | null> {
  const e = await um<EmpresaRow>(sql`SELECT id, razao_social, nome, cnpj, endereco, numero, complemento, bairro, cidade, estado, cep, email_geral FROM empresas WHERE id=${id}`);
  return e ? { id: e.id, razaoSocial: e.razao_social, nome: e.nome, cnpj: e.cnpj, endereco: e.endereco, numero: e.numero, complemento: e.complemento, bairro: e.bairro, cidade: e.cidade, estado: e.estado, cep: e.cep, contatoPrivacidade: null } : null;
}
const OPERADOR = () => ({ razaoSocial: process.env["PAX_MEMBER_OPERADOR_RAZAO"] ?? "PADCOM", cnpj: process.env["PAX_MEMBER_OPERADOR_CNPJ"] ?? null });
export const hashBase = (): string => createHash("sha256").update(TERMO_VERSAO + CLAUSULAS.join("|")).digest("hex");

export async function termoParaPedido(p: { empresa_id: number; empresas_solicitadas: number[] }, titular: { nome: string; cpf: string }, paxId: string | null, extra: Partial<DadosTermo> = {}) {
  const inst = await carregarEmpresa(p.empresa_id); if (!inst) throw new ErroMember(404, "empresa", "Instituição não encontrada.");
  const ids = [...new Set([...p.empresas_solicitadas, ...INSTITUTOS_IDS])];
  const anexo = (await Promise.all(ids.map(carregarEmpresa))).filter((x): x is EmpresaTermo => !!x);
  const decisoes = [{ rotulo: "Adesão gratuita ao PAX Member", decisao: null }, ...p.empresas_solicitadas.map((id) => ({ rotulo: `Vínculo cadastral — ${anexo.find((a) => a.id === id)?.nome ?? id}`, decisao: null })),
    ...INSTITUTOS_IDS.filter((i) => !p.empresas_solicitadas.includes(i)).map((id) => ({ rotulo: `Vínculo cadastral — ${anexo.find((a) => a.id === id)?.nome ?? id}`, decisao: "NAO_SOLICITADO" as const })),
    { rotulo: "Reconhecimento na rede PAX (condição de membro e elegibilidade)", decisao: null }, { rotulo: "Vínculo com cada unidade PAX: decisão específica, só quando a unidade solicitar", decisao: "NAO_SOLICITADO" as const }, { rotulo: "Ofertas de entidades selecionadas", decisao: null }, { rotulo: "Canais para ofertas", decisao: null }] as DadosTermo["decisoes"];
  return renderizarTermo({ instituicao: inst, empresasAnexo: anexo, titularNome: titular.nome, cpfMascarado: mascaraCpf(titular.cpf), paxId, dataIso: new Date().toISOString(), operadorTecnologico: OPERADOR(), decisoes, ...extra });
}

// ------------------------------------------------------------------ preparação dos candidatos (idempotente)
export async function prepararCandidatos(opts: { empresas?: number[]; ator: string } = { ator: "sistema" }) {
  await garantirPaxMember();
  const alvo = opts.empresas?.length ? opts.empresas : [...INSTITUTOS_IDS];
  const clientes = await rows<{ id: number; empresa_id: number; cpf: string | null }>(sql`
    SELECT id, empresa_id, cpf FROM clients WHERE deleted_at IS NULL AND empresa_id = ANY(${arrI(alvo)})`);
  let novos = 0;
  for (let i = 0; i < clientes.length; i += 500) {
    const lote = clientes.slice(i, i + 500).map((c) => {
      const d = soDigitos(c.cpf); const estado = d === "" ? "sem_cpf" : cpfValido(d) ? "candidato" : "cpf_invalido";
      return { id: c.id, emp: c.empresa_id, hash: estado === "candidato" ? hashCpf(d) : null, estado };
    });
    const r = await db.execute(sql`
      INSERT INTO pax_member_candidatos (client_id, empresa_origem_id, cpf_hash, estado)
      SELECT x.id, x.emp, x.hash, x.estado FROM jsonb_to_recordset(${JSON.stringify(lote)}::jsonb) AS x(id int, emp int, hash text, estado text)
      ON CONFLICT (client_id) DO NOTHING RETURNING id`);
    novos += (r as unknown as Linhas<unknown>).rows.length;
  }
  // Conflito: o mesmo CPF em 2+ cadastros (entre todas as empresas). Só toca quem ainda é 'candidato'.
  const conf = await db.execute(sql`
    UPDATE pax_member_candidatos c SET estado='conflito_cpf', atualizado_em=NOW()
     WHERE c.estado='candidato' AND c.cpf_hash IN (SELECT cpf_hash FROM pax_member_candidatos WHERE cpf_hash IS NOT NULL GROUP BY 1 HAVING COUNT(*) > 1) RETURNING c.id`);
  await evento("preparacao", opts.ator, { detalhe: { empresas: alvo, lidos: clientes.length, novos, conflitos: (conf as unknown as Linhas<unknown>).rows.length } });
  return { lidos: clientes.length, novos, conflitosMarcados: (conf as unknown as Linhas<unknown>).rows.length };
}

// ------------------------------------------------------------------ localizar / reconhecer
export type ResultadoLocalizar =
  | { resultado: "cpf_invalido" }
  | { resultado: "nao_encontrado"; orientacao: string }
  | { resultado: "conflito"; orientacao: string }
  | { resultado: "existe_no_grupo"; orientacao: string }
  | { resultado: "sua_clinica"; clientId: number; nome: string; cpfMascarado: string; divergencia: boolean; status: StatusMember };

export async function statusMember(clientId: number, empresaId: number | null): Promise<StatusMember> {
  await garantirPaxMember();
  const c = await um<{ cpf: string | null }>(sql`SELECT cpf FROM clients WHERE id=${clientId}`);
  const d = soDigitos(c?.cpf);
  const idt = d && cpfValido(d) ? await um<{ id: number; pax_id: string; estado: string }>(sql`SELECT id, pax_id, estado FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)}`) : undefined;
  const ped = await um<{ estado: string; expira_em: string }>(sql`SELECT estado, expira_em FROM pax_member_pedidos WHERE client_id=${clientId} ${empresaId ? sql`AND empresa_id=${empresaId}` : sql``} ORDER BY id DESC LIMIT 1`);
  const form = idt ? await um<{ status: string }>(sql`SELECT status FROM pax_member_formalizacoes WHERE identidade_id=${idt.id} ORDER BY id DESC LIMIT 1`) : undefined;
  const venc = ped?.estado === "pendente" && new Date(ped.expira_em) < new Date();
  const pedidoEstado = !ped ? "nenhum" : venc ? "expirado" : ped.estado;
  const member: StatusMember["member"] = idt?.estado === "ativa" ? "ATIVO" : idt?.estado === "revogada" ? "REVOGADO" : pedidoEstado === "pendente" ? "CONVITE_PENDENTE" : pedidoEstado === "recusado" ? "RECUSOU" : "NAO_CONVIDADO";
  const zap = !idt ? "NAO_APLICAVEL" : form?.status === "ASSINADO" ? "ASSINADO" : form?.status === "RECUSADO" ? "RECUSADO" : "PENDENTE_DE_ASSINATURA";
  return { member, paxId: idt?.estado === "ativa" ? idt.pax_id : null, zapsign: zap, zapsignDetalhe: form?.status ?? null, ultimoPedido: pedidoEstado };
}
export type StatusMember = { member: "ATIVO" | "REVOGADO" | "CONVITE_PENDENTE" | "RECUSOU" | "NAO_CONVIDADO"; paxId: string | null; zapsign: "NAO_APLICAVEL" | "PENDENTE_DE_ASSINATURA" | "ASSINADO" | "RECUSADO"; zapsignDetalhe: string | null; ultimoPedido: string };

export async function localizar(p: { empresaId: number; cpf: string; nome?: string; nascimento?: string }): Promise<ResultadoLocalizar> {
  await garantirPaxMember();
  const d = soDigitos(p.cpf);
  if (!cpfValido(d)) return { resultado: "cpf_invalido" };
  const todos = await rows<{ id: number; empresa_id: number | null; name: string; birth_date: string | null }>(sql`
    SELECT id, empresa_id, name, birth_date FROM clients WHERE deleted_at IS NULL AND regexp_replace(coalesce(cpf,''),'[^0-9]','','g') = ${d}`);
  if (todos.length > 1) return { resultado: "conflito", orientacao: "Há divergência neste CPF. O caso foi para a fila de conferência da holding. Nenhum pedido pode ser criado." };
  if (todos.length === 0) {
    const idt = await um<{ id: number }>(sql`SELECT id FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)}`);
    return idt ? { resultado: "existe_no_grupo", orientacao: "Esta pessoa já é conhecida no grupo. Nenhum dado é mostrado antes da autorização dela." }
      : { resultado: "nao_encontrado", orientacao: "CPF sem cadastro. Faça o cadastro normal do cliente e volte aqui." };
  }
  const c = todos[0]!;
  if (c.empresa_id !== p.empresaId) return { resultado: "existe_no_grupo", orientacao: "Esta pessoa já é conhecida no grupo. Nenhum dado é mostrado antes da autorização dela." };
  const divNome = p.nome ? semAcento(p.nome) !== semAcento(c.name) : false;
  const divNasc = p.nascimento ? nascimentoNorm(p.nascimento) !== nascimentoNorm(c.birth_date) : false;
  return { resultado: "sua_clinica", clientId: c.id, nome: c.name, cpfMascarado: mascaraCpf(d), divergencia: divNome || divNasc, status: await statusMember(c.id, p.empresaId) };
}
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

// ------------------------------------------------------------------ pedidos
const CANAIS = ["paxcare", "email", "whatsapp", "telegram", "presencial"] as const;
export type Canal = (typeof CANAIS)[number];
const TTL_MIN: Record<Canal, number> = { paxcare: 7 * 1440, email: 7 * 1440, whatsapp: 7 * 1440, telegram: 7 * 1440, presencial: 120 };

export function textoMensagem(tipo: "convite" | "pedido_vinculo" | "formalizacao", d: { primeiroNome: string; instituto: string; finalidade?: string }): string {
  if (tipo === "convite") return `Olá, ${d.primeiroNome}! O ${d.instituto} convida você para o PAX Member, sem mensalidade nem compra obrigatória. Consulte as condições e confirme sua escolha pelo link seguro. Sua escolha não altera o atendimento contratado.`;
  if (tipo === "pedido_vinculo") return `Olá, ${d.primeiroNome}! O ${d.instituto} pede o seu vínculo cadastral no PAX Member. Finalidade: ${d.finalidade ?? "reconhecimento cadastral"}. A escolha é sua e é separada de qualquer outra. Exames, laudos e documentos médicos NÃO são liberados por este pedido. Abra o link seguro para ler e decidir.`;
  return `Olá, ${d.primeiroNome}! Sua decisão inicial no PAX Member foi registrada. Falta a conferência e a assinatura da formalização pelo link da ZapSign. A assinatura não cria opção que você não escolheu.`;
}

export async function criarPedido(p: { clientId: number; empresaId: number; empresasSolicitadas?: number[]; canal: Canal; por: string; docConferido?: { tipo: string } | null; permitidas: (id: number) => boolean; sintetico?: boolean }) {
  await garantirPaxMember();
  if (!CANAIS.includes(p.canal)) throw new ErroMember(400, "canal", "Canal inválido.");
  const sol = [...new Set(p.empresasSolicitadas?.length ? p.empresasSolicitadas : [p.empresaId])];
  for (const id of sol) {
    if (!p.permitidas(id)) throw new ErroMember(403, "empresa_nao_permitida", "Você não pode pedir vínculo em nome desta empresa.");
    const ok = await um<{ id: number }>(sql`SELECT id FROM empresas WHERE id=${id} AND ativa=true AND status='ATIVO' AND tipo='clinic'`);
    if (!ok) throw new ErroMember(404, "empresa", "Clínica inválida ou inativa.");
  }
  if (p.canal === "presencial" && !(p.docConferido?.tipo && p.docConferido.tipo.trim())) throw new ErroMember(400, "documento", "Presencial exige a conferência do documento de identidade.");
  const c = await um<{ id: number; name: string; cpf: string | null; empresa_id: number | null }>(sql`SELECT id, name, cpf, empresa_id FROM clients WHERE id=${p.clientId} AND deleted_at IS NULL`);
  if (!c) throw new ErroMember(404, "cliente", "Cliente não encontrado.");
  const d = soDigitos(c.cpf);
  if (!cpfValido(d)) throw new ErroMember(422, "sem_cpf", "Sem CPF válido não há como criar identidade.");
  const dup = await um<{ n: string }>(sql`SELECT COUNT(*) AS n FROM clients WHERE deleted_at IS NULL AND regexp_replace(coalesce(cpf,''),'[^0-9]','','g') = ${d}`);
  if (Number(dup?.n) > 1) throw new ErroMember(409, "conflito_cpf", "CPF repetido em mais de um cadastro. Resolva a divergência antes.");
  await db.execute(sql`INSERT INTO pax_member_candidatos (client_id, empresa_origem_id, cpf_hash, estado, sintetico) VALUES (${c.id}, ${c.empresa_id ?? p.empresaId}, ${hashCpf(d)}, 'candidato', ${p.sintetico ?? false}) ON CONFLICT (client_id) DO NOTHING`);

  const token = novoToken(); const exp = TTL_MIN[p.canal];
  // Reenvio/concorrência: o índice único parcial garante 1 pedido pendente por (cliente, empresa).
  const ins = await db.execute(sql`
    INSERT INTO pax_member_pedidos (client_id, empresa_id, empresas_solicitadas, finalidade, canal, token_hash, expira_em, criado_por, doc_conferido, sintetico)
    VALUES (${c.id}, ${p.empresaId}, ${arrI(sol)}, 'reconhecimento cadastral', ${p.canal}, ${hashToken(token)}, NOW() + make_interval(mins => ${exp}::int), ${p.por}, ${p.docConferido ? JSON.stringify(p.docConferido) : null}::jsonb, ${p.sintetico ?? false})
    ON CONFLICT (client_id, empresa_id) WHERE estado = 'pendente' DO NOTHING RETURNING id, expira_em`);
  let pedido = (ins as unknown as Linhas<{ id: number; expira_em: string }>).rows[0]; let reenvio = false;
  if (!pedido) {
    // Já havia pendente: troca o link (o anterior morre) em vez de duplicar.
    pedido = (await rows<{ id: number; expira_em: string }>(sql`
      UPDATE pax_member_pedidos SET token_hash=${hashToken(token)}, expira_em=NOW() + make_interval(mins => ${exp}::int), canal=${p.canal}, empresas_solicitadas=${arrI(sol)},
        doc_conferido=${p.docConferido ? JSON.stringify(p.docConferido) : null}::jsonb, reenvios=reenvios+1, tentativas_prova=0, bloqueado_ate=NULL
       WHERE client_id=${c.id} AND empresa_id=${p.empresaId} AND estado='pendente' RETURNING id, expira_em`))[0];
    reenvio = true;
  }
  if (!pedido) throw new ErroMember(409, "concorrencia", "Pedido em disputa. Tente de novo.");
  const emp = await carregarEmpresa(p.empresaId);
  if (p.canal !== "presencial") {
    await db.execute(sql`INSERT INTO pax_member_outbox (pedido_id, tipo, canal, texto) VALUES (${pedido.id}, 'convite', ${p.canal}, ${textoMensagem("convite", { primeiroNome: primeiroNome(c.name), instituto: emp?.nome ?? "Instituto" })})`);
    await db.execute(sql`INSERT INTO pax_member_outbox (pedido_id, tipo, canal, texto) VALUES (${pedido.id}, 'pedido_vinculo', ${p.canal}, ${textoMensagem("pedido_vinculo", { primeiroNome: primeiroNome(c.name), instituto: emp?.nome ?? "Instituto", finalidade: "reconhecimento cadastral" })})`);
  }
  await evento(reenvio ? "pedido_reenviado" : "pedido_criado", p.por, { pedidoId: pedido.id, clientId: c.id, empresaId: p.empresaId, detalhe: { canal: p.canal, solicitadas: sol, docConferido: p.docConferido?.tipo ?? null } });
  return { pedidoId: pedido.id, token, expiraEm: pedido.expira_em, reenvio, cpfMascarado: mascaraCpf(d), primeiroNome: primeiroNome(c.name) };
}

type PedidoRow = { id: number; client_id: number; empresa_id: number; empresas_solicitadas: number[]; canal: Canal; estado: string; expira_em: string; vencido: boolean; doc_conferido: unknown; tentativas_prova: number; bloqueado_ate: string | null; sintetico: boolean };
const SELECT_PEDIDO = sql`SELECT id, client_id, empresa_id, empresas_solicitadas, canal, estado, expira_em, (expira_em < NOW()) AS vencido, doc_conferido, tentativas_prova, bloqueado_ate, sintetico FROM pax_member_pedidos`;

async function pedidoPorToken(token: string): Promise<PedidoRow> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new ErroMember(404, "link", "Link inválido.");
  const p = await um<PedidoRow>(sql`${SELECT_PEDIDO} WHERE token_hash=${hashToken(token)}`);
  if (!p) throw new ErroMember(404, "link", "Link inválido ou substituído por um mais recente.");
  return p;
}
function validarAberto(p: PedidoRow) {
  if (p.estado !== "pendente") throw new ErroMember(410, "ja_decidido", p.estado === "aceito" || p.estado === "recusado" ? "Este pedido já foi respondido." : "Este pedido não está mais ativo.");
  if (p.vencido) throw new ErroMember(410, "expirado", "Este pedido expirou. Peça um novo à clínica.");
}

export async function verPedidoPorLink(token: string, ip: string | null) {
  const p = await pedidoPorToken(token); validarAberto(p);
  await evento("link_aberto", "titular_link", { pedidoId: p.id, clientId: p.client_id, empresaId: p.empresa_id, detalhe: { ip, aviso: "abrir não é aceite" } });
  const c = (await um<{ name: string; cpf: string | null }>(sql`SELECT name, cpf FROM clients WHERE id=${p.client_id}`))!;
  const termo = await termoParaPedido(p, { nome: primeiroNome(c.name), cpf: "00000000000" }, null, { cpfMascarado: "***.***.***-**" });
  return { pedidoId: p.id, canal: p.canal, expiraEm: p.expira_em, primeiroNome: primeiroNome(c.name), exigeConferenciaDocumento: p.canal === "presencial", itens: itensDoPedido(p), termo: termoPublico(termo), empresas: await empresasDoPedido(p) };
}
const termoPublico = (t: Awaited<ReturnType<typeof termoParaPedido>>) => ({ versao: t.versao, titulo: t.titulo, identificacao: t.identificacao, clausulas: t.clausulas, declaracao: t.declaracao, bases: t.bases, anexo: t.anexo, pendencias: t.pendencias, emissivel: t.emissivel, rodape: t.rodape });
async function empresasDoPedido(p: PedidoRow) {
  const ids = [...new Set([...p.empresas_solicitadas, ...INSTITUTOS_IDS])];
  return (await Promise.all(ids.map(carregarEmpresa))).filter((x): x is EmpresaTermo => !!x).map((e) => ({ id: e.id, nome: e.nome, razaoSocial: e.razaoSocial, cnpj: e.cnpj, solicitada: p.empresas_solicitadas.includes(e.id) }));
}
function itensDoPedido(p: PedidoRow) {
  return [{ item: "adesao", empresaId: null as number | null, estado: "ESCOLHER" }, ...p.empresas_solicitadas.map((id) => ({ item: "vinculo", empresaId: id as number | null, estado: "ESCOLHER" })),
    ...INSTITUTOS_IDS.filter((i) => !p.empresas_solicitadas.includes(i)).map((id) => ({ item: "vinculo", empresaId: id as number | null, estado: "NAO_SOLICITADO" })),
    { item: "reconhecimento", empresaId: null, estado: "ESCOLHER" }, { item: "ofertas", empresaId: null, estado: "ESCOLHER" }, { item: "canais", empresaId: null, estado: "ESCOLHER" }];
}

// ------------------------------------------------------------------ decisão (somente o titular)
export type Escolhas = { adesao?: "SIM" | "NAO"; vinculos?: Record<string, "SIM" | "NAO">; reconhecimento?: "SIM" | "NAO"; ofertas?: "SIM" | "NAO"; canais?: string[] };
const CANAIS_OFERTA = ["email", "whatsapp", "telegram"];
export type Prova = { metodo: "paxcare_autenticado" } | { metodo: "link"; cpf: string; nascimento: string };

export async function decidir(p: { pedidoId?: number; token?: string; clientIdAutenticado?: number; prova: Prova; leuTermo: boolean; escolhas: Escolhas; ip: string | null; dispositivo: string | null; sintetico?: boolean }) {
  await garantirPaxMember();
  if (!p.leuTermo) throw new ErroMember(400, "leitura", "Leia o termo e confirme a leitura para escolher.");
  const ped = p.token ? await pedidoPorToken(p.token) : await um<PedidoRow>(sql`${SELECT_PEDIDO} WHERE id=${p.pedidoId ?? 0} AND client_id=${p.clientIdAutenticado ?? 0}`);
  if (!ped) throw new ErroMember(404, "pedido", "Pedido não encontrado.");
  validarAberto(ped);
  const c = (await um<{ id: number; name: string; cpf: string | null; birth_date: string | null }>(sql`SELECT id, name, cpf, birth_date FROM clients WHERE id=${ped.client_id}`))!;
  const cpfD = soDigitos(c.cpf);
  if (p.prova.metodo === "link") {
    if (ped.bloqueado_ate && new Date(ped.bloqueado_ate) > new Date()) throw new ErroMember(429, "bloqueado", "Muitas tentativas. Aguarde alguns minutos.");
    if (ped.canal === "presencial" && !ped.doc_conferido) throw new ErroMember(403, "documento", "Falta a conferência do documento pela recepção.");
    const ok = soDigitos(p.prova.cpf) === cpfD && nascimentoNorm(p.prova.nascimento) !== "" && nascimentoNorm(p.prova.nascimento) === nascimentoNorm(c.birth_date);
    if (!ok) {
      await db.execute(sql`UPDATE pax_member_pedidos SET tentativas_prova=tentativas_prova+1, bloqueado_ate=CASE WHEN tentativas_prova+1 >= 5 THEN NOW() + interval '15 minutes' ELSE bloqueado_ate END WHERE id=${ped.id}`);
      await evento("prova_falhou", "titular_link", { pedidoId: ped.id, clientId: ped.client_id, detalhe: { ip: p.ip } });
      throw new ErroMember(403, "prova", "Não consegui confirmar que é você. Confira CPF e data de nascimento.");
    }
  } else if (p.clientIdAutenticado !== ped.client_id) throw new ErroMember(403, "prova", "Sessão não corresponde ao pedido.");

  // Validação: cada item pedido precisa de resposta explícita. Sem padrão.
  const e = p.escolhas;
  if (e.adesao !== "SIM" && e.adesao !== "NAO") throw new ErroMember(400, "escolha", "Responda a adesão com SIM ou NÃO.");
  const vin: Record<number, "SIM" | "NAO"> = {};
  if (e.adesao === "SIM") for (const id of ped.empresas_solicitadas) {
    const v = e.vinculos?.[String(id)]; if (v !== "SIM" && v !== "NAO") throw new ErroMember(400, "escolha", "Responda o vínculo de cada empresa com SIM ou NÃO.");
    vin[id] = v;
  }
  if (e.adesao === "SIM" && e.reconhecimento !== "SIM" && e.reconhecimento !== "NAO") throw new ErroMember(400, "escolha", "Responda o reconhecimento na rede PAX com SIM ou NÃO.");
  if (e.adesao === "SIM" && e.ofertas !== "SIM" && e.ofertas !== "NAO") throw new ErroMember(400, "escolha", "Responda as ofertas com SIM ou NÃO.");
  const canais = (e.canais ?? []).filter((x) => CANAIS_OFERTA.includes(x));
  if (e.adesao === "SIM" && e.ofertas === "SIM" && canais.length === 0) throw new ErroMember(400, "escolha", "Escolha ao menos um canal para receber ofertas.");

  const termo = await termoParaPedido(ped, { nome: c.name, cpf: cpfD }, null);
  const hash = termo.hash; const versao = termo.versao;
  const evid = { ip: p.ip, dispositivo: p.dispositivo, metodo: p.prova.metodo, docConferido: ped.doc_conferido ?? null, hashBase: hashBase(), leuTermo: true };

  return await db.transaction(async (tx) => {
    // Atômico: só uma resposta vence (reenvio, duplo clique e abas concorrentes).
    const claim = (await tx.execute(sql`UPDATE pax_member_pedidos SET estado=${e.adesao === "SIM" ? "aceito" : "recusado"}, decidido_em=NOW() WHERE id=${ped.id} AND estado='pendente' AND expira_em > NOW() RETURNING id`)) as unknown as Linhas<{ id: number }>;
    if (!claim.rows[0]) throw new ErroMember(409, "ja_decidido", "Este pedido já foi respondido.");
    let identidadeId: number | null = null; let paxId: string | null = null;
    if (e.adesao === "SIM") {
      const h = hashCpf(cpfD);
      await tx.execute(sql`INSERT INTO pax_member_identidades (pax_id, cpf_hash, cpf_mascarado, nome, nascimento, verificado_metodo, sintetico)
        VALUES (${novoPaxId()}, ${h}, ${mascaraCpf(cpfD)}, ${c.name}, ${c.birth_date}, ${p.prova.metodo === "link" ? `link_${ped.canal}` : "paxcare_autenticado"}, ${ped.sintetico || (p.sintetico ?? false)})
        ON CONFLICT (cpf_hash) DO NOTHING`);
      await tx.execute(sql`UPDATE pax_member_identidades SET estado='ativa' WHERE cpf_hash=${h} AND estado='revogada'`);
      const idt = ((await tx.execute(sql`SELECT id, pax_id FROM pax_member_identidades WHERE cpf_hash=${h}`)) as unknown as Linhas<{ id: number; pax_id: string }>).rows[0]!;
      identidadeId = idt.id; paxId = idt.pax_id;
      await tx.execute(sql`UPDATE pax_member_identidades SET reconhece_rede=${e.reconhecimento === "SIM"}, reconhecimento_em=CASE WHEN ${e.reconhecimento === "SIM"} THEN NOW() ELSE NULL END WHERE id=${idt.id}`);
      await tx.execute(sql`UPDATE pax_member_candidatos SET atualizado_em=NOW() WHERE client_id=${c.id}`);
      for (const [emp, v] of Object.entries(vin)) if (v === "SIM") {
        await tx.execute(sql`INSERT INTO pax_member_vinculos (identidade_id, client_id, empresa_id, pedido_id, sintetico) VALUES (${idt.id}, ${c.id}, ${Number(emp)}, ${ped.id}, ${ped.sintetico})
          ON CONFLICT (identidade_id, empresa_id) DO UPDATE SET estado='ativo', revogado_em=NULL, pedido_id=EXCLUDED.pedido_id, client_id=EXCLUDED.client_id`);
      }
      await tx.execute(sql`INSERT INTO pax_member_preferencias (identidade_id, ofertas, canais) VALUES (${idt.id}, ${e.ofertas === "SIM"}, ${arrT(e.ofertas === "SIM" ? canais : [])})
        ON CONFLICT (identidade_id) DO UPDATE SET ofertas=EXCLUDED.ofertas, canais=EXCLUDED.canais, atualizado_em=NOW()`);
      const cfg = configuracaoZapsign(termo.pendencias);
      await tx.execute(sql`INSERT INTO pax_member_formalizacoes (identidade_id, pedido_id, termo_versao, status, alerta, sintetico)
        VALUES (${idt.id}, ${ped.id}, ${versao}, ${cfg.pronta ? "PENDENTE_ASSINATURA" : "PENDENTE_CONFIGURACAO"}, ${cfg.pronta ? null : cfg.pendencias.join(" | ")}, ${ped.sintetico})
        ON CONFLICT (identidade_id, termo_versao) WHERE status NOT IN ('ASSINADO','RECUSADO') DO NOTHING`);
    }
    const grava = async (item: string, empresaId: number | null, decisao: "SIM" | "NAO" | "NAO_SOLICITADO") =>
      tx.execute(sql`INSERT INTO pax_member_decisoes (pedido_id, identidade_id, client_id, item, empresa_id, decisao, termo_versao, termo_hash, canal, evidencia)
        VALUES (${ped.id}, ${identidadeId}, ${c.id}, ${item}, ${empresaId}, ${decisao}, ${versao}, ${hash}, ${ped.canal}, ${JSON.stringify(evid)}::jsonb)`);
    await grava("adesao", null, e.adesao!);
    for (const id of ped.empresas_solicitadas) await grava("vinculo", id, e.adesao === "SIM" ? vin[id]! : "NAO");
    for (const id of INSTITUTOS_IDS) if (!ped.empresas_solicitadas.includes(id)) await grava("vinculo", id, "NAO_SOLICITADO");
    await grava("reconhecimento", null, e.adesao === "SIM" ? e.reconhecimento! : "NAO");
    await grava("ofertas", null, e.adesao === "SIM" ? e.ofertas! : "NAO");
    await grava("canais", null, e.adesao === "SIM" && e.ofertas === "SIM" ? "SIM" : "NAO");
    await tx.execute(sql`INSERT INTO pax_member_eventos (tipo, pedido_id, identidade_id, client_id, empresa_id, ator, detalhe)
      VALUES (${e.adesao === "SIM" ? "aceite" : "recusa"}, ${ped.id}, ${identidadeId}, ${c.id}, ${ped.empresa_id}, ${p.prova.metodo === "link" ? "titular_link" : "titular_paxcare"}, ${JSON.stringify({ canal: ped.canal, termoHash: hash })}::jsonb)`);
    return { estado: e.adesao === "SIM" ? "aceito" : "recusado", paxId, vinculosAtivos: Object.entries(vin).filter(([, v]) => v === "SIM").map(([k]) => Number(k)) };
  });
}

// ------------------------------------------------------------------ revogação (titular autenticado)
export async function revogar(p: { clientId: number; alvo: "adesao" | "vinculo" | "reconhecimento"; empresaId?: number; ip: string | null }) {
  await garantirPaxMember();
  const c = await um<{ cpf: string | null }>(sql`SELECT cpf FROM clients WHERE id=${p.clientId}`);
  const d = soDigitos(c?.cpf); if (!cpfValido(d)) throw new ErroMember(404, "identidade", "Identidade não encontrada.");
  const idt = await um<{ id: number }>(sql`SELECT id FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)} AND estado='ativa'`);
  if (!idt) throw new ErroMember(404, "identidade", "Adesão ativa não encontrada.");
  const regra = { versao: TERMO_VERSAO, hash: hashBase() };
  const marca = async (item: string, empresaId: number | null) => db.execute(sql`INSERT INTO pax_member_decisoes (identidade_id, client_id, acao, item, empresa_id, decisao, termo_versao, termo_hash, canal, evidencia)
    VALUES (${idt.id}, ${p.clientId}, 'revogacao', ${item}, ${empresaId}, 'NAO', ${regra.versao}, ${regra.hash}, 'paxcare', ${JSON.stringify({ ip: p.ip, metodo: "paxcare_autenticado" })}::jsonb)`);
  if (p.alvo === "reconhecimento") {
    await db.execute(sql`UPDATE pax_member_identidades SET reconhece_rede=FALSE, reconhecimento_em=NULL WHERE id=${idt.id}`);
    await marca("reconhecimento", null);
  } else if (p.alvo === "vinculo") {
    if (!p.empresaId) throw new ErroMember(400, "empresa", "Informe a empresa.");
    const r = (await db.execute(sql`UPDATE pax_member_vinculos SET estado='revogado', revogado_em=NOW() WHERE identidade_id=${idt.id} AND empresa_id=${p.empresaId} AND estado='ativo' RETURNING id`)) as unknown as Linhas<unknown>;
    if (!r.rows.length) throw new ErroMember(404, "vinculo", "Vínculo ativo não encontrado.");
    await marca("vinculo", p.empresaId);
  } else {
    await db.execute(sql`UPDATE pax_member_vinculos SET estado='revogado', revogado_em=NOW() WHERE identidade_id=${idt.id} AND estado='ativo'`);
    await db.execute(sql`UPDATE pax_member_identidades SET estado='revogada', reconhece_rede=FALSE WHERE id=${idt.id}`);
    await db.execute(sql`UPDATE pax_member_unidade_vinculos SET estado='revogado', revogado_em=NOW() WHERE identidade_id=${idt.id} AND estado IN ('ativo','pendente')`);
    await db.execute(sql`UPDATE pax_member_preferencias SET ofertas=FALSE, canais='{}', atualizado_em=NOW() WHERE identidade_id=${idt.id}`);
    await marca("adesao", null);
    await (await import("./paxone")).encerrarPorRevogacao(idt.id);
  }
  await evento("revogacao", "titular_paxcare", { identidadeId: idt.id, clientId: p.clientId, empresaId: p.empresaId ?? null, detalhe: { alvo: p.alvo } });
  return { ok: true };
}

export async function salvarPreferencias(p: { clientId: number; ofertas: boolean; canais: string[] }) {
  const c = await um<{ cpf: string | null }>(sql`SELECT cpf FROM clients WHERE id=${p.clientId}`);
  const d = soDigitos(c?.cpf);
  const idt = cpfValido(d) ? await um<{ id: number }>(sql`SELECT id FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)} AND estado='ativa'`) : undefined;
  if (!idt) throw new ErroMember(404, "identidade", "Adesão ativa não encontrada.");
  const canais = p.canais.filter((x) => CANAIS_OFERTA.includes(x));
  if (p.ofertas && canais.length === 0) throw new ErroMember(400, "canais", "Escolha ao menos um canal.");
  await db.execute(sql`INSERT INTO pax_member_preferencias (identidade_id, ofertas, canais) VALUES (${idt.id}, ${p.ofertas}, ${arrT(p.ofertas ? canais : [])})
    ON CONFLICT (identidade_id) DO UPDATE SET ofertas=EXCLUDED.ofertas, canais=EXCLUDED.canais, atualizado_em=NOW()`);
  await db.execute(sql`INSERT INTO pax_member_decisoes (identidade_id, client_id, acao, item, decisao, termo_versao, termo_hash, canal, evidencia)
    VALUES (${idt.id}, ${p.clientId}, 'alteracao', 'ofertas', ${p.ofertas ? "SIM" : "NAO"}, ${TERMO_VERSAO}, ${hashBase()}, 'paxcare', ${JSON.stringify({ canais })}::jsonb)`);
  return { ok: true };
}

// ------------------------------------------------------------------ carteira do titular (PAXCARE)
export async function carteira(clientId: number) {
  await garantirPaxMember();
  const c = await um<{ name: string; cpf: string | null }>(sql`SELECT name, cpf FROM clients WHERE id=${clientId}`);
  if (!c) throw new ErroMember(404, "cliente", "Cliente não encontrado.");
  const d = soDigitos(c.cpf); const valido = cpfValido(d);
  const idt = valido ? await um<{ id: number; pax_id: string; estado: string; verificado_em: string; reconhece_rede: boolean }>(sql`SELECT id, pax_id, estado, verificado_em, reconhece_rede FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)}`) : undefined;
  const pedidos = await rows<PedidoRow & { empresa_nome: string }>(sql`SELECT p.id, p.client_id, p.empresa_id, p.empresas_solicitadas, p.canal, p.estado, p.expira_em, (p.expira_em < NOW()) AS vencido, p.doc_conferido, p.tentativas_prova, p.bloqueado_ate, p.sintetico, e.nome AS empresa_nome
    FROM pax_member_pedidos p JOIN empresas e ON e.id=p.empresa_id WHERE p.client_id=${clientId} ORDER BY p.id DESC LIMIT 50`);
  const vinculos = idt ? await rows<{ empresa_id: number; nome: string; estado: string; criado_em: string; revogado_em: string | null }>(sql`
    SELECT v.empresa_id, e.nome, v.estado, v.criado_em, v.revogado_em FROM pax_member_vinculos v JOIN empresas e ON e.id=v.empresa_id WHERE v.identidade_id=${idt.id} ORDER BY v.id`) : [];
  const pref = idt ? await um<{ ofertas: boolean; canais: string[] }>(sql`SELECT ofertas, canais FROM pax_member_preferencias WHERE identidade_id=${idt.id}`) : undefined;
  const form = idt ? await um<{ id: number; status: string; alerta: string | null; termo_versao: string }>(sql`SELECT id, status, alerta, termo_versao FROM pax_member_formalizacoes WHERE identidade_id=${idt.id} ORDER BY id DESC LIMIT 1`) : undefined;
  const st = await statusMember(clientId, null);
  return {
    nome: c.name, cpfMascarado: valido ? mascaraCpf(d) : null, cpfValido: valido,
    identidade: idt ? { paxId: idt.pax_id, estado: idt.estado, desde: idt.verificado_em, reconhecimentoRede: idt.reconhece_rede } : null, status: st,
    pedidos: pedidos.map((x) => ({ id: x.id, empresaId: x.empresa_id, empresa: x.empresa_nome, canal: x.canal, estado: x.estado === "pendente" && x.vencido ? "expirado" : x.estado, expiraEm: x.expira_em, empresasSolicitadas: x.empresas_solicitadas })),
    vinculos: vinculos.map((v) => ({ empresaId: v.empresa_id, empresa: v.nome, estado: v.estado, desde: v.criado_em, revogadoEm: v.revogado_em })),
    preferencias: pref ? { ofertas: pref.ofertas, canais: pref.canais } : { ofertas: false, canais: [] },
    formalizacao: form ? { status: form.status, alerta: form.alerta, termoVersao: form.termo_versao } : null,
    aviso: "A adesão ao PAX Member é separada dos planos Silver/Gold e não libera exames, laudos ou documentos médicos.",
  };
}
export async function termoDoPedidoAutenticado(clientId: number, pedidoId: number) {
  const ped = await um<PedidoRow>(sql`${SELECT_PEDIDO} WHERE id=${pedidoId} AND client_id=${clientId}`);
  if (!ped) throw new ErroMember(404, "pedido", "Pedido não encontrado.");
  const c = (await um<{ name: string; cpf: string | null }>(sql`SELECT name, cpf FROM clients WHERE id=${clientId}`))!;
  const t = await termoParaPedido(ped, { nome: c.name, cpf: soDigitos(c.cpf) }, null);
  return { pedidoId: ped.id, estado: ped.estado === "pendente" && ped.vencido ? "expirado" : ped.estado, termo: termoPublico(t), empresas: await empresasDoPedido(ped), itens: itensDoPedido(ped) };
}

// ------------------------------------------------------------------ cancelar (recepção) e listagem
export async function cancelarPedido(pedidoId: number, empresaId: number | null, por: string) {
  const r = (await db.execute(sql`UPDATE pax_member_pedidos SET estado='cancelado' WHERE id=${pedidoId} AND estado='pendente' ${empresaId ? sql`AND empresa_id=${empresaId}` : sql``} RETURNING client_id, empresa_id`)) as unknown as Linhas<{ client_id: number; empresa_id: number }>;
  if (!r.rows[0]) throw new ErroMember(404, "pedido", "Pedido pendente não encontrado.");
  await evento("pedido_cancelado", por, { pedidoId, clientId: r.rows[0].client_id, empresaId: r.rows[0].empresa_id });
}
export async function listarPedidosDaEmpresa(empresaId: number) {
  await garantirPaxMember();
  const r = await rows<{ id: number; client_id: number; nome: string; canal: string; estado: string; vencido: boolean; expira_em: string; criado_em: string; decidido_em: string | null; reenvios: number; sintetico: boolean }>(sql`
    SELECT p.id, p.client_id, c.name AS nome, p.canal, p.estado, (p.expira_em < NOW()) AS vencido, p.expira_em, p.criado_em, p.decidido_em, p.reenvios, p.sintetico
    FROM pax_member_pedidos p JOIN clients c ON c.id=p.client_id WHERE p.empresa_id=${empresaId} ORDER BY p.id DESC LIMIT 200`);
  return r.map((x) => ({ id: x.id, clientId: x.client_id, nome: x.nome, canal: x.canal, estado: x.estado === "pendente" && x.vencido ? "expirado" : x.estado, expiraEm: x.expira_em, criadoEm: x.criado_em, decididoEm: x.decidido_em, reenvios: x.reenvios, sintetico: x.sintetico }));
}

// ------------------------------------------------------------------ ZapSign: status honesto
export function configuracaoZapsign(pendenciasTermo: string[] = []) {
  const pend: string[] = [];
  if (!process.env["ZAPSIGN_SANDBOX_TOKEN"] && !process.env["ZAPSIGN_API_TOKEN"]) pend.push("sem token ZapSign de sandbox");
  if (!process.env["PAX_MEMBER_ZAPSIGN_TEMPLATE_ID"]) pend.push("sem modelo (template) ZapSign configurado");
  for (const x of pendenciasTermo) pend.push(x);
  return { pronta: pend.length === 0, pendencias: pend };
}
/** Assinatura final SÓ com o estado final do documento informado pelo provedor. Envelope criado, entrega e assinatura parcial não contam. */
export async function registrarEventoProvedor(p: { formalizacaoId: number; evento: "envelope_criado" | "assinatura_parcial" | "documento_assinado" | "recusado" | "falha"; estadoFinalDocumento?: string | null; docToken?: string | null; teste?: boolean; ator: string }) {
  const f = await um<{ id: number; status: string; identidade_id: number }>(sql`SELECT id, status, identidade_id FROM pax_member_formalizacoes WHERE id=${p.formalizacaoId}`);
  if (!f) throw new ErroMember(404, "formalizacao", "Formalização não encontrada.");
  if (f.status === "ASSINADO" || f.status === "RECUSADO") throw new ErroMember(409, "final", "Formalização já está em estado final.");
  let novo: string;
  if (p.evento === "documento_assinado") {
    if (p.estadoFinalDocumento !== "signed") throw new ErroMember(422, "estado_final", "O provedor não confirmou o estado final do documento como assinado.");
    novo = "ASSINADO";
  } else novo = p.evento === "envelope_criado" ? "ENVELOPE_CRIADO" : p.evento === "assinatura_parcial" ? "ASSINATURA_PARCIAL" : p.evento === "recusado" ? "RECUSADO" : "FALHA";
  await db.execute(sql`UPDATE pax_member_formalizacoes SET status=${novo}, doc_token=COALESCE(${p.docToken ?? null}, doc_token), atualizado_em=NOW(),
    evidencia = evidencia || ${JSON.stringify({ [`evento_${Date.now()}`]: { evento: p.evento, estadoFinalDocumento: p.estadoFinalDocumento ?? null, prova_de_teste: !!p.teste } })}::jsonb WHERE id=${f.id}`);
  await evento("formalizacao_" + p.evento, p.ator, { identidadeId: f.identidade_id, detalhe: { novo, teste: !!p.teste } });
  return { status: novo };
}



// ------------------------------------------------------------------ adesão por clique (titular autenticado, em qualquer porta de entrada PAXCARE)
/** O próprio titular abre o pedido de adesão na empresa de origem do cadastro. Aceitar é depois, com leitura do termo e clique. */
export async function iniciarAdesaoTitular(clientId: number) {
  await garantirPaxMember();
  const c = await um<{ empresa_id: number | null }>(sql`SELECT empresa_id FROM clients WHERE id=${clientId} AND deleted_at IS NULL`);
  if (!c?.empresa_id) throw new ErroMember(404, "cliente", "Cadastro sem empresa de origem.");
  const st = await statusMember(clientId, null);
  if (st.member === "ATIVO") throw new ErroMember(409, "ja_membro", "Você já é PAX Member.");
  const r = await criarPedido({ clientId, empresaId: c.empresa_id, canal: "paxcare", por: "titular_paxcare", permitidas: () => true });
  return { pedidoId: r.pedidoId };
}

/** Após o aceite: a formalização ZapSign segue automática para o e-mail do cadastro (texto idêntico ao do aceite). Em DEV fica na fila, sem envio real. */
export async function enfileirarFormalizacaoPorEmail(clientId: number) {
  const c = await um<{ name: string; email: string | null; empresa_id: number | null }>(sql`SELECT name, email, empresa_id FROM clients WHERE id=${clientId}`);
  if (!c) return { enfileirada: false, motivo: "sem_cadastro" };
  if (!c.email) return { enfileirada: false, motivo: "sem_email" };
  const emp = c.empresa_id ? await carregarEmpresa(c.empresa_id) : null;
  await db.execute(sql`INSERT INTO pax_member_outbox (tipo, canal, texto) VALUES ('formalizacao', 'email', ${textoMensagem("formalizacao", { primeiroNome: primeiroNome(c.name), instituto: emp?.nome ?? "PAX Member" })})`);
  return { enfileirada: true, motivo: null };
}

/** Aceite do termo no cadastro público (link ou "criar conta"): registro append-only da decisão (texto, versão, hash, canal, rede, dispositivo). `exec` permite gravar dentro da mesma transação que cria o cliente. */
export async function registrarAceiteCadastro(p: { clientId: number; ip: string | null; dispositivo: string | null; canal?: "link_cadastro" | "app_criar_conta"; exec?: Pick<typeof db, "execute"> }): Promise<void> {
  await garantirPaxMember();
  const canal = p.canal ?? "link_cadastro";
  await (p.exec ?? db).execute(sql`INSERT INTO pax_member_decisoes (client_id, acao, item, decisao, termo_versao, termo_hash, canal, evidencia)
    VALUES (${p.clientId}, 'decisao', 'aceite_termo_cadastro', 'SIM', ${TERMO_VERSAO}, ${hashBase()}, ${canal}, ${JSON.stringify({ ip: p.ip, dispositivo: p.dispositivo })}::jsonb)`);
}
