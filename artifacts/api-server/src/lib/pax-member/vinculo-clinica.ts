/**
 * PAX MEMBER — vínculo de CLÍNICA para quem já é membro.
 * Fluxo: a recepção digita CPF + nascimento -> pedido pendente -> SÓ o titular aceita no PAXCARE -> o vínculo nasce em
 * pax_member_vinculos (a mesma tabela que o painel do titular já lê). Nada é aceito pela clínica. Nenhuma mensagem real é enviada.
 * Anti-enumeração: toda recusa na prova tem a MESMA resposta; há limite por operador e por identidade; a auditoria não grava o CPF.
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirVitrine } from "./vitrine-schema";
import { ErroMember, cpfValido, evento, hashBase, hashCpf, nascimentoNorm, soDigitos } from "./servico";
import { MSG_NAO_RECONHECIDO, bloqueado, conta } from "./reconhecimento";
import { TERMO_VERSAO } from "./termo";

type Linhas<T> = { rows: T[] };
const rows = async <T>(q: SQL): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;
const um = async <T>(q: SQL): Promise<T | undefined> => (await rows<T>(q))[0];

/** Texto do aviso na fila de saída (nada é enviado em desenvolvimento). Não contém CPF nem link: a resposta é dada dentro do PAXCARE. */
export function textoConviteClinica(nomeCompleto: string, clinica: string, finalidade: string): string {
  const primeiro = nomeCompleto.trim().split(/\s+/)[0] || "membro";
  return `Olá, ${primeiro}! A clínica ${clinica} pede para aparecer entre as suas clínicas no PAX Member. Finalidade: ${finalidade}. Abra o PAXCARE e responda SIM ou NÃO: a escolha é sua. Exames, laudos e documentos médicos NÃO são liberados por este pedido.`;
}

export const VALIDADE_DIAS = 7;
export const FINALIDADE_MIN = 10;
const FINALIDADE_MAX = 200;

type Idt = { id: number; pax_id: string; nascimento: string | null; estado: string; reconhece_rede: boolean; cpf_mascarado: string; nome: string };

/** Pedido de vínculo feito pela recepção de uma clínica. Operador já validado pela rota. */
export async function solicitarVinculoClinica(p: { empresaId: number; cpf: string; nascimento: string; finalidade?: string; operador: string; sintetico?: boolean }) {
  await garantirVitrine();
  const emp = await um<{ id: number; nome: string }>(sql`SELECT id, nome FROM empresas WHERE id=${p.empresaId} AND ativa=true AND status='ATIVO' AND tipo='clinic'`);
  if (!emp) throw new ErroMember(404, "empresa", "Clínica inválida ou inativa.");
  const fin = (p.finalidade ?? "").trim();
  if (fin && (fin.length < FINALIDADE_MIN || fin.length > FINALIDADE_MAX)) throw new ErroMember(400, "finalidade", `A finalidade deve ter de ${FINALIDADE_MIN} a ${FINALIDADE_MAX} caracteres.`);
  if (!conta(`op:${p.operador}`, 30, 10 * 60_000)) throw new ErroMember(429, "limite", "Muitas consultas. Aguarde alguns minutos.");

  const negar = async (motivo: string): Promise<never> => {
    await evento("vinculo_clinica_negado", p.operador, { empresaId: emp.id, detalhe: { motivo } });
    throw new ErroMember(403, "nao_reconhecido", MSG_NAO_RECONHECIDO);
  };
  const d = soDigitos(p.cpf); const nasc = nascimentoNorm(p.nascimento);
  if (!cpfValido(d) || !nasc) return negar("entrada_invalida");
  const h = hashCpf(d);
  if (bloqueado(`id:${h}`, 5)) throw new ErroMember(429, "limite", "Muitas consultas. Aguarde alguns minutos.");
  const idt = await um<Idt>(sql`SELECT id, pax_id, nascimento, estado, reconhece_rede, cpf_mascarado, nome FROM pax_member_identidades WHERE cpf_hash=${h}`);
  if (!idt || idt.estado !== "ativa" || !idt.reconhece_rede || nascimentoNorm(idt.nascimento) !== nasc) {
    conta(`id:${h}`, 5, 15 * 60_000);
    return negar(!idt ? "sem_identidade" : "sem_elegibilidade_ou_prova");
  }

  const clientes = await rows<{ id: number }>(sql`SELECT id FROM clients WHERE deleted_at IS NULL AND regexp_replace(coalesce(cpf,''),'[^0-9]','','g') = ${d}`);
  if (clientes.length !== 1) throw new ErroMember(409, "conflito_cpf", "Não foi possível identificar um único cadastro para este CPF. Resolva a divergência antes.");
  const clientId = clientes[0]!.id;

  const ativo = await um<{ id: number }>(sql`SELECT id FROM pax_member_vinculos WHERE identidade_id=${idt.id} AND empresa_id=${emp.id} AND estado='ativo'`);
  if (ativo) throw new ErroMember(409, "ja_vinculado", "Já existe vínculo ativo com esta clínica.");

  const finalidade = fin || `Atendimento em ${emp.nome}`;
  // Pedido vencido não pode travar um pedido novo: o vencido passa a "expirado" (continua guardado) antes de abrir outro.
  await db.execute(sql`UPDATE pax_member_pedidos_clinica SET estado='expirado', decidido_em=NOW() WHERE identidade_id=${idt.id} AND empresa_id=${emp.id} AND estado='pendente' AND expira_em <= NOW()`);
  const ins = await rows<{ id: number; expira_em: string }>(sql`INSERT INTO pax_member_pedidos_clinica (identidade_id, client_id, empresa_id, finalidade, solicitado_por, expira_em, sintetico)
    VALUES (${idt.id}, ${clientId}, ${emp.id}, ${finalidade}, ${p.operador}, NOW() + make_interval(days => ${VALIDADE_DIAS}::int), ${p.sintetico ?? false})
    ON CONFLICT (identidade_id, empresa_id) WHERE estado = 'pendente' DO NOTHING RETURNING id, expira_em`);
  const novo = ins[0];
  const pedido = novo ?? (await um<{ id: number; expira_em: string }>(sql`SELECT id, expira_em FROM pax_member_pedidos_clinica WHERE identidade_id=${idt.id} AND empresa_id=${emp.id} AND estado='pendente'`));
  // O pedido pendente pode ter sido aceito ou cancelado no instante entre o INSERT e a leitura: avisa, nunca estoura erro 500.
  if (!pedido) throw new ErroMember(409, "conflito_concorrencia", "O pedido mudou neste instante. Confira a lista e tente de novo.");
  if (novo) {
    await db.execute(sql`INSERT INTO pax_member_outbox (tipo, canal, texto) VALUES ('pedido_vinculo_clinica', 'paxcare', ${textoConviteClinica(idt.nome, emp.nome, finalidade)})`);
    await evento("vinculo_clinica_solicitado", p.operador, { identidadeId: idt.id, clientId, empresaId: emp.id, detalhe: { finalidade } });
  }
  return { pedidoId: pedido.id, estado: "pendente" as const, reenvio: !novo, clinica: emp.nome, expiraEm: pedido.expira_em, mensagem: "Pedido enviado ao titular no PAXCARE. Só ele pode aceitar." };
}

