/** Aprovação do supervisor na homologação real: PostgreSQL descartável, dados sintéticos, nenhum provedor chamado. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { iniciarPgDescartavel } from "./helpers/pg-descartavel";

vi.mock("../lib/logger", () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
const pg = iniciarPgDescartavel();
process.env.DATABASE_URL = pg.url;
let pool: any; let s: typeof import("../lib/homologacao-supervisor");
const EMP = 5, WA = 12, TG = 11;
let n = 0;
async function execucao(canal: "whatsapp" | "telegram", cliente: number, o: { final?: string; despachada?: boolean; resposta?: string } = {}): Promise<number> {
  const caso = (await pool.query(`SELECT id FROM homologacao_casos ORDER BY ordem OFFSET $1 LIMIT 1`, [n % 7])).rows[0].id;
  const rodada = ++n;
  let ref: string | null = null;
  if (o.resposta !== undefined) {
    if (canal === "telegram") ref = `tg:${(await pool.query(`INSERT INTO telegram_inbox_messages (empresa_id,cliente_id,direcao,texto) VALUES ($1,$2,'saida',$3) RETURNING id`, [EMP, cliente, o.resposta])).rows[0].id}`;
    else ref = `ev:${(await pool.query(`INSERT INTO evolution_mensagens (empresa_id,contato,direcao,corpo) VALUES ($1,'5511',$2,$3) RETURNING id`, [EMP, 'saida', o.resposta])).rows[0].id}`;
  }
  return (await pool.query(`INSERT INTO homologacao_execucoes (empresa_id,rodada,caso_id,canal,cliente_id,texto_caso,despachado_em,status_final,saida_ref)
    VALUES ($1,$2,$3,$4,$5,'texto',${o.despachada === false ? "NULL" : "NOW()"},$6,$7) RETURNING id`, [EMP, rodada, caso, canal, cliente, o.final ?? "respondido", ref])).rows[0].id;
}
const estado = async (id: number) => (await pool.query(`SELECT avaliacao_status,avaliador,avaliado_via,avaliacao_msg_ref,resposta_hash FROM homologacao_execucoes WHERE id=$1`, [id])).rows[0];
const limpar = async () => { await pool.query(`DELETE FROM homologacao_kaizen`); await pool.query(`DELETE FROM homologacao_execucoes`); };

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE app_settings (key text primary key, value text)`);
  await pool.query(`CREATE TABLE evolution_mensagens (id serial primary key, empresa_id int, contato text, direcao text, corpo text)`);
  await pool.query(`CREATE TABLE telegram_inbox_messages (id serial primary key, empresa_id int, cliente_id int, direcao text, texto text)`);
  s = await import("../lib/homologacao-supervisor"); await s.garantirSupervisor();
  await pool.query(`INSERT INTO homologacao_participantes (empresa_id,canal,cliente_id) VALUES (${EMP},'whatsapp',${WA}),(${EMP},'telegram',${TG})`);
}, 120_000);
afterAll(async () => { await pool.end().catch(() => undefined); pg.parar(); });

describe("OK só vale no contexto exclusivo de homologação", () => {
  it("sem presença declarada, OK nunca aprova (segue como mensagem comum)", async () => {
    await limpar(); await s.encerrarPresenca(EMP);
    const id = await execucao("whatsapp", WA, { resposta: "resp" });
    expect(await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: WA, texto: "OK", msgRef: "ev:1" })).toEqual({ tratada: false, motivo: "supervisor_nao_declarado_presente" });
    expect((await estado(id)).avaliacao_status).toBe("nao_avaliada");
  });
  it("presença vencida não vale", async () => {
    await pool.query(`INSERT INTO app_settings VALUES ('homologacao.supervisor.presente.${EMP}', '{"ate":"2020-01-01T00:00:00Z","por":1}') ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`);
    expect(await s.presencaAtiva(EMP)).toBeNull();
  });
  it("com presença: aprova a única pendência, grava avaliador, canal, mensagem e hash; repetir OK não decide de novo", async () => {
    await limpar(); await s.declararPresenca(EMP, 30, 7);
    const id = await execucao("whatsapp", WA, { resposta: "Segue o endereço da clínica." });
    const r: any = await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: WA, texto: " ok ", msgRef: "ev:900" });
    expect(r.tratada).toBe(true); expect(r.resultado.estado).toBe("aprovada");
    const e = await estado(id);
    expect(e).toMatchObject({ avaliacao_status: "aprovada", avaliado_via: "mensagem", avaliacao_msg_ref: "ev:900", avaliador: "supervisor:7 via whatsapp" });
    expect(e.resposta_hash).toBe(s.hashResposta("Segue o endereço da clínica."));
    expect((await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: WA, texto: "OK", msgRef: "ev:901" })).tratada).toBe(false);
  });
  it("OK de quem não é o participante do canal, ou de outro canal, nunca aprova", async () => {
    await limpar(); await s.declararPresenca(EMP, 30, 7);
    const id = await execucao("whatsapp", WA, { resposta: "r" });
    expect((await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: 999, texto: "OK", msgRef: "x" })).tratada).toBe(false);
    expect((await s.tratarOkSupervisor({ empresaId: EMP, canal: "telegram", clienteId: WA, texto: "OK", msgRef: "x" })).tratada).toBe(false);
    expect((await s.tratarOkSupervisor({ empresaId: 6, canal: "whatsapp", clienteId: WA, texto: "OK", msgRef: "x" })).tratada).toBe(false);
    expect((await estado(id)).avaliacao_status).toBe("nao_avaliada");
  });
  it("frase comum que contém 'ok' não é aprovação", async () => {
    await limpar(); await s.declararPresenca(EMP, 30, 7);
    const id = await execucao("whatsapp", WA, { resposta: "r" });
    for (const t of ["ok, mas qual o endereço?", "tudo ok com a fórmula?", "okay", "OK obrigada pela atenção toda"]) {
      const r = await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: WA, texto: t, msgRef: "x" });
      expect(r.tratada, t).toBe(false);
    }
    expect((await estado(id)).avaliacao_status).toBe("nao_avaliada");
  });
  it("resposta ainda não entregue não pode ser aprovada (aceite do provedor não é entrega)", async () => {
    await limpar(); await s.declararPresenca(EMP, 30, 7);
    const id = await execucao("whatsapp", WA, { final: "aguardando_cliente" });
    expect((await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: WA, texto: "OK", msgRef: "x" })).tratada).toBe(false);
    expect(await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "aprovar", avaliador: "painel", via: "painel" })).toEqual({ ok: false, motivo: "resposta_nao_entregue" });
  });
  it("duas pendências: OK sozinho é ambíguo (vai ao painel); OK com identificador decide a certa", async () => {
    await limpar(); await s.declararPresenca(EMP, 30, 7);
    const a = await execucao("telegram", TG, { resposta: "a" }); const b = await execucao("telegram", TG, { resposta: "b" });
    expect(await s.tratarOkSupervisor({ empresaId: EMP, canal: "telegram", clienteId: TG, texto: "OK", msgRef: "x" })).toEqual({ tratada: false, motivo: "ambigua" });
    const r: any = await s.tratarOkSupervisor({ empresaId: EMP, canal: "telegram", clienteId: TG, texto: `OK R${b}`, msgRef: "tg:5" });
    expect(r.tratada).toBe(true); expect((await estado(b)).avaliacao_status).toBe("aprovada"); expect((await estado(a)).avaliacao_status).toBe("nao_avaliada");
  });
});

describe("reprovação, Kaizen e liberação do próximo caso", () => {
  it("reprovar exige observação; abre um card Kaizen e não altera nada clínico", async () => {
    await limpar();
    const id = await execucao("telegram", TG, { resposta: "resposta ruim" });
    expect(await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "reprovar", avaliador: "p", via: "painel" })).toEqual({ ok: false, motivo: "observacao_obrigatoria" });
    const r: any = await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "reprovar", observacao: "Faltou citar o endereço", avaliador: "p", via: "painel" });
    expect(r.ok && r.estado).toBe("reprovada"); expect(r.kaizenId).toBeGreaterThan(0);
    expect((await s.listarKaizen(EMP)).length).toBe(1);
    expect(await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "aprovar", avaliador: "p", via: "painel" })).toEqual({ ok: false, motivo: "ja_avaliada" });
  });
  it("reprovação por mensagem exige observação na própria mensagem", async () => {
    await limpar(); await s.declararPresenca(EMP, 30, 7);
    const id = await execucao("whatsapp", WA, { resposta: "r" });
    expect((await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: WA, texto: "reprovado", msgRef: "x" })).tratada).toBe(false);
    const r: any = await s.tratarOkSupervisor({ empresaId: EMP, canal: "whatsapp", clienteId: WA, texto: "reprovado faltou o horário", msgRef: "ev:3" });
    expect(r.tratada && r.resultado.estado).toBe("reprovada"); expect((await estado(id)).avaliacao_status).toBe("reprovada");
  });
  it("canal só fica livre após aprovação ou liberação explícita; nunca por tempo; canais são independentes", async () => {
    await limpar();
    expect(await s.canaisLivres(EMP)).toEqual(["whatsapp", "telegram"]);
    const w = await execucao("whatsapp", WA, { resposta: "r" }); const t = await execucao("telegram", TG, { resposta: "r" });
    await pool.query(`UPDATE homologacao_execucoes SET despachado_em=NOW()-interval '30 days'`);
    expect(await s.canaisLivres(EMP)).toEqual([]);
    await s.avaliarExecucao({ empresaId: EMP, execucaoId: w, decisao: "aprovar", avaliador: "p", via: "painel" });
    expect(await s.canaisLivres(EMP)).toEqual(["whatsapp"]);
    await s.avaliarExecucao({ empresaId: EMP, execucaoId: t, decisao: "reprovar", observacao: "ruim demais", avaliador: "p", via: "painel" });
    expect(await s.canaisLivres(EMP)).toEqual(["whatsapp"]);
    expect((await s.avaliarExecucao({ empresaId: EMP, execucaoId: t, decisao: "liberar", avaliador: "p", via: "painel" })).ok).toBe(true);
    expect(await s.canaisLivres(EMP)).toEqual(["whatsapp", "telegram"]);
  });
  it("envio que falhou (não despachado) não bloqueia o canal e é repetido", async () => {
    await limpar(); await execucao("whatsapp", WA, { despachada: false, final: "nao_enviado" });
    expect(await s.canaisLivres(EMP)).toEqual(["whatsapp", "telegram"]);
  });
  it("execução de outra clínica não é avaliável por esta", async () => {
    await limpar(); const id = await execucao("whatsapp", WA, { resposta: "r" });
    expect(await s.avaliarExecucao({ empresaId: 6, execucaoId: id, decisao: "aprovar", avaliador: "p", via: "painel" })).toEqual({ ok: false, motivo: "execucao_inexistente" });
  });
});
