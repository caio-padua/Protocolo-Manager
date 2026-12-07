/** Conversa interna PaxCare: mesmo menu da clínica, isolamento por clínica, documento só localizado, equipe como destino. Banco descartável, dados sintéticos. */
import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { bancoAtendimentoIsolado } from "./helpers/pg-atendimento-isolado";

const h = vi.hoisted(() => ({ pg: null as any, eventos: [] as any[], credito: true, catalogo: [] as any[] }));
vi.mock("@workspace/db", async () => {
  const real = await vi.importActual<typeof import("@workspace/db")>("@workspace/db");
  return { ...real, pool: { query: (...a: any[]) => h.pg.query(...a), connect: (...a: any[]) => h.pg.connect(...a) } };
});
const acao = (codigo: string, rotulo: string, tipoAcao: string, parametros: any = {}, aliases: string[] = []) =>
  ({ id: 1, codigo, rotulo, tipoAcao, parametros, aliases, ordem: 1, ativo: true, escopo: "global", escopoRef: "" });
vi.mock("../lib/atendimento-acoes", async () => {
  const real = await vi.importActual<typeof import("../lib/atendimento-acoes")>("../lib/atendimento-acoes");
  return { ...real, menuDaClinica: async (empresaId: number) => ({ segmento: "x", segmentos: ["x"], acoes: empresaId === 1 ? [
    acao("segunda_via_formula", "Segunda via da última fórmula", "documento", { tipo: "prescricao", posicao: "ultimo" }, ["segunda via receita"]),
    acao("horario", "Horário", "texto", { texto: "Atendemos de segunda a sexta." }),
    acao("nutri", "Meu plano alimentar", "modulo", { modulo: "paxcare_nutrition" }),
    acao("equipe", "Falar com a equipe", "humano"),
  ] : [acao("so_b", "Opção só da clínica B", "texto", { texto: "Resposta B" })] }) };
});
vi.mock("../lib/atendimento-catalogo-documental", async () => {
  const real = await vi.importActual<typeof import("../lib/atendimento-catalogo-documental")>("../lib/atendimento-catalogo-documental");
  return { ...real, listarCatalogo: async () => h.catalogo };
});
vi.mock("../lib/mensageria-credito", () => ({
  registrarEvento: async (p: any) => { h.eventos.push(p); return { ok: true }; },
  podeAtenderAutomatico: async () => ({ pode: h.credito }),
}));
import { avisarPorEmail, chaveAvisoEmail, abrirConversa, enviarDoCliente, pendentesDaEquipe, responderPelaEquipe, conversaParaEquipe, ChatInvalido } from "../lib/paxcare-chat";

let b: Awaited<ReturnType<typeof bancoAtendimentoIsolado>>;
beforeAll(async () => {
  b = await bancoAtendimentoIsolado(); h.pg = b.pool;
  await b.pool.query(`CREATE TABLE clients (id SERIAL PRIMARY KEY, empresa_id INT, location_id INT, name TEXT, email TEXT, status TEXT DEFAULT 'active', deleted_at TIMESTAMPTZ)`);
  await b.pool.query(`INSERT INTO clients (empresa_id,location_id,name,email) VALUES (1,10,'Cliente A','a@exemplo.test'),(2,20,'Cliente B',NULL)`);
  await b.pool.query(`CREATE TABLE orientacoes_aprovadas (id SERIAL PRIMARY KEY, empresa_id INT, tema TEXT, perguntas_exemplo TEXT, resposta TEXT, status TEXT)`);
  await b.pool.query(`CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT)`);
  await b.pool.query(`CREATE TABLE empresas (id INT, nome TEXT, endereco TEXT, bairro TEXT, cidade TEXT, estado TEXT, cep TEXT)`);
  await b.pool.query(`INSERT INTO empresas (id,nome) VALUES (1,'Clinica A'),(2,'Clinica B')`);
  await b.pool.query(`CREATE TABLE sessions (empresa_id INT, client_id INT, status TEXT, agenda_archived BOOL DEFAULT false, scheduled_date TEXT, scheduled_time TEXT)`);
  await b.pool.query(`CREATE TABLE paxcare_vinculos(client_id INT,empresa_id INT,status TEXT);
    INSERT INTO paxcare_vinculos VALUES(1,1,'ativo'),(2,2,'ativo')`);
}, 120_000);
afterAll(async () => { await b.fechar(); });

