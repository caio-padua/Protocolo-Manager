import { resolveMx } from "node:dns/promises";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirEmailDepartamentos, validarDominioDaEmpresa, requisitarZohoCam } from "./email-departamentos";
import { criarPortaTransporteZoho } from "./zoho-mail-porta";
import { registrarConta, type PortaGmail } from "./gmail-canal";
import { presencaAtiva } from "./homologacao-supervisor";

type Endereco = { departamento_codigo: string; endereco: string | null; estado: string; zoho_ref: string | null; dominio_id: number | null };
type ContaZoho = { accountId: string; primaryEmailAddress: string; enabled?: boolean; mailboxStatus?: string; incomingBlocked?: boolean; outgoingBlocked?: boolean; mxStatus?: boolean; emailAddress?: { mailId: string; isConfirmed: boolean }[] };
type Verificacao = { item: string; estado: "ok" | "falha" | "nao_verificado"; detalhe: string; acaoHumana: string | null };
export async function verificarZohoCam(empresaId: number, departamento: string) {
  await garantirEmailDepartamentos();
  const verificacoes: Verificacao[] = [];
  const add = (item: string, ok: boolean, detalhe: string, acao: string) => verificacoes.push({ item, estado: ok ? "ok" : "nao_verificado", detalhe, acaoHumana: ok ? null : acao });
  const e = (await db.execute(sql`SELECT departamento_codigo,endereco,estado,zoho_ref,dominio_id FROM email_departamento_enderecos
    WHERE empresa_id=${empresaId} AND departamento_codigo=${departamento}`)).rows[0] as Endereco | undefined;
  add("Caixa ou alias no Zoho", !!e?.endereco && !!e.zoho_ref && ["criado","duplicado_existente"].includes(e.estado),
    e?.estado ?? "Departamento ainda não preparado", "Provisionar e conferir esta caixa ou alias no Zoho; Gmail conectado não substitui essa etapa.");
  let dominio: string | null = null;
  if (e?.dominio_id) {
    const v = await validarDominioDaEmpresa(empresaId, e.dominio_id);
    if (v.ok) dominio = v.dominio;
  }
  add("Domínio da clínica verificado", !!dominio, dominio ? "Vínculo empresarial e verificação registrados." : "Vínculo ou verificação não comprovados.",
    "Vincular um domínio clínico ativo e verificar sua propriedade no Zoho.");
  let mxOk = false;
  if (dominio) {
    try {
      const mx = await resolveMx(dominio);
      mxOk = mx.length > 0 && mx.every(x => /^mx[23]?\.(?:zoho\.(?:com|eu|in|jp|com\.au|sa)|zohocloud\.ca)\.?$/i.test(x.exchange));
    } catch { /* Uma falha de consulta não comprova um registro DNS. */ }
  }
  add("Registros de recebimento de e-mail", mxOk, mxOk ? "Consulta real aos registros de recebimento encontrou apenas servidores Zoho." : "Registros de recebimento no Zoho ainda não comprovados.",
    "Conferir os registros de recebimento do domínio, sem alterar os registros automaticamente.");
  let conta: ContaZoho | undefined;
  let autenticacaoOk = false;
  let leituraOk = false;
  if (verificacoes.every(v => v.estado === "ok")) {
    try {
      await requisitarZohoCam("/organizacao");
      const contas = await requisitarZohoCam("/api/accounts") as ContaZoho[];
      conta = contas.find(c => String(c.accountId) === e!.zoho_ref && c.enabled === true &&
        c.mailboxStatus === "enabled" && c.incomingBlocked === false && c.outgoingBlocked === false && c.mxStatus === true &&
        c.emailAddress?.some(a => a.isConfirmed === true && a.mailId.toLowerCase() === e!.endereco!.toLowerCase()));
      autenticacaoOk = !!conta;
      if (conta && /^\d+$/.test(String(conta.accountId))) {
        await requisitarZohoCam(`/api/accounts/${conta.accountId}/messages/view?limit=1&includeto=false`);
        leituraOk = true;
      }
    } catch { /* Não copiar respostas administrativas nem credenciais para a tela. */ }
  }
  add("Organização, conta e autenticação Zoho", autenticacaoOk, autenticacaoOk ? "Organização e conta confirmadas pela interface oficial do Zoho." : "Autenticação da caixa ainda não validada.",
    "Autorizar a conta institucional para leitura e envio pela interface do Zoho, na região correta.");
  add("Leitura de mensagens pela conta", leituraOk, leituraOk ? "Consulta real de leitura aceita; nenhum conteúdo foi anexado ou enviado." : "Permissão de leitura ainda não comprovada.",
    "Conferir a permissão de leitura da caixa após concluir as verificações anteriores.");
  return { prontoParaTeste: verificacoes.every(v => v.estado === "ok"), verificacoes, conta, endereco: e };
}

