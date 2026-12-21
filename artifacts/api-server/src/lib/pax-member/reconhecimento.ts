/**
 * PAX MEMBER — reconhecimento transversal por unidade PAX.
 * Qualquer unidade do catálogo pode confirmar "este é um PAX Member" e a elegibilidade local, SEM cadastro central
 * novo e SEM vínculo prévio. O resultado nunca revela clínica de origem, outras empresas, dados clínicos ou ficha.
 * Anti-enumeração: exige operador autorizado + CPF + prova de identidade (nascimento); toda recusa tem a MESMA resposta;
 * há limite de tentativas por operador e por identidade; cada consulta é auditada sem gravar o CPF.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { garantirPaxMember } from "./schema";
import { MARCADOR_SEM_CNPJ, beneficioDemonstracao, unidadePorId, type Marca } from "./catalogo";
import { ErroMember, cpfValido, evento, hashCpf, nascimentoNorm, soDigitos, hashBase, textoMensagem } from "./servico";
import { TERMO_VERSAO } from "./termo";

type Linhas<T> = { rows: T[] };
const um = async <T>(q: ReturnType<typeof sql>): Promise<T | undefined> => ((await db.execute(q)) as unknown as Linhas<T>).rows[0];

export const MSG_NAO_RECONHECIDO = "Não foi possível reconhecer como PAX Member nesta consulta.";
export type ContextoConsulta = "cadastro" | "checkout" | "atendimento";

// ---- limites (memória do processo; em produção migrar para o banco/Redis)
const tent = new Map<string, { n: number; ate: number }>();
export function conta(chave: string, max: number, ms: number): boolean {
  const agora = Date.now(); const j = tent.get(chave);
  if (!j || j.ate < agora) { tent.set(chave, { n: 1, ate: agora + ms }); return true; }
  j.n += 1; return j.n <= max;
}
export function bloqueado(chave: string, max: number): boolean { const j = tent.get(chave); return !!j && j.ate > Date.now() && j.n >= max; }
export function _zerarLimitesParaTeste(): void { tent.clear(); }

function unidadeHabilitada(id: string): Marca {
  const u = unidadePorId(id);
  if (!u) throw new ErroMember(404, "unidade", "Unidade PAX não encontrada.");
  // CNPJ provisório não habilita operação independente em produção. Em DEV a demonstração com fixtures é permitida.
  if (process.env["NODE_ENV"] === "production" && u.cnpj === MARCADOR_SEM_CNPJ) throw new ErroMember(403, "unidade_sem_identificacao", "Unidade ainda sem identificação jurídica para operar.");
  return u;
}
const ambiente = (u: Marca) => (u.cnpj === MARCADOR_SEM_CNPJ ? "DEV_DEMONSTRACAO" : "HABILITADA");

type IdtRow = { id: number; pax_id: string; nascimento: string | null; estado: string; reconhece_rede: boolean };

async function respostaDaIdentidade(idt: IdtRow, u: Marca) {
  const vin = await um<{ id: number; estado: string; finalidade: string; expira_em: string }>(sql`
    SELECT id, estado, finalidade, expira_em FROM pax_member_unidade_vinculos WHERE identidade_id=${idt.id} AND unidade_id=${u.id}
    ORDER BY (estado='ativo') DESC, (estado='pendente') DESC, id DESC LIMIT 1`);
  const venc = vin?.estado === "pendente" && new Date(vin.expira_em) < new Date();
  const estadoVinculo = !vin ? "nenhum" : venc ? "expirado" : vin.estado;
  const onboarding = !!u.onboardingProprio;
  return {
    reconhecido: true as const,
    status: "PAX MEMBER ATIVO" as const,
    paxId: idt.pax_id,
    unidade: { id: u.id, nome: u.nome, ambiente: ambiente(u) },
    elegibilidade: onboarding
      ? { situacao: "ONBOARDING_PROPRIO", beneficio: null, observacao: "Esta unidade mantém onboarding próprio. O reconhecimento confirma só a condição de membro." }
      : { situacao: "ELEGIVEL", beneficio: beneficioDemonstracao(u), observacao: null },
    vinculo: { estado: estadoVinculo },
    acao: !onboarding && (estadoVinculo === "nenhum" || estadoVinculo === "expirado" || estadoVinculo === "recusado" || estadoVinculo === "revogado") ? ("SOLICITAR VÍNCULO" as const) : null,
  };
}

export type RespostaReconhecimento = Awaited<ReturnType<typeof respostaDaIdentidade>> | { reconhecido: false; mensagem: string };

/** Operador autorizado (já validado pela rota) informa o CPF que o próprio cliente deu + prova de identidade. */
export async function reconhecer(p: { unidadeId: string; cpf: string; nascimento: string; contexto: ContextoConsulta; operador: string }): Promise<RespostaReconhecimento> {
  await garantirPaxMember();
  const u = unidadeHabilitada(p.unidadeId);
  if (!["cadastro", "checkout", "atendimento"].includes(p.contexto)) throw new ErroMember(400, "contexto", "Contexto da consulta inválido.");
  if (!conta(`op:${p.operador}`, 30, 10 * 60_000)) throw new ErroMember(429, "limite", "Muitas consultas. Aguarde alguns minutos.");
  const negar = async (motivo: string): Promise<RespostaReconhecimento> => {
    await evento("reconhecimento_negado", p.operador, { detalhe: { unidade: u.id, contexto: p.contexto, motivo } });
    return { reconhecido: false, mensagem: MSG_NAO_RECONHECIDO };
  };
  const d = soDigitos(p.cpf); const nasc = nascimentoNorm(p.nascimento);
  if (!cpfValido(d) || !nasc) return negar("entrada_invalida");
  const h = hashCpf(d);
  if (bloqueado(`id:${h}`, 5)) throw new ErroMember(429, "limite", "Muitas consultas. Aguarde alguns minutos.");
  const idt = await um<IdtRow>(sql`SELECT id, pax_id, nascimento, estado, reconhece_rede FROM pax_member_identidades WHERE cpf_hash=${h}`);
  // Mesma resposta para: não é membro, prova errada, adesão revogada, recusou o reconhecimento.
  if (!idt || idt.estado !== "ativa" || !idt.reconhece_rede || nascimentoNorm(idt.nascimento) !== nasc) {
    conta(`id:${h}`, 5, 15 * 60_000);
    return negar(!idt ? "sem_identidade" : "sem_elegibilidade_ou_prova");
  }
  await evento("reconhecimento", p.operador, { identidadeId: idt.id, detalhe: { unidade: u.id, contexto: p.contexto, termo: TERMO_VERSAO } });
  return respostaDaIdentidade(idt, u);
}

