/**
 * PAX Member: vínculo de clínica por CPF, aceite do titular, vitrine, recomendações e nota.
 * PostgreSQL descartável, sem rede e sem envio real. Todos os dados são sintéticos.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";
import { CPF_A, CPF_B, CPF_SEM, NASC, criarEsquemaMinimo, criarIdentidade, cpfDe, semearBase } from "./helpers/pax-member-esquema-teste";

const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
process.env.SESSION_SECRET = "segredo-de-teste-pax-member";

let pool: any;
let M: typeof import("../lib/pax-member/servico");
let VC: typeof import("../lib/pax-member/vinculo-clinica");
let VT: typeof import("../lib/pax-member/vitrine");
let DIR: typeof import("../lib/pax-member/diretorio");
let REC: typeof import("../lib/pax-member/reconhecimento");

const falha = async (p: Promise<unknown>): Promise<{ http: number; codigo: string; msg: string }> => {
  try { await p; } catch (e: any) { return { http: e.http, codigo: e.codigo, msg: e.message }; }
  throw new Error("era esperado erro");
};

const identidade = (cpf: string, nome: string, o: { nasc?: string; estado?: string; rede?: boolean } = {}) => criarIdentidade(pool, M.hashCpf, M.mascaraCpf, cpf, nome, o);

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await criarEsquemaMinimo(pool);
  M = await import("../lib/pax-member/servico");
  VC = await import("../lib/pax-member/vinculo-clinica");
  VT = await import("../lib/pax-member/vitrine");
  DIR = await import("../lib/pax-member/diretorio");
  REC = await import("../lib/pax-member/reconhecimento");
  await (await import("../lib/pax-member/vitrine-schema")).garantirVitrine();
}, 90_000);
afterAll(async () => { try { await pool?.end(); } catch { /* */ } pg.parar(); });

// ids fixos depois do beforeEach: empresas 1 Pádua, 2 Padumann, 3 Esteves, 4 Clínica Sul (PR), 5 inativa, 6 laboratório (não clínica)
beforeEach(async () => {
  REC._zerarLimitesParaTeste();
  await semearBase(pool);
});

const pedirComo = (cpf: string, empresaId: number, nasc = NASC, op = "colab:1", finalidade?: string) => VC.solicitarVinculoClinica({ empresaId, cpf, nascimento: nasc, operador: op, finalidade, sintetico: true });