/** Pedidos de vínculo da clínica, para a recepção acompanhar. Mostra só o primeiro nome e o CPF mascarado. */
export async function listarPedidosClinicaDaEmpresa(empresaId: number) {
  await garantirVitrine();
  const r = await rows<{ id: number; estado: string; vencido: boolean; expira_em: string; criado_em: string; decidido_em: string | null; nome: string; cpf_mascarado: string }>(sql`
    SELECT p.id, p.estado, (p.expira_em < NOW()) AS vencido, p.expira_em, p.criado_em, p.decidido_em, i.nome, i.cpf_mascarado
      FROM pax_member_pedidos_clinica p JOIN pax_member_identidades i ON i.id = p.identidade_id
     WHERE p.empresa_id = ${empresaId} ORDER BY p.id DESC LIMIT 50`);
  return r.map((x) => ({
    id: x.id, estado: x.estado === "pendente" && x.vencido ? "expirado" : x.estado, primeiroNome: x.nome.trim().split(/\s+/)[0] ?? "",
    cpfMascarado: x.cpf_mascarado, criadoEm: x.criado_em, expiraEm: x.expira_em, decididoEm: x.decidido_em,
  }));
}

/** Nome da clínica que o operador está representando (para a tela dizer em nome de quem o pedido sai). Vazio se inativa. */
export async function nomeClinicaDoOperador(empresaId: number): Promise<string> {
  const e = await um<{ nome: string }>(sql`SELECT nome FROM empresas WHERE id=${empresaId} AND ativa=true AND status='ATIVO' AND tipo='clinic'`);
  return e?.nome ?? "";
}

/** A recepção cancela um pedido que ainda está pendente. `empresaId` nulo = dono da plataforma (qualquer clínica). */
export async function cancelarPedidoClinica(pedidoId: number, empresaId: number | null, operador: string): Promise<{ ok: true }> {
  await garantirVitrine();
  if (!Number.isSafeInteger(pedidoId) || pedidoId <= 0) throw new ErroMember(404, "pedido", "Pedido pendente não encontrado.");
  const daClinica = empresaId !== null ? sql`AND empresa_id = ${empresaId}` : sql``;
  const r = await rows<{ identidade_id: number; empresa_id: number; client_id: number }>(sql`UPDATE pax_member_pedidos_clinica SET estado='cancelado', decidido_em=NOW()
    WHERE id=${pedidoId} AND estado='pendente' ${daClinica} RETURNING identidade_id, empresa_id, client_id`);
  if (!r[0]) throw new ErroMember(404, "pedido", "Pedido pendente não encontrado.");
  await evento("vinculo_clinica_cancelado", operador, { identidadeId: r[0].identidade_id, clientId: r[0].client_id, empresaId: r[0].empresa_id });
  return { ok: true };
}