/** Sessão autenticada do próprio titular consulta o próprio reconhecimento numa unidade. */
export async function reconhecimentoDoTitular(clientId: number, unidadeId: string): Promise<RespostaReconhecimento> {
  await garantirPaxMember();
  const u = unidadeHabilitada(unidadeId);
  const c = await um<{ cpf: string | null }>(sql`SELECT cpf FROM clients WHERE id=${clientId}`);
  const d = soDigitos(c?.cpf);
  const idt = cpfValido(d) ? await um<IdtRow>(sql`SELECT id, pax_id, nascimento, estado, reconhece_rede FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)}`) : undefined;
  if (!idt || idt.estado !== "ativa" || !idt.reconhece_rede) return { reconhecido: false, mensagem: MSG_NAO_RECONHECIDO };
  return respostaDaIdentidade(idt, u);
}

// ------------------------------------------------------------------ vínculo específico por unidade
const FINALIDADE_MIN = 10;
/** A unidade pede vínculo com finalidade identificada. Exige reconhecimento válido (mesma prova). Nada é aceito pela unidade. */
export async function solicitarVinculoUnidade(p: { unidadeId: string; cpf: string; nascimento: string; finalidade: string; operador: string; sintetico?: boolean }) {
  const u = unidadeHabilitada(p.unidadeId);
  if (u.onboardingProprio) throw new ErroMember(422, "onboarding_proprio", "Esta unidade usa onboarding próprio.");
  const finalidade = p.finalidade.trim();
  if (finalidade.length < FINALIDADE_MIN) throw new ErroMember(400, "finalidade", "Informe a finalidade do vínculo.");
  const r = await reconhecer({ unidadeId: u.id, cpf: p.cpf, nascimento: p.nascimento, contexto: "atendimento", operador: p.operador });
  if (!r.reconhecido) throw new ErroMember(403, "nao_reconhecido", MSG_NAO_RECONHECIDO);
  const idt = (await um<{ id: number }>(sql`SELECT id FROM pax_member_identidades WHERE pax_id=${r.paxId}`))!;
  const ativo = await um<{ id: number }>(sql`SELECT id FROM pax_member_unidade_vinculos WHERE identidade_id=${idt.id} AND unidade_id=${u.id} AND estado='ativo'`);
  if (ativo) throw new ErroMember(409, "ja_vinculado", "Já existe vínculo ativo com esta unidade.");
  const ins = (await db.execute(sql`INSERT INTO pax_member_unidade_vinculos (identidade_id, unidade_id, finalidade, solicitado_por, expira_em, sintetico)
    VALUES (${idt.id}, ${u.id}, ${finalidade}, ${p.operador}, NOW() + interval '7 days', ${p.sintetico ?? false})
    ON CONFLICT (identidade_id, unidade_id) WHERE estado = 'pendente' DO NOTHING RETURNING id`)) as unknown as Linhas<{ id: number }>;
  const id = ins.rows[0]?.id ?? (await um<{ id: number }>(sql`SELECT id FROM pax_member_unidade_vinculos WHERE identidade_id=${idt.id} AND unidade_id=${u.id} AND estado='pendente'`))!.id;
  if (ins.rows[0]) {
    await db.execute(sql`INSERT INTO pax_member_outbox (tipo, canal, texto) VALUES ('pedido_vinculo_unidade', 'paxcare', ${textoMensagem("pedido_vinculo", { primeiroNome: "membro", instituto: u.nome, finalidade })})`);
    await evento("vinculo_unidade_solicitado", p.operador, { identidadeId: idt.id, detalhe: { unidade: u.id, finalidade } });
  }
  return { pedidoId: id, estado: "pendente", reenvio: !ins.rows[0], mensagem: "Pedido enviado ao titular no PAXCARE. Só ele pode aceitar." };
}