/** Somente homologação: sem novo banco de PDFs e sem ativação de envio automático. */
export async function criarPortaZohoCam(empresaId: number, departamento: string): Promise<PortaGmail> {
  const v = await verificarZohoCam(empresaId, departamento);
  if (!v.prontoParaTeste || !v.conta || !v.endereco?.endereco) throw new Error("zoho_bloqueado_consulte_prontidao");
  const conta = v.conta, endereco = v.endereco.endereco;
  const rows = (await db.execute(sql`SELECT endereco FROM email_departamento_enderecos
    WHERE empresa_id=${empresaId} AND zoho_ref=${String(conta.accountId)} AND estado IN ('criado','duplicado_existente')`)).rows as { endereco: string }[];
  const confirmados = new Set(conta.emailAddress?.filter(x => x.isConfirmed).map(x => x.mailId.toLowerCase()));
  const remetentes = rows.map(x => x.endereco.toLowerCase()).filter(x => confirmados.has(x));
  const participantes = (await db.execute(sql`SELECT DISTINCT lower(c.email) AS email FROM homologacao_participantes h
    JOIN clients c ON c.id=h.cliente_id AND c.empresa_id=h.empresa_id
    WHERE h.empresa_id=${empresaId} AND c.status='active' AND c.deleted_at IS NULL AND c.email IS NOT NULL`)).rows as { email: string }[];
  if (!participantes.length) throw new Error("zoho_participantes_sem_email_cadastrado");
  return criarPortaTransporteZoho({ accountId: String(conta.accountId), enderecoPrincipal: conta.primaryEmailAddress.toLowerCase(),
    destinatarioInstitucional: endereco, remetentesPermitidos: remetentes, destinatariosPermitidos: remetentes,
    remetentesEntradaPermitidos: participantes.map(x => x.email), requisitar: requisitarZohoCam,
    autorizarEnvio: async destinatario => {
      if (process.env.NODE_ENV === "production") throw new Error("zoho_homologacao_fora_de_producao");
      if (!await presencaAtiva(empresaId)) throw new Error("supervisor_ausente");
      const permitido = (await db.execute(sql`SELECT 1 FROM homologacao_participantes h
        JOIN clients c ON c.id=h.cliente_id AND c.empresa_id=h.empresa_id
        WHERE h.empresa_id=${empresaId} AND c.status='active' AND c.deleted_at IS NULL AND lower(c.email)=${destinatario}`)).rows.length;
      if (!permitido) throw new Error("zoho_destino_fora_dos_participantes_autorizados");
      const atual = await verificarZohoCam(empresaId, departamento);
      if (!atual.prontoParaTeste || String(atual.conta?.accountId) !== String(conta.accountId)) throw new Error("zoho_escopo_ou_permissao_alterado");
    },
  });
}

export async function registrarZohoCam(empresaId: number, departamento: string, por: number | null) {
  const porta = await criarPortaZohoCam(empresaId, departamento);
  const endereco = await porta.endereco();
  if (!endereco) throw new Error("zoho_conta_nao_identificada");
  await registrarConta({ empresaId, endereco, por, provedor: "zoho", envioAutomatico: false });
  return porta;
}

export async function portaDaRespostaEmail(id: number, empresaId: number): Promise<PortaGmail> {
  const r = (await db.execute(sql`SELECT c.provedor,r.remetente FROM gmail_respostas r
    JOIN gmail_mensagens m ON m.id=r.mensagem_id AND m.empresa_id=r.empresa_id
    JOIN gmail_contas c ON c.id=m.conta_id AND c.empresa_id=m.empresa_id
    WHERE r.id=${id} AND r.empresa_id=${empresaId}`)).rows[0] as { provedor: string; remetente: string | null } | undefined;
  if (!r) throw new Error("resposta_nao_encontrada");
  if (r.provedor === "gmail") return (await import("./gmail-porta")).portaGmailReal;
  if (r.provedor !== "zoho" || !r.remetente) throw new Error("provedor_ou_departamento_nao_identificado");
  const deps = (await db.execute(sql`SELECT departamento_codigo FROM email_departamento_enderecos
    WHERE empresa_id=${empresaId} AND lower(endereco)=${r.remetente.toLowerCase()}`)).rows as { departamento_codigo: string }[];
  if (deps.length !== 1) throw new Error("departamento_ambiguo");
  return criarPortaZohoCam(empresaId, deps[0].departamento_codigo);
}

/** Reprocessar não pode trocar uma mensagem Zoho pela conexão global do Gmail. */
export async function portaDaMensagemEmail(id: number, empresaId: number): Promise<PortaGmail> {
  const r = (await db.execute(sql`SELECT c.provedor,m.destinatarios FROM gmail_mensagens m
    JOIN gmail_contas c ON c.id=m.conta_id AND c.empresa_id=m.empresa_id AND c.ativo=TRUE
    WHERE m.id=${id} AND m.empresa_id=${empresaId}`)).rows[0] as {provedor:string;destinatarios:string[]} | undefined;
  if (!r) throw new Error("mensagem_nao_encontrada");
  if (r.provedor === "gmail") return (await import("./gmail-porta")).portaGmailReal;
  if (r.provedor !== "zoho") throw new Error("provedor_nao_identificado");
  const { rotearPorDestinatarios } = await import("./email-departamentos");
  const rota = await rotearPorDestinatarios(empresaId,r.destinatarios ?? []);
  if (!rota?.departamento) throw new Error("departamento_nao_identificado_ou_ambiguo");
  return criarPortaZohoCam(empresaId,rota.departamento);
}