describe("vínculo de clínica: pedido da recepção (determinístico)", () => {
  it("CPF + nascimento corretos de membro reconhecido criam pedido pendente com validade de 7 dias e aviso na fila de saída", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const r = await pedirComo(CPF_A, 3);
    expect(r.estado).toBe("pendente"); expect(r.reenvio).toBe(false); expect(r.clinica).toBe("Odontologia Esteves");
    const dias = (new Date(r.expiraEm).getTime() - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.9); expect(dias).toBeLessThanOrEqual(7.01);
    const ob = (await pool.query(`SELECT canal, estado, texto FROM pax_member_outbox`)).rows;
    expect(ob).toHaveLength(1); expect(ob[0].estado).toBe("NAO_ENVIADA_DEV"); expect(ob[0].canal).toBe("paxcare");
  });

  it("toda recusa de prova tem a MESMA resposta (anti-enumeração): CPF inválido, sem adesão, nascimento errado, sem reconhecimento, adesão revogada", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    await identidade(CPF_B, "Carlúcia Teste Santos", { rede: false });
    await identidade(cpfDe("555666777"), "Revogada Teste", { estado: "revogada" });
    const outros = [
      () => pedirComo("123", 3), () => pedirComo(CPF_SEM, 3), () => pedirComo(CPF_A, 3, "01/01/2000"), () => pedirComo(CPF_A, 3, "texto"), () => pedirComo(CPF_B, 3), () => pedirComo(cpfDe("555666777"), 3),
    ];
    const rs = [];
    for (const p of outros) { REC._zerarLimitesParaTeste(); rs.push(await falha(p())); }
    for (const x of rs) { expect(x.http).toBe(403); expect(x.codigo).toBe("nao_reconhecido"); expect(x.msg).toBe(REC.MSG_NAO_RECONHECIDO); }
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_pedidos_clinica`)).rows[0].n).toBe(0);
  });

  it("a auditoria e a fila de saída nunca gravam o CPF inteiro", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    await pedirComo(CPF_A, 3); await falha(pedirComo(CPF_A, 3, "02/02/2002"));
    const tudo = JSON.stringify((await pool.query(`SELECT * FROM pax_member_eventos`)).rows) + JSON.stringify((await pool.query(`SELECT * FROM pax_member_outbox`)).rows)
      + JSON.stringify((await pool.query(`SELECT * FROM pax_member_pedidos_clinica`)).rows);
    expect(tudo).not.toContain(CPF_A); expect(tudo).not.toContain(M.hashCpf(CPF_A));
    const negados = (await pool.query(`SELECT detalhe FROM pax_member_eventos WHERE tipo='vinculo_clinica_negado'`)).rows;
    expect(negados).toHaveLength(1); expect(negados[0].detalhe.motivo).toBe("sem_elegibilidade_ou_prova");
  });

  it("repetir o pedido não duplica: continua um só pendente e avisa que é reenvio, sem novo aviso na fila", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const a = await pedirComo(CPF_A, 3); const b = await pedirComo(CPF_A, 3);
    expect(b.pedidoId).toBe(a.pedidoId); expect(b.reenvio).toBe(true);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_pedidos_clinica`)).rows[0].n).toBe(1);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_outbox`)).rows[0].n).toBe(1);
  });

  it("clínica inativa, de outro tipo ou inexistente = 404; finalidade curta = 400", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    for (const id of [5, 6, 999]) expect((await falha(pedirComo(CPF_A, id))).http).toBe(404);
    const f = await falha(pedirComo(CPF_A, 3, NASC, "colab:1", "curta")); expect(f.http).toBe(400); expect(f.codigo).toBe("finalidade");
  });

  it("CPF repetido em dois cadastros = 409 conflito_cpf e nenhum pedido é criado", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    await pool.query(`INSERT INTO clients (name, cpf, birth_date, empresa_id) VALUES ('Duplicata', $1, '1990-05-20', 1)`, [CPF_A]);
    const f = await falha(pedirComo(CPF_A, 3)); expect(f.http).toBe(409); expect(f.codigo).toBe("conflito_cpf");
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_pedidos_clinica`)).rows[0].n).toBe(0);
  });

  it("cadastro apagado (deleted_at) não conta para o CPF repetido", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    await pool.query(`INSERT INTO clients (name, cpf, birth_date, empresa_id, deleted_at) VALUES ('Apagado', $1, '1990-05-20', 1, NOW())`, [CPF_A]);
    expect((await pedirComo(CPF_A, 3)).estado).toBe("pendente");
  });

  it("limite por identidade: cinco provas erradas bloqueiam, até a prova certa recebe 429", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    for (let i = 0; i < 5; i++) expect((await falha(pedirComo(CPF_A, 3, "01/01/2001", `colab:${i}`))).http).toBe(403);
    const f = await falha(pedirComo(CPF_A, 3, NASC, "colab:99")); expect(f.http).toBe(429);
  });

  it("limite por operador: a 31ª consulta em 10 minutos recebe 429", async () => {
    for (let i = 0; i < 30; i++) await falha(pedirComo(cpfDe(String(100000000 + i * 7919).slice(0, 9)), 3, NASC, "colab:777"));
    expect((await falha(pedirComo(CPF_A, 3, NASC, "colab:777"))).http).toBe(429);
  });

  it("quem já tem vínculo ativo com a clínica recebe 409 ja_vinculado", async () => {
    const id = await identidade(CPF_A, "Dayana Teste Silva");
    await pool.query(`INSERT INTO pax_member_vinculos (identidade_id, client_id, empresa_id, sintetico) VALUES ($1, 1, 3, true)`, [id]);
    const f = await falha(pedirComo(CPF_A, 3)); expect(f.http).toBe(409); expect(f.codigo).toBe("ja_vinculado");
  });

  it("pedido vencido vira 'expirado' (guardado) e a recepção consegue pedir de novo", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const a = await pedirComo(CPF_A, 3);
    await pool.query(`UPDATE pax_member_pedidos_clinica SET expira_em = NOW() - interval '1 minute' WHERE id=$1`, [a.pedidoId]);
    const b = await pedirComo(CPF_A, 3);
    expect(b.pedidoId).not.toBe(a.pedidoId); expect(b.reenvio).toBe(false);
    const estados = (await pool.query(`SELECT id, estado FROM pax_member_pedidos_clinica ORDER BY id`)).rows;
    expect(estados.map((x: any) => x.estado)).toEqual(["expirado", "pendente"]);
  });
});

