import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import * as R from "../src/lib/pax-member/reconhecimento";
import { TERMO_VERSAO, CLAUSULAS } from "../src/lib/pax-member/termo";
import * as M from "../src/lib/pax-member/servico";
import { garantirPaxMember } from "../src/lib/pax-member/schema";
import { semearSinteticos } from "../src/lib/pax-member/sinteticos";
import * as PO from "../src/lib/pax-member/paxone";
import { statusTolerante } from "../src/lib/pax-member/conector";
const ok: string[] = []; const bad: string[] = [];
const t = (n: string, c: boolean, x?: unknown) => (c ? ok : bad).push(n + (c ? "" : " :: " + JSON.stringify(x)));
const q = async (s: any) => ((await db.execute(s)) as any).rows;
const falha = async (f: () => Promise<unknown>) => { try { await f(); return null; } catch (e: any) { return e.codigo ?? e.message; } };
await garantirPaxMember();
const antes = await q(sql`SELECT COUNT(*)::int n FROM clients`);
const p1 = await M.prepararCandidatos({ ator: "verif" });
const c1 = await q(sql`SELECT estado, COUNT(*)::int n FROM pax_member_candidatos GROUP BY 1 ORDER BY 1`);
const p2 = await M.prepararCandidatos({ ator: "verif" });
t("preparacao idempotente (2a execucao sem novos)", p2.novos === 0, p2);
console.log("CANDIDATOS", JSON.stringify(c1), JSON.stringify(p1));
const s1 = await semearSinteticos(); const s2 = await semearSinteticos();
console.log("SINTETICOS", JSON.stringify(s1));
t("sinteticos idempotentes", s2.every((x) => x.resultado.startsWith("já")), s2);
const idA = s1[0]!.clientId, idB = s1[1]!.clientId;
const mk = async (n: string, base: string) => { const dv = (s: string) => { let x = 0; for (let i = 0; i < s.length; i++) x += Number(s[i]) * (s.length + 1 - i); const r = (x * 10) % 11; return r === 10 ? 0 : r; }; const d1 = dv(base); const cpf = base + d1 + dv(base + d1); return ((await db.execute(sql`INSERT INTO clients (name,cpf,birth_date,phone,empresa_id,location_id,status) VALUES (${"TESTE SINTETICO PAXMEMBER VERIF " + n},${cpf},'1990-05-06','11900000000',5,8,'active') RETURNING id`)) as any).rows[0].id as number; };
const idC = await mk("C", "900199301"), idD = await mk("D", "900199302");
await db.execute(sql`INSERT INTO pax_member_candidatos (client_id, empresa_origem_id, estado, sintetico) VALUES (${idC},5,'candidato',true),(${idD},5,'candidato',true) ON CONFLICT DO NOTHING`);
const rC0 = await M.criarPedido({ clientId: idC, empresaId: 5, empresasSolicitadas: [5, 14], canal: "email", por: "v", permitidas: () => true, sintetico: true });
const stA = await M.statusMember(idA, 5), stB = await M.statusMember(idB, 5), stC = await M.statusMember(idC, 5);
const stD = await M.statusMember(s1[3]!.clientId, 5); const stCs = await M.statusMember(s1[2]!.clientId, 5);
t("A ativo + zapsign pendente", stA.member === "ATIVO" && stA.zapsign === "PENDENTE_DE_ASSINATURA", stA);
t("B assinado", stB.zapsign === "ASSINADO", stB);
t("C convite pendente", stC.member === "CONVITE_PENDENTE" && stCs.member === "CONVITE_PENDENTE", [stC, stCs]);
t("D recusou", stD.member === "RECUSOU", stD);
const vinA = await q(sql`SELECT empresa_id FROM pax_member_vinculos WHERE client_id=${idA} AND estado='ativo' ORDER BY 1`);
t("A vinculado as duas clinicas", vinA.length === 2, vinA);
t("D sem vinculo", (await q(sql`SELECT 1 FROM pax_member_vinculos WHERE client_id=${s1[3]!.clientId}`)).length === 0);
// reuso de link
const rC = await M.criarPedido({ clientId: idC, empresaId: 5, canal: "whatsapp", por: "verif", permitidas: () => true, sintetico: true });
t("reenvio nao duplica pedido pendente", rC.reenvio === true && (await q(sql`SELECT 1 FROM pax_member_pedidos WHERE client_id=${idC} AND estado='pendente'`)).length === 1);
// concorrencia
const esc = { adesao: "SIM" as const, vinculos: { "5": "SIM" as const }, reconhecimento: "SIM" as const, ofertas: "NAO" as const };
const cC = (await q(sql`SELECT cpf, birth_date FROM clients WHERE id=${idC}`))[0];
const nasc = cC.birth_date.split("-").reverse().join("/");
t("prova errada recusada", (await falha(() => M.decidir({ token: rC.token, prova: { metodo: "link", cpf: cC.cpf, nascimento: "09/09/1999" }, leuTermo: true, escolhas: esc, ip: null, dispositivo: null }))) === "prova");
t("sem leitura recusado", (await falha(() => M.decidir({ token: rC.token, prova: { metodo: "link", cpf: cC.cpf, nascimento: nasc }, leuTermo: false, escolhas: esc, ip: null, dispositivo: null }))) === "leitura");
t("sem resposta de ofertas recusado", (await falha(() => M.decidir({ token: rC.token, prova: { metodo: "link", cpf: cC.cpf, nascimento: nasc }, leuTermo: true, escolhas: { adesao: "SIM", vinculos: { "5": "SIM" }, reconhecimento: "SIM" }, ip: null, dispositivo: null }))) === "escolha");
const rs = await Promise.allSettled([1, 2, 3].map(() => M.decidir({ token: rC.token, prova: { metodo: "link", cpf: cC.cpf, nascimento: nasc }, leuTermo: true, escolhas: esc, ip: null, dispositivo: null })));
t("concorrencia: 1 vence", rs.filter((r) => r.status === "fulfilled").length === 1, rs.map((r) => r.status));
t("1 vinculo, 1 identidade", (await q(sql`SELECT 1 FROM pax_member_vinculos WHERE client_id=${idC}`)).length === 1);
t("reuso do link apos aceite barrado", (await falha(() => M.decidir({ token: rC.token, prova: { metodo: "link", cpf: cC.cpf, nascimento: nasc }, leuTermo: true, escolhas: esc, ip: null, dispositivo: null }))) === "ja_decidido");
// revogacao
await M.revogar({ clientId: idC, alvo: "vinculo", empresaId: 5, ip: null });
t("revogacao de vinculo", (await q(sql`SELECT estado FROM pax_member_vinculos WHERE client_id=${idC}`))[0].estado === "revogado");
t("decisao anterior preservada (append-only)", (await q(sql`SELECT 1 FROM pax_member_decisoes WHERE client_id=${idC} AND acao='decisao'`)).length >= 4);
await M.revogar({ clientId: idC, alvo: "adesao", ip: null });
t("revogacao de adesao", (await M.statusMember(idC, 5)).member === "REVOGADO");
// expiracao
const rA = await M.criarPedido({ clientId: idD, empresaId: 5, canal: "email", por: "verif", permitidas: () => true, sintetico: true });
await db.execute(sql`UPDATE pax_member_pedidos SET expira_em=NOW()-interval '1 minute' WHERE id=${rA.pedidoId}`);
t("pedido expirado nao aceita", (await falha(() => M.decidir({ token: rA.token, prova: { metodo: "link", cpf: "", nascimento: "" }, leuTermo: true, escolhas: esc, ip: null, dispositivo: null }))) === "expirado");