describe("conversa interna PaxCare", () => {
  it("o menu e da clinica do cliente e nao vaza para outra clinica", async () => {
    expect((await abrirConversa(1)).menu.map((o) => o.codigo)).toContain("horario");
    expect((await abrirConversa(2)).menu.map((o) => o.codigo)).toEqual(["so_b"]);
  });
  it("numero do menu resolve a mesma acao; texto aprovado responde sem IA e mede o uso", async () => {
    h.eventos.length = 0;
    const r = await enviarDoCliente(1, { texto: "2" });
    expect(r.mensagens[1].texto).toBe("Atendemos de segunda a sexta.");
    expect(r.mensagens[1].encaminhada).toBe(false);
    expect(h.eventos.map((e) => e.tipo)).toEqual(["recebida", "enviada", "solucionada"]);
    expect(h.eventos.every((e) => e.empresaId === 1)).toBe(true);
  });
  it("documento: localiza o original do proprio catalogo, nunca gera nova via", async () => {
    h.catalogo = [{ documentType: "prescricao", documentId: 7, label: "Receita 7", issuedAt: "2026-11-20" }, { documentType: "prescricao", documentId: 5, label: "Receita 5", issuedAt: "2026-10-01" }];
    const r = await enviarDoCliente(1, { acaoCodigo: "segunda_via_formula" });
    expect(r.mensagens[1].documentos[0]).toMatchObject({ documentId: 7 });
    expect(r.mensagens[1].texto).toContain("20/11/2026");
    h.catalogo = [];
    const vazio = await enviarDoCliente(1, { acaoCodigo: "segunda_via_formula" });
    expect(vazio.mensagens[1].documentos).toEqual([]);
    expect(vazio.mensagens[1].encaminhada).toBe(true);
  });
  it("cadastro implícito permite conversa, mas não consulta documental sem vínculo ativo",async()=>{
    await b.pool.query("DELETE FROM paxcare_vinculos WHERE client_id=1 AND empresa_id=1");
    h.catalogo=[{documentType:"prescricao",documentId:7,label:"Receita sintética",issuedAt:"2026-11-20"}];
    try{
      const r=await enviarDoCliente(1,{acaoCodigo:"segunda_via_formula"});
      expect(r.mensagens[1].documentos).toEqual([]);
      expect(r.mensagens[1].encaminhada).toBe(true);
    }finally{
      await b.pool.query("INSERT INTO paxcare_vinculos VALUES(1,1,'ativo')");h.catalogo=[];
    }
  });
  it("modulo sem entrega, texto livre sem correspondencia e sem credito vao para a equipe", async () => {
    expect((await enviarDoCliente(1, { acaoCodigo: "nutri" })).mensagens[1].encaminhada).toBe(true);
    expect((await enviarDoCliente(1, { texto: "preciso conversar sobre outra coisa" })).mensagens[1].encaminhada).toBe(true);
    h.credito = false;
    const s = await enviarDoCliente(1, { texto: "2" });
    h.credito = true;
    expect(s.mensagens[1].encaminhada).toBe(true);
  });
  it("historico persiste e a equipe so ve e responde a propria clinica", async () => {
    const pend = await pendentesDaEquipe(1);
    expect(pend.map((p) => p.clienteId)).toEqual([1]);
    expect(await pendentesDaEquipe(2)).toEqual([]);
    await expect(responderPelaEquipe(1, 2, "ola", 9)).rejects.toBeInstanceOf(ChatInvalido);
    await responderPelaEquipe(1, 1, "Já conferimos.", 9);
    expect(await pendentesDaEquipe(1)).toEqual([]);
    const conv = await conversaParaEquipe(1, 1);
    expect(conv[conv.length - 1]).toMatchObject({ autor: "equipe", texto: "Já conferimos." });
    expect((await abrirConversa(1)).mensagens.length).toBe(conv.length);
    expect((await conversaParaEquipe(2, 1)).length).toBe(0);
  });
  it("aviso por e-mail: ligado por padrao, so false desliga, sem conteudo clinico, falha nao derruba, sem e-mail registrado", async () => {
    const enviados: any[] = [];
    const ok = async (p: any) => { enviados.push(p); return { success: true }; };
    const m = await responderPelaEquipe(1, 1, "Segredo clinico X", 9);
    await b.pool.query(`INSERT INTO app_settings VALUES ($1,'false')`, [chaveAvisoEmail(1)]);
    expect(await avisarPorEmail(1, 1, m.id, ok)).toBe("desligado");
    expect(enviados.length).toBe(0);
    await b.pool.query(`UPDATE app_settings SET value='true' WHERE key=$1`, [chaveAvisoEmail(1)]);
    expect(await avisarPorEmail(1, 1, m.id, ok)).toBe("enviado");
    expect(enviados[0].to).toBe("a@exemplo.test");
    expect(enviados[0].html).not.toContain("Segredo clinico X");
    expect(await avisarPorEmail(1, 1, m.id, async () => ({ success: false }))).toBe("falhou");
    expect(await avisarPorEmail(1, 1, m.id, async () => { throw new Error("x"); })).toBe("falhou");
    expect(await avisarPorEmail(2, 2, m.id, ok)).toBe("sem_email");
    const r = await b.pool.query(`SELECT aviso_email FROM paxcare_chat_mensagens WHERE id=$1`, [m.id]);
    expect(r.rows[0].aviso_email).toBe("sem_email");
  });
  it("entradas invalidas sao recusadas", async () => {
    await expect(enviarDoCliente(1, { texto: "  " })).rejects.toThrow("mensagem_vazia");
    await expect(enviarDoCliente(1, { acaoCodigo: "de_outra_clinica" })).rejects.toThrow("acao_invalida");
    await expect(enviarDoCliente(2, { acaoCodigo: "horario" })).rejects.toThrow("acao_invalida");
    await expect(enviarDoCliente(999, { texto: "oi" })).rejects.toThrow("cliente_nao_encontrado");
  });
});