describe("vínculo de clínica: aceite do titular (determinístico)", () => {
  it("o titular só vê os próprios pedidos pendentes e o outro titular não vê nada", async () => {
    await identidade(CPF_A, "Dayana Teste Silva"); await identidade(CPF_B, "Carlúcia Teste Santos");
    await pedirComo(CPF_A, 3);
    const a = await VC.pedidosClinicaDoTitular(1); const b = await VC.pedidosClinicaDoTitular(2);
    expect(a).toHaveLength(1); expect(a[0]!.clinica).toBe("Odontologia Esteves"); expect(a[0]!.categorias).toEqual(["Odontologia"]); expect(b).toEqual([]);
    expect(await VC.pedidosClinicaDoTitular(3)).toEqual([]); // sem adesão
  });

  it("aceitar SIM cria o vínculo ativo, aparece sozinho no diretório e sai das pendentes, com decisão e evento gravados", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const p = await pedirComo(CPF_A, 3);
    const antes = await DIR.diretorioDoTitular(1);
    expect(antes.categorias.find((c) => c.slug === "odontologia")!.lista[0]!.souCliente).toBe(false);
    const r = await VC.decidirVinculoClinica({ clientId: 1, pedidoId: p.pedidoId, decisao: "SIM", ip: "127.0.0.1" });
    expect(r).toMatchObject({ estado: "aceito", empresaId: 3, vinculoAtivo: true, clinica: "Odontologia Esteves" });
    const v = (await pool.query(`SELECT estado, client_id, revogado_em FROM pax_member_vinculos WHERE empresa_id=3`)).rows;
    expect(v).toEqual([{ estado: "ativo", client_id: 1, revogado_em: null }]);
    expect(await VC.pedidosClinicaDoTitular(1)).toEqual([]);
    const depois = await DIR.diretorioDoTitular(1);
    const odo = depois.categorias.find((c) => c.slug === "odontologia")!;
    expect(odo.lista[0]).toMatchObject({ nome: "Odontologia Esteves", souCliente: true, especialidades: ["Implantodontia"] });
    expect((await DIR.origensDoCliente(1)).get(3)).toEqual(new Set(["pax_member"]));
    expect((await pool.query(`SELECT item, decisao, canal FROM pax_member_decisoes`)).rows).toEqual([{ item: "vinculo", decisao: "SIM", canal: "paxcare" }]);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_eventos WHERE tipo='vinculo_clinica_aceito'`)).rows[0].n).toBe(1);
  });

  it("recusar NAO não cria vínculo, guarda a decisão e libera a clínica para pedir de novo depois", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const p = await pedirComo(CPF_A, 3);
    expect((await VC.decidirVinculoClinica({ clientId: 1, pedidoId: p.pedidoId, decisao: "NAO", ip: null })).vinculoAtivo).toBe(false);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_vinculos`)).rows[0].n).toBe(0);
    expect((await pool.query(`SELECT decisao FROM pax_member_decisoes`)).rows[0].decisao).toBe("NAO");
    expect((await pedirComo(CPF_A, 3)).pedidoId).not.toBe(p.pedidoId);
  });

  it("o outro titular, o pedido vencido, o já respondido e o número inválido recebem a MESMA resposta 409", async () => {
    await identidade(CPF_A, "Dayana Teste Silva"); await identidade(CPF_B, "Carlúcia Teste Santos");
    const p = await pedirComo(CPF_A, 3);
    const alheio = await falha(VC.decidirVinculoClinica({ clientId: 2, pedidoId: p.pedidoId, decisao: "SIM", ip: null }));
    await pool.query(`UPDATE pax_member_pedidos_clinica SET expira_em = NOW() - interval '1 second' WHERE id=$1`, [p.pedidoId]);
    const vencido = await falha(VC.decidirVinculoClinica({ clientId: 1, pedidoId: p.pedidoId, decisao: "SIM", ip: null }));
    const inexistente = await falha(VC.decidirVinculoClinica({ clientId: 1, pedidoId: 99999, decisao: "SIM", ip: null }));
    const invalido = await falha(VC.decidirVinculoClinica({ clientId: 1, pedidoId: Number.NaN, decisao: "SIM", ip: null }));
    for (const x of [alheio, vencido, inexistente, invalido]) { expect(x.http).toBe(409); expect(x.codigo).toBe("ja_decidido"); }
    expect(new Set([alheio.msg, vencido.msg, inexistente.msg, invalido.msg]).size).toBe(1);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_vinculos`)).rows[0].n).toBe(0);
    const semAdesao = await falha(VC.decidirVinculoClinica({ clientId: 3, pedidoId: p.pedidoId, decisao: "SIM", ip: null })); expect(semAdesao.http).toBe(404);
  });

  it("duas respostas ao mesmo tempo: só uma vence e existe um único vínculo", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const p = await pedirComo(CPF_A, 3);
    const rs = await Promise.allSettled([1, 2, 3, 4].map(() => VC.decidirVinculoClinica({ clientId: 1, pedidoId: p.pedidoId, decisao: "SIM", ip: null })));
    expect(rs.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rs.filter((r) => r.status === "rejected").every((r: any) => r.reason.http === 409)).toBe(true);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_vinculos WHERE empresa_id=3`)).rows[0].n).toBe(1);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM pax_member_decisoes`)).rows[0].n).toBe(1);
  });

  it("vínculo revogado volta a ficar ativo pelo mesmo caminho, sem criar segunda linha", async () => {
    const id = await identidade(CPF_A, "Dayana Teste Silva");
    await pool.query(`INSERT INTO pax_member_vinculos (identidade_id, client_id, empresa_id, estado, revogado_em, sintetico) VALUES ($1, 1, 3, 'revogado', NOW(), true)`, [id]);
    const p = await pedirComo(CPF_A, 3);
    await VC.decidirVinculoClinica({ clientId: 1, pedidoId: p.pedidoId, decisao: "SIM", ip: null });
    const v = (await pool.query(`SELECT estado, revogado_em FROM pax_member_vinculos`)).rows;
    expect(v).toEqual([{ estado: "ativo", revogado_em: null }]);
  });

  it("a recepção só enxerga e só cancela os pedidos da própria clínica", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const p = await pedirComo(CPF_A, 3);
    expect(await VC.listarPedidosClinicaDaEmpresa(4)).toEqual([]);
    const lista = await VC.listarPedidosClinicaDaEmpresa(3);
    expect(lista).toHaveLength(1); expect(lista[0]).toMatchObject({ estado: "pendente", primeiroNome: "Dayana", cpfMascarado: M.mascaraCpf(CPF_A) });
    expect(JSON.stringify(lista)).not.toContain(CPF_A);
    expect((await falha(VC.cancelarPedidoClinica(p.pedidoId, 4, "colab:9"))).http).toBe(404);
    expect(await VC.cancelarPedidoClinica(p.pedidoId, 3, "colab:1")).toEqual({ ok: true });
    expect((await falha(VC.decidirVinculoClinica({ clientId: 1, pedidoId: p.pedidoId, decisao: "SIM", ip: null }))).http).toBe(409);
    expect((await falha(VC.cancelarPedidoClinica(p.pedidoId, null, "titular"))).http).toBe(404); // já cancelado
  });

  it("o dono da plataforma (empresa nula) cancela pedido de qualquer clínica", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    const p = await pedirComo(CPF_A, 4);
    expect(await VC.cancelarPedidoClinica(p.pedidoId, null, "titular_1")).toEqual({ ok: true });
  });
});

const publicar = async (empresaId: number, extra: Record<string, unknown> = {}) => {
  await VT.salvarVitrine(empresaId, { chamada: `Chamada ${empresaId}`, diferencial: `Diferencial ${empresaId}`, sobre: "Sobre", destaques: ["Destaque"], publicada: true, ...extra });
  await VT.definirModulo(empresaId, true, "titular_1");
};

describe("vitrine e recomendações (determinístico, com banco)", () => {
  it("tabela de UF vem do banco: 27 unidades e regiões corretas", async () => {
    const r = (await pool.query(`SELECT regiao, COUNT(*)::int n FROM brasil_ufs GROUP BY regiao ORDER BY regiao`)).rows;
    expect(r).toEqual([{ regiao: "Centro-Oeste", n: 4 }, { regiao: "Nordeste", n: 9 }, { regiao: "Norte", n: 7 }, { regiao: "Sudeste", n: 4 }, { regiao: "Sul", n: 3 }]);
    expect((await pool.query(`SELECT regiao FROM brasil_ufs WHERE uf='PR'`)).rows[0].regiao).toBe("Sul");
  });

  it("só aparece como recomendação a clínica com módulo ativo, vitrine publicada e conteúdo mínimo", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    await VT.salvarVitrine(2, { chamada: "C", diferencial: "D", publicada: true }); // publicada, módulo desligado
    await VT.definirModulo(3, true, "titular_1"); // módulo ligado, sem vitrine
    await VT.salvarVitrine(4, { chamada: "C", diferencial: "D", publicada: false }); await VT.definirModulo(4, true, "titular_1"); // não publicada
    expect((await VT.recomendacoesDoTitular(1, {})).recomendacoes).toEqual([]);
    await VT.definirModulo(2, true, "titular_1");
    const r = await VT.recomendacoesDoTitular(1, {});
    expect(r.recomendacoes.map((x) => x.empresaId)).toEqual([2]);
    expect(r.recomendacoes[0]).toMatchObject({ nome: "Instituto Padumann", regiao: "Sudeste", estado: "SP", cidade: "São Paulo", chamada: "C", diferencial: "D" });
    expect(r.recomendacoes[0]!.nota).toEqual(VT.SEM_NOTA);
  });

  it("clínica inativa, de outro tipo, com chamada vazia ou conteúdo despublicado nunca aparece, e a tela cheia dá 404", async () => {
    for (const id of [5, 6]) { await pool.query(`INSERT INTO empresa_vitrine (empresa_id, modulo_ativo, publicada, chamada, diferencial) VALUES ($1, true, true, 'C', 'D')`, [id]); }
    await pool.query(`INSERT INTO empresa_vitrine (empresa_id, modulo_ativo, publicada, chamada, diferencial) VALUES (3, true, true, '  ', 'D')`);
    expect((await VT.recomendacoesDoTitular(1, {})).total).toBe(0);
    for (const id of [3, 5, 6, 999, Number.NaN, -1]) { const f = await falha(VT.vitrineParaTitular(1, id)); expect(f.http).toBe(404); }
  });

  it("quem já é cliente da clínica (cadastro, vínculo adicional ou PAX Member) não a vê recomendada; ao virar cliente, ela sai sozinha", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    for (const id of [1, 2, 3, 4]) await publicar(id);
    // cliente 1 é cadastrado na empresa 1 (cadastro)
    expect((await VT.recomendacoesDoTitular(1, {})).recomendacoes.map((x) => x.empresaId).sort()).toEqual([2, 3, 4]);
    await pool.query(`INSERT INTO cliente_clinicas_vinculadas (client_id, empresa_id) VALUES (1, 2)`);
    expect((await VT.recomendacoesDoTitular(1, {})).recomendacoes.map((x) => x.empresaId).sort()).toEqual([3, 4]);
    const p = await pedirComo(CPF_A, 3);
    await VC.decidirVinculoClinica({ clientId: 1, pedidoId: p.pedidoId, decisao: "SIM", ip: null });
    expect((await VT.recomendacoesDoTitular(1, {})).recomendacoes.map((x) => x.empresaId)).toEqual([4]);
    await pool.query(`UPDATE cliente_clinicas_vinculadas SET revogado_em = NOW()`); // vínculo adicional revogado: volta a ser recomendação
    expect((await VT.recomendacoesDoTitular(1, {})).recomendacoes.map((x) => x.empresaId).sort()).toEqual([2, 4]);
  });

  it("duas categorias na mesma clínica = uma entrada; filtros e opções vêm do banco; região vem da tabela de UF", async () => {
    await identidade(CPF_A, "Dayana Teste Silva");
    for (const id of [2, 3, 4]) await publicar(id);
    const r = await VT.recomendacoesDoTitular(1, {});
    const sul = r.recomendacoes.find((x) => x.empresaId === 4)!;
    expect(sul.categorias.map((c) => c.slug)).toEqual(["estetica", "medicina"]); expect(sul.regiao).toBe("Sul");
    expect(r.facetas.regioes).toEqual(["Sudeste", "Sul"]);
    expect(r.facetas.estados.map((e) => e.uf)).toEqual(["PR", "RS", "SP"]);
    expect(r.facetas.estados.find((e) => e.uf === "PR")!.nome).toBe("Paraná");
    expect((await VT.recomendacoesDoTitular(1, { categoria: "odontologia" })).recomendacoes.map((x) => x.empresaId)).toEqual([3]);
    expect((await VT.recomendacoesDoTitular(1, { regiao: "sul", especialidade: "harmonizacao" })).recomendacoes.map((x) => x.empresaId)).toEqual([4]);
    expect((await VT.recomendacoesDoTitular(1, { cidade: "porto alegre" })).recomendacoes.map((x) => x.empresaId)).toEqual([4]);
    expect((await VT.recomendacoesDoTitular(1, { regiao: "Norte" })).recomendacoes).toEqual([]);
    expect((await VT.recomendacoesDoTitular(1, { regiao: "Norte" })).total).toBe(3); // total sem filtro
  });

  it("UF fora da tabela deixa a região em branco e a clínica continua na lista", async () => {
    await pool.query(`UPDATE empresas SET estado='XX' WHERE id=4`); await publicar(4);
    const r = (await VT.recomendacoesDoTitular(1, {})).recomendacoes;
    expect(r).toHaveLength(1); expect(r[0]!.regiao).toBeNull();
  });

  it("módulo só liga pelo mecanismo do dono; desligar e despublicar nunca apagam o conteúdo", async () => {
    await publicar(3);
    const ligado = await VT.lerVitrineAdmin(3); expect(ligado.moduloAtivo).toBe(true); expect(ligado.moduloAtivadoEm).not.toBeNull();
    const desligado = await VT.definirModulo(3, false, "titular_1");
    expect(desligado.moduloAtivo).toBe(false); expect(desligado.chamada).toBe("Chamada 3"); expect(desligado.moduloAtivadoEm).not.toBeNull();
    expect((await VT.recomendacoesDoTitular(1, {})).recomendacoes).toEqual([]);
    await VT.definirModulo(3, true, "titular_1");
    const despub = await VT.salvarVitrine(3, { chamada: "Chamada 3", diferencial: "Diferencial 3", publicada: false });
    expect(despub.publicada).toBe(false); expect(despub.moduloAtivo).toBe(true);
    expect((await VT.recomendacoesDoTitular(1, {})).recomendacoes).toEqual([]);
    expect((await falha(VT.salvarVitrine(3, { chamada: "", diferencial: "x", publicada: true }))).http).toBe(422);
    expect((await VT.lerVitrineAdmin(3)).diferencial).toBe("Diferencial 3"); // recusa não estraga o salvo
  });

  it("salvar conteúdo da clínica não liga o módulo nem muda quem ligou", async () => {
    await VT.salvarVitrine(3, { chamada: "C", diferencial: "D", publicada: true });
    expect((await VT.lerVitrineAdmin(3)).moduloAtivo).toBe(false);
    await VT.definirModulo(3, true, "titular_1"); await VT.salvarVitrine(3, { chamada: "C2", diferencial: "D2", publicada: true });
    const v = await VT.lerVitrineAdmin(3); expect(v.moduloAtivo).toBe(true); expect(v.chamada).toBe("C2");
    expect((await falha(VT.lerVitrineAdmin(5))).http).toBe(404); expect((await falha(VT.salvarVitrine(6, {}))).http).toBe(404);
  });
});

describe("nota e avaliação dos clientes (determinístico, com banco)", () => {
  it("só quem é cliente da clínica avalia (403 para quem não é) e o texto do comentário é guardado como texto", async () => {
    await publicar(3);
    expect((await falha(VT.avaliarClinica(1, 3, { atendimento: 5, qualidade: 5 }))).http).toBe(403);
    await pool.query(`INSERT INTO cliente_clinicas_vinculadas (client_id, empresa_id) VALUES (1, 3)`);
    const r = await VT.avaliarClinica(1, 3, { atendimento: 5, qualidade: 4, comentario: "<script>x</script> Ótimo" });
    expect(r.podeAvaliar).toBe(true); expect(r.minha).toEqual({ atendimento: 5, qualidade: 4, comentario: "<script>x</script> Ótimo" });
    expect(r.nota).toMatchObject({ total: 1, geral: 4.5, atendimento: 5, qualidade: 4 });
  });

  it("nota inválida = 400 e nada é gravado; avaliar clínica inexistente = 404", async () => {
    await pool.query(`INSERT INTO cliente_clinicas_vinculadas (client_id, empresa_id) VALUES (1, 3)`);
    for (const b of [{ atendimento: 0, qualidade: 5 }, { atendimento: 5, qualidade: 6 }, { atendimento: 4.5, qualidade: 5 }, { atendimento: "5", qualidade: 5 }, {}]) expect((await falha(VT.avaliarClinica(1, 3, b))).http).toBe(400);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM empresa_avaliacoes`)).rows[0].n).toBe(0);
    expect((await falha(VT.avaliarClinica(1, 999, { atendimento: 5, qualidade: 5 }))).http).toBe(404);
  });

  it("uma avaliação ativa por cliente: a nova desativa a anterior, o histórico fica guardado e a nota não infla", async () => {
    await pool.query(`INSERT INTO cliente_clinicas_vinculadas (client_id, empresa_id) VALUES (1, 3)`);
    await VT.avaliarClinica(1, 3, { atendimento: 1, qualidade: 1, comentario: "ruim" });
    const r = await VT.avaliarClinica(1, 3, { atendimento: 5, qualidade: 5, comentario: "melhorou" });
    expect(r.nota).toMatchObject({ total: 1, geral: 5 }); expect(r.minha!.comentario).toBe("melhorou");
    expect((await pool.query(`SELECT ativa FROM empresa_avaliacoes ORDER BY id`)).rows.map((x: any) => x.ativa)).toEqual([false, true]);
  });

  it("dois envios simultâneos do mesmo cliente terminam sem erro e deixam uma só ativa", async () => {
    await pool.query(`INSERT INTO cliente_clinicas_vinculadas (client_id, empresa_id) VALUES (1, 3)`);
    const rs = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => VT.avaliarClinica(1, 3, { atendimento: ((i % 5) + 1) as number, qualidade: 3, comentario: `v${i}` })));
    expect(rs.every((r) => r.status === "fulfilled")).toBe(true);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM empresa_avaliacoes WHERE ativa`)).rows[0].n).toBe(1);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM empresa_avaliacoes`)).rows[0].n).toBe(5);
  });

  it("a nota pública é a média das avaliações ativas de todos os clientes (incluindo as de demonstração sem cliente) e aparece na recomendação e na tela cheia", async () => {
    await identidade(CPF_B, "Carlúcia Teste Santos");
    await pool.query(`INSERT INTO clients (name, cpf, empresa_id) VALUES ('Terceira', NULL, 3)`); // client 4 cliente da empresa 3
    await publicar(3);
    await pool.query(`INSERT INTO empresa_avaliacoes (empresa_id, client_id, atendimento, qualidade, comentario, sintetico) VALUES (3, NULL, 5, 5, 'Equipe atenciosa', true), (3, NULL, 4, 4, '', true), (3, NULL, 5, 4, 'Bom resultado', true)`);
    await pool.query(`INSERT INTO empresa_avaliacoes (empresa_id, client_id, atendimento, qualidade, comentario, ativa, sintetico) VALUES (3, NULL, 1, 1, 'antiga', false, true)`);
    await VT.avaliarClinica(4, 3, { atendimento: 3, qualidade: 3, comentario: "Regular" });
    const rec = (await VT.recomendacoesDoTitular(2, {})).recomendacoes[0]!;
    expect(rec.nota).toMatchObject({ total: 4, atendimento: 4.3, qualidade: 4, geral: 4.1 });
    const tela = await VT.vitrineParaTitular(2, 3);
    expect(tela.nota.total).toBe(4); expect(tela.souCliente).toBe(false);
    expect(tela.avaliacoes.map((a) => a.comentario).sort()).toEqual(["Bom resultado", "Equipe atenciosa", "Regular"]); // sem comentário vazio e sem a inativa
    expect(JSON.stringify(tela.avaliacoes)).not.toMatch(/client|nome|Terceira/i);
    expect(tela).toMatchObject({ nome: "Odontologia Esteves", sobre: "Sobre", destaques: ["Destaque"], chamada: "Chamada 3", diferencial: "Diferencial 3", regiao: "Sul" });
  });

  it("clínica sem avaliação mostra nota vazia, nunca 0,0; dados de demonstração não ficam ligados a cliente real", async () => {
    await publicar(3);
    const t = await VT.vitrineParaTitular(1, 3);
    expect(t.nota).toEqual(VT.SEM_NOTA); expect(t.avaliacoes).toEqual([]);
    await pool.query(`INSERT INTO empresa_avaliacoes (empresa_id, client_id, atendimento, qualidade, sintetico) VALUES (3, NULL, 5, 5, true)`);
    expect((await pool.query(`SELECT COUNT(*)::int n FROM empresa_avaliacoes WHERE sintetico AND client_id IS NOT NULL`)).rows[0].n).toBe(0);
  });

  it("avaliação por cliente vale em clínica sem vitrine, mas a nota só fica pública com o módulo ativo", async () => {
    await pool.query(`INSERT INTO cliente_clinicas_vinculadas (client_id, empresa_id) VALUES (1, 4)`);
    await VT.avaliarClinica(1, 4, { atendimento: 4, qualidade: 4 });
    expect((await VT.avaliacaoDoTitular(1, 4)).nota.geral).toBe(4);
    expect((await falha(VT.vitrineParaTitular(2, 4))).http).toBe(404);
    expect((await VT.recomendacoesDoTitular(2, {})).recomendacoes).toEqual([]);
  });

  it("agrega a resposta da clínica do titular: quem não é cliente não pode avaliar e não tem avaliação própria", async () => {
    const a = await VT.avaliacaoDoTitular(1, 3);
    expect(a).toMatchObject({ podeAvaliar: false, minha: null, clinica: "Odontologia Esteves" });
  });
});