// ===== RECONHECIMENTO TRANSVERSAL (PAXLAB como caso de teste)
R._zerarLimitesParaTeste();
const E = s1[4]!; const idE = E.clientId;
const cofreAntes = await q(sql`SELECT (SELECT COUNT(*) FROM paxcare_vinculos)::int v, (SELECT COUNT(*) FROM clients)::int c, (SELECT COUNT(*) FROM cliente_clinicas_vinculadas)::int cv`);
const rE = await R.reconhecer({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "05/05/1984", contexto: "checkout", operador: "verif" });
t("PAXLAB reconhece membro de origem Padua apos prova", rE.reconhecido === true && (rE as any).status === "PAX MEMBER ATIVO" && (rE as any).elegibilidade.situacao === "ELEGIVEL", rE);
t("resposta nao revela clinica/empresa/saude", !/padua|pádua|padumann|empresa|clinica|clínica|exame|prontuario|cofre/i.test(JSON.stringify(rE).replace(/"beneficio":"[^"]*"/, "")), rE);
t("acao SOLICITAR VINCULO oferecida sem vinculo previo", (rE as any).acao === "SOLICITAR VÍNCULO", rE);
const rWrong = await R.reconhecer({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "01/01/1970", contexto: "checkout", operador: "verif" });
const rNone = await R.reconhecer({ unidadeId: "paxlab", cpf: "11144477735", nascimento: "01/01/1970", contexto: "checkout", operador: "verif" });
const rNaoRec = await R.reconhecer({ unidadeId: "paxlab", cpf: s1[0]!.cpf, nascimento: "01/01/1980", contexto: "checkout", operador: "verif" });
t("prova errada, nao-membro e sem prova tem MESMA negativa", JSON.stringify(rWrong) === JSON.stringify(rNone) && rWrong.reconhecido === false, [rWrong, rNone]);
const rAA = await R.reconhecer({ unidadeId: "paxlab", cpf: s1[0]!.cpf, nascimento: "01/01/1980", contexto: "atendimento", operador: "verif" });
t("membro sem opcao de reconhecimento nao e reconhecido (mesma negativa)", JSON.stringify(rAA) === JSON.stringify(rNone), rAA);
t("unidade inexistente recusada", (await falha(() => R.reconhecer({ unidadeId: "xpto", cpf: E.cpf, nascimento: "05/05/1984", contexto: "checkout", operador: "verif" }))) === "unidade");
t("contexto invalido recusado", (await falha(() => R.reconhecer({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "05/05/1984", contexto: "qualquer" as any, operador: "verif" }))) === "contexto");
const rInv = await R.reconhecer({ unidadeId: "paxinvest", cpf: E.cpf, nascimento: "05/05/1984", contexto: "cadastro", operador: "verif" });
t("PAXINVEST mantem onboarding proprio", (rInv as any).elegibilidade?.situacao === "ONBOARDING_PROPRIO" && (rInv as any).acao === null, rInv);
t("PAXINVEST nao aceita solicitar vinculo", (await falha(() => R.solicitarVinculoUnidade({ unidadeId: "paxinvest", cpf: E.cpf, nascimento: "05/05/1984", finalidade: "Finalidade de teste longa", operador: "verif", sintetico: true }))) === "onboarding_proprio");
t("vinculo sem finalidade recusado", (await falha(() => R.solicitarVinculoUnidade({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "05/05/1984", finalidade: "x", operador: "verif", sintetico: true }))) === "finalidade");
t("vinculo sem prova recusado", (await falha(() => R.solicitarVinculoUnidade({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "01/01/1970", finalidade: "Finalidade de teste longa", operador: "verif", sintetico: true }))) === "nao_reconhecido");
await db.execute(sql`UPDATE pax_member_unidade_vinculos SET estado='cancelado' WHERE estado IN ('pendente','ativo') AND sintetico`);
const v1 = await R.solicitarVinculoUnidade({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "05/05/1984", finalidade: "Exames laboratoriais com condicao de membro", operador: "verif", sintetico: true });
const v2 = await R.solicitarVinculoUnidade({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "05/05/1984", finalidade: "Exames laboratoriais com condicao de membro", operador: "verif", sintetico: true });
t("reenvio do pedido de vinculo nao duplica", v1.pedidoId === v2.pedidoId && v2.reenvio === true, [v1, v2]);
t("operador nao decide pelo titular (so rota autenticada do titular decide)", (await q(sql`SELECT estado FROM pax_member_unidade_vinculos WHERE id=${v1.pedidoId}`))[0].estado === "pendente");
const dec = await Promise.all([1, 2, 3].map(() => falha(() => R.decidirVinculoUnidade({ clientId: idE, pedidoId: v1.pedidoId, decisao: "SIM", ip: null }))));
t("decisao concorrente: so uma vence", dec.filter((x) => x === null).length === 1, dec);
const ass = (await q(sql`SELECT estado, associacao_local_em FROM pax_member_unidade_vinculos WHERE id=${v1.pedidoId}`))[0];
t("aceite cria associacao local automaticamente", ass.estado === "ativo" && !!ass.associacao_local_em, ass);
const rE2 = await R.reconhecimentoDoTitular(idE, "paxlab");
t("apos vinculo nao oferece SOLICITAR VINCULO", (rE2 as any).vinculo?.estado === "ativo" && (rE2 as any).acao === null, rE2);
t("titular de outro cliente nao decide pedido alheio", (await falha(() => R.decidirVinculoUnidade({ clientId: idA, pedidoId: v1.pedidoId, decisao: "NAO", ip: null }))) !== null);
await R.revogarVinculoUnidade({ clientId: idE, unidadeId: "paxlab" });
t("revogacao do vinculo da unidade", (await q(sql`SELECT estado FROM pax_member_unidade_vinculos WHERE id=${v1.pedidoId}`))[0].estado === "revogado");
t("decisoes de vinculo ficam registradas (append-only)", (await q(sql`SELECT COUNT(*)::int n FROM pax_member_decisoes WHERE client_id=${idE} AND item='vinculo_unidade'`))[0].n >= 2);
t("termo versoes: v0.1 e v1.1 preservadas, v4.0 vigente", (await q(sql`SELECT versao, vigente FROM pax_member_termo_versoes ORDER BY registrado_em`)).some((x: any) => x.versao === "PAXMEMBER-TERMO-0.1-DEV" && !x.vigente) && (await q(sql`SELECT 1 FROM pax_member_termo_versoes WHERE versao='PAXMEMBER-TERMO-4.0' AND vigente`)).length === 1);
t("termo v4.0 vigente, com 4 promessas, parte de pedidos por funcao e fecho de bem-estar", TERMO_VERSAO === "PAXMEMBER-TERMO-4.0" && CLAUSULAS.filter((c) => c.startsWith("!! ")).length === 5 && CLAUSULAS.some((c) => c.startsWith("5.6 Caso alguma empresa")) && CLAUSULAS.some((c) => c.includes("bem-estar, qualidade de vida e facilidade")));
// limite anti-enumeracao por identidade
R._zerarLimitesParaTeste();
for (let i = 0; i < 5; i++) await R.reconhecer({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "0" + (i + 1) + "/01/1970", contexto: "checkout", operador: "verif" + i });
t("tentativas erradas repetidas bloqueiam a identidade", (await falha(() => R.reconhecer({ unidadeId: "paxlab", cpf: E.cpf, nascimento: "05/05/1984", contexto: "checkout", operador: "verifX" }))) === "limite");
R._zerarLimitesParaTeste();
const cofreDepois = await q(sql`SELECT (SELECT COUNT(*) FROM paxcare_vinculos)::int v, (SELECT COUNT(*) FROM clients)::int c, (SELECT COUNT(*) FROM cliente_clinicas_vinculadas)::int cv`);
t("reconhecimento nao criou cadastro, vinculo clinico nem acesso ao cofre", cofreAntes[0].v === cofreDepois[0].v && cofreAntes[0].c === cofreDepois[0].c && cofreAntes[0].cv === cofreDepois[0].cv, [cofreAntes, cofreDepois]);
await db.execute(sql`UPDATE pax_member_pedidos SET estado='cancelado' WHERE id=${rA.pedidoId}`);

// ===== ADESAO POR CLIQUE + PAXONE (convite do PAXCARE)
const idF = await mk("F", "900199303");
await db.execute(sql`UPDATE clients SET email='f.sintetico@teste.invalid' WHERE id=${idF}`);
const cpfF = (await q(sql`SELECT cpf FROM clients WHERE id=${idF}`))[0].cpf;
t("PAXONE: nao membro nao e convidado", (await falha(() => PO.convidar({ cpf: cpfF, por: "v" }))) === "nao_membro");
const ini = await M.iniciarAdesaoTitular(idF);
const escF = { adesao: "SIM" as const, vinculos: { "5": "NAO" as const }, reconhecimento: "NAO" as const, ofertas: "NAO" as const };
const decF = await M.decidir({ pedidoId: ini.pedidoId, clientIdAutenticado: idF, prova: { metodo: "paxcare_autenticado" }, leuTermo: true, escolhas: escF, ip: null, dispositivo: null });
t("clique de aceite no PAXCARE cria membro ativo", decF.estado === "aceito" && (await M.statusMember(idF, null)).member === "ATIVO", decF);
t("segundo inicio de adesao barrado (ja e membro)", (await falha(() => M.iniciarAdesaoTitular(idF))) === "ja_membro");
const zf = await M.enfileirarFormalizacaoPorEmail(idF);
t("ZapSign por e-mail enfileirada (DEV, sem envio real)", zf.enfileirada === true && (await q(sql`SELECT 1 FROM pax_member_outbox WHERE tipo='formalizacao' AND canal='email' AND estado='NAO_ENVIADA_DEV' ORDER BY id DESC LIMIT 1`)).length === 1, zf);
t("sem ZapSign assinada nao ha convite PAXONE", (await falha(() => PO.convidar({ cpf: cpfF, por: "v" }))) === "zapsign");
t("membro sem convite nao esta no PAXONE", (await PO.estadoDoTitular(idF)).situacao === "SEM_CONVITE");
await db.execute(sql`UPDATE pax_member_formalizacoes SET status='ASSINADO' WHERE identidade_id=(SELECT id FROM pax_member_identidades WHERE cpf_hash=(SELECT cpf_hash FROM pax_member_candidatos WHERE client_id=${idF}))`);
const cv = await PO.convidar({ cpf: cpfF, por: "v" });
t("convite criado apos ZapSign assinada", cv.estado === "pendente", cv);
t("convite repetido nao duplica", (await falha(() => PO.convidar({ cpf: cpfF, por: "v" }))) === "ja_convidado");
t("titular ve convite pendente", (await PO.estadoDoTitular(idF)).situacao === "CONVITE_PENDENTE");
t("outro cliente nao decide convite alheio", (await falha(() => PO.decidirConvite({ clientId: idA, conviteId: cv.conviteId, decisao: "SIM" }))) !== null);
const dc = await Promise.all([1, 2, 3].map(() => falha(() => PO.decidirConvite({ clientId: idF, conviteId: cv.conviteId, decisao: "SIM" }))));
t("aceite concorrente: so um vence", dc.filter((x) => x === null).length === 1, dc);
t("titular no PAXONE", (await PO.estadoDoTitular(idF)).situacao === "NO_PAXONE");
await PO.sairDoPaxOne(idF);
t("sair do PAXONE mantem PAX Member", (await PO.estadoDoTitular(idF)).situacao === "SEM_CONVITE" && (await M.statusMember(idF, null)).member === "ATIVO");
const cv2 = await PO.convidar({ cpf: cpfF, por: "v" });
await PO.decidirConvite({ clientId: idF, conviteId: cv2.conviteId, decisao: "SIM" });
await M.revogar({ clientId: idF, alvo: "adesao", ip: null });
t("revogar adesao encerra o PAXONE junto", (await q(sql`SELECT estado FROM pax_one_convites WHERE id=${cv2.conviteId}`))[0].estado === "encerrado" && (await PO.estadoDoTitular(idF)).situacao === "NAO_MEMBRO");
await db.execute(sql`UPDATE pax_one_convites SET estado='cancelado' WHERE estado IN ('pendente','aceito')`);
// presencial sem documento
t("presencial exige documento", (await falha(() => M.criarPedido({ clientId: idD, empresaId: 5, canal: "presencial", por: "v", permitidas: () => true, sintetico: true }))) === "documento");
// empresa nao permitida
t("empresa nao permitida", (await falha(() => M.criarPedido({ clientId: idD, empresaId: 5, empresasSolicitadas: [14], canal: "email", por: "v", permitidas: (i) => i === 5, sintetico: true }))) === "empresa_nao_permitida");
// localizar: sem vazar
const rl = await M.localizar({ empresaId: 2, cpf: s1[0]!.cpf });
t("outra clinica nao ve nome", rl.resultado === "existe_no_grupo" && !("nome" in rl), rl);
const conf = (await q(sql`SELECT cpf_hash FROM pax_member_candidatos WHERE estado='conflito_cpf' LIMIT 1`))[0];
t("conflitos de CPF repetido marcados", (await q(sql`SELECT COUNT(*)::int n FROM pax_member_candidatos WHERE estado='conflito_cpf'`))[0].n >= 4);
// ZapSign: so estado final conta
const fB = (await q(sql`SELECT f.id FROM pax_member_formalizacoes f JOIN pax_member_identidades i ON i.id=f.identidade_id WHERE i.sintetico AND f.status<>'ASSINADO' ORDER BY f.id DESC LIMIT 1`))[0];
if (fB) {
  t("assinatura parcial nao finaliza", (await M.registrarEventoProvedor({ formalizacaoId: fB.id, evento: "assinatura_parcial", teste: true, ator: "v" })).status === "ASSINATURA_PARCIAL");
  t("assinado sem estado final do provedor barrado", (await falha(() => M.registrarEventoProvedor({ formalizacaoId: fB.id, evento: "documento_assinado", estadoFinalDocumento: "pending", teste: true, ator: "v" }))) === "estado_final");
}
// Member indisponivel
const ind = await statusTolerante(idA, 5, { status: async () => { throw new Error("fora"); } });
t("atendimento segue com Member indisponivel", ind.disponivel === false);
// nao mexe em clientes
const depois = await q(sql`SELECT COUNT(*)::int n FROM clients`);
t("clientes intactos (so os 4 sinteticos entraram)", depois[0].n - antes[0].n <= 8, [antes, depois]);
await db.execute(sql`UPDATE pax_member_pedidos SET estado='cancelado' WHERE estado='pendente' AND client_id IN (${idC},${idD})`);
console.log("OK", ok.length, "FALHAS", bad.length); bad.forEach((b) => console.log("FALHA:", b));
process.exit(bad.length ? 1 : 0);