async function identidadeDoTitular(clientId: number): Promise<{ id: number } | undefined> {
  const c = await um<{ cpf: string | null }>(sql`SELECT cpf FROM clients WHERE id=${clientId} AND deleted_at IS NULL`);
  const d = soDigitos(c?.cpf);
  return cpfValido(d) ? await um<{ id: number }>(sql`SELECT id FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)} AND estado='ativa'`) : undefined;
}

export interface PedidoClinicaTitularDto {
  id: number; empresaId: number; clinica: string; cidade: string | null; estado: string | null; categorias: string[];
  finalidade: string; criadoEm: string; expiraEm: string;
}

/** Pedidos de vínculo de clínica que aguardam a decisão do titular (somente os que ainda não venceram). */
export async function pedidosClinicaDoTitular(clientId: number): Promise<PedidoClinicaTitularDto[]> {
  await garantirVitrine();
  const idt = await identidadeDoTitular(clientId);
  if (!idt) return [];
  const r = await rows<{ id: number; empresa_id: number; nome: string; cidade: string | null; estado: string | null; finalidade: string; criado_em: string; expira_em: string; categorias: string[] | null }>(sql`
    SELECT p.id, p.empresa_id, e.nome, e.cidade, e.estado, p.finalidade, p.criado_em, p.expira_em,
           (SELECT array_agg(DISTINCT sc.nome ORDER BY sc.nome) FROM empresa_segmentos es JOIN segmentos_catalogo sc ON sc.id = es.segmento_id WHERE es.empresa_id = e.id) AS categorias
      FROM pax_member_pedidos_clinica p JOIN empresas e ON e.id = p.empresa_id
     WHERE p.identidade_id = ${idt.id} AND p.estado = 'pendente' AND p.expira_em > NOW() ORDER BY p.id DESC`);
  return r.map((x) => ({ id: x.id, empresaId: x.empresa_id, clinica: x.nome, cidade: x.cidade, estado: x.estado, categorias: x.categorias ?? [], finalidade: x.finalidade, criadoEm: x.criado_em, expiraEm: x.expira_em }));
}

/** Decisão do titular autenticado. Aceite cria (ou reativa) o vínculo na MESMA transação que fecha o pedido: só uma resposta vence. */
export async function decidirVinculoClinica(p: { clientId: number; pedidoId: number; decisao: "SIM" | "NAO"; ip: string | null }) {
  await garantirVitrine();
  if (!Number.isSafeInteger(p.pedidoId) || p.pedidoId <= 0) throw new ErroMember(409, "ja_decidido", "Pedido inexistente, expirado ou já respondido.");
  const idt = await identidadeDoTitular(p.clientId);
  if (!idt) throw new ErroMember(404, "identidade", "Adesão ativa não encontrada.");
  return await db.transaction(async (tx) => {
    const novo = p.decisao === "SIM" ? "aceito" : "recusado";
    const pedido = ((await tx.execute(sql`UPDATE pax_member_pedidos_clinica SET estado=${novo}, decidido_em=NOW()
      WHERE id=${p.pedidoId} AND identidade_id=${idt.id} AND estado='pendente' AND expira_em > NOW() RETURNING empresa_id, finalidade, sintetico`)) as unknown as Linhas<{ empresa_id: number; finalidade: string; sintetico: boolean }>).rows[0];
    if (!pedido) throw new ErroMember(409, "ja_decidido", "Pedido inexistente, expirado ou já respondido.");
    if (p.decisao === "SIM") {
      await tx.execute(sql`INSERT INTO pax_member_vinculos (identidade_id, client_id, empresa_id, sintetico) VALUES (${idt.id}, ${p.clientId}, ${pedido.empresa_id}, ${pedido.sintetico})
        ON CONFLICT (identidade_id, empresa_id) DO UPDATE SET estado='ativo', revogado_em=NULL, client_id=EXCLUDED.client_id`);
    }
    await tx.execute(sql`INSERT INTO pax_member_decisoes (identidade_id, client_id, item, empresa_id, decisao, termo_versao, termo_hash, canal, evidencia)
      VALUES (${idt.id}, ${p.clientId}, 'vinculo', ${pedido.empresa_id}, ${p.decisao}, ${TERMO_VERSAO}, ${hashBase()}, 'paxcare', ${JSON.stringify({ ip: p.ip, metodo: "paxcare_autenticado", finalidade: pedido.finalidade })}::jsonb)`);
    await tx.execute(sql`INSERT INTO pax_member_eventos (tipo, identidade_id, client_id, empresa_id, ator, detalhe)
      VALUES (${p.decisao === "SIM" ? "vinculo_clinica_aceito" : "vinculo_clinica_recusado"}, ${idt.id}, ${p.clientId}, ${pedido.empresa_id}, 'titular_paxcare', '{}'::jsonb)`);
    const emp = ((await tx.execute(sql`SELECT nome FROM empresas WHERE id=${pedido.empresa_id}`)) as unknown as Linhas<{ nome: string }>).rows[0];
    return { estado: novo, empresaId: pedido.empresa_id, clinica: emp?.nome ?? "", vinculoAtivo: p.decisao === "SIM" };
  });
}