async function identidadeDoTitular(clientId: number) {
  const c = await um<{ cpf: string | null }>(sql`SELECT cpf FROM clients WHERE id=${clientId}`);
  const d = soDigitos(c?.cpf);
  const idt = cpfValido(d) ? await um<{ id: number }>(sql`SELECT id FROM pax_member_identidades WHERE cpf_hash=${hashCpf(d)} AND estado='ativa'`) : undefined;
  if (!idt) throw new ErroMember(404, "identidade", "Adesão ativa não encontrada.");
  return idt;
}
export async function pedidosDeUnidadeDoTitular(clientId: number) {
  await garantirPaxMember();
  let idt: { id: number };
  try { idt = await identidadeDoTitular(clientId); } catch { return []; }
  const r = ((await db.execute(sql`SELECT id, unidade_id, finalidade, estado, expira_em, (expira_em < NOW()) AS vencido, criado_em, decidido_em, associacao_local_em
    FROM pax_member_unidade_vinculos WHERE identidade_id=${idt.id} ORDER BY id DESC LIMIT 50`)) as unknown as Linhas<{ id: number; unidade_id: string; finalidade: string; estado: string; expira_em: string; vencido: boolean; criado_em: string; decidido_em: string | null; associacao_local_em: string | null }>).rows;
  return r.map((x) => ({ id: x.id, unidade: unidadePorId(x.unidade_id)?.nome ?? x.unidade_id, unidadeId: x.unidade_id, finalidade: x.finalidade, estado: x.estado === "pendente" && x.vencido ? "expirado" : x.estado, expiraEm: x.expira_em, criadoEm: x.criado_em, associacaoLocalEm: x.associacao_local_em }));
}

/** Decisão do titular autenticado. Aceito => associação local criada automaticamente (marca associacao_local_em). Atômico. */
export async function decidirVinculoUnidade(p: { clientId: number; pedidoId: number; decisao: "SIM" | "NAO"; ip: string | null }) {
  const idt = await identidadeDoTitular(p.clientId);
  const novo = p.decisao === "SIM" ? "ativo" : "recusado";
  const r = (await db.execute(sql`UPDATE pax_member_unidade_vinculos SET estado=${novo}, decidido_em=NOW(), associacao_local_em=CASE WHEN ${p.decisao === "SIM"} THEN NOW() ELSE NULL END
    WHERE id=${p.pedidoId} AND identidade_id=${idt.id} AND estado='pendente' AND expira_em > NOW() RETURNING unidade_id, finalidade`)) as unknown as Linhas<{ unidade_id: string; finalidade: string }>;
  if (!r.rows[0]) throw new ErroMember(409, "ja_decidido", "Pedido inexistente, expirado ou já respondido.");
  await db.execute(sql`INSERT INTO pax_member_decisoes (identidade_id, client_id, item, decisao, termo_versao, termo_hash, canal, evidencia)
    VALUES (${idt.id}, ${p.clientId}, 'vinculo_unidade', ${p.decisao}, ${TERMO_VERSAO}, ${hashBase()}, 'paxcare', ${JSON.stringify({ unidade: r.rows[0].unidade_id, finalidade: r.rows[0].finalidade, ip: p.ip, metodo: "paxcare_autenticado" })}::jsonb)`);
  await evento(p.decisao === "SIM" ? "vinculo_unidade_aceito" : "vinculo_unidade_recusado", "titular_paxcare", { identidadeId: idt.id, clientId: p.clientId, detalhe: { unidade: r.rows[0].unidade_id } });
  return { estado: novo, associacaoLocal: p.decisao === "SIM" };
}
export async function revogarVinculoUnidade(p: { clientId: number; unidadeId: string }) {
  const idt = await identidadeDoTitular(p.clientId);
  const r = (await db.execute(sql`UPDATE pax_member_unidade_vinculos SET estado='revogado', revogado_em=NOW() WHERE identidade_id=${idt.id} AND unidade_id=${p.unidadeId} AND estado='ativo' RETURNING id`)) as unknown as Linhas<unknown>;
  if (!r.rows.length) throw new ErroMember(404, "vinculo", "Vínculo ativo não encontrado.");
  await db.execute(sql`INSERT INTO pax_member_decisoes (identidade_id, client_id, acao, item, decisao, termo_versao, termo_hash, canal, evidencia)
    VALUES (${idt.id}, ${p.clientId}, 'revogacao', 'vinculo_unidade', 'NAO', ${TERMO_VERSAO}, ${hashBase()}, 'paxcare', ${JSON.stringify({ unidade: p.unidadeId })}::jsonb)`);
  await evento("vinculo_unidade_revogado", "titular_paxcare", { identidadeId: idt.id, clientId: p.clientId, detalhe: { unidade: p.unidadeId } });
  return { ok: true };
}
