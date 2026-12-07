/** Aprovação do supervisor na homologação real: PostgreSQL descartável, dados sintéticos, nenhum provedor chamado. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
  let ref: string | null = null, entradaRef:string|null=null;
  if (o.resposta !== undefined) {
    if (canal === "telegram") {
      const entrada=(await pool.query(`INSERT INTO telegram_inbox_messages(empresa_id,cliente_id,chat_id,direcao,texto)
        VALUES($1,$2,'chat-sintetico','entrada','texto') RETURNING id`,[EMP,cliente])).rows[0].id;
      const saida=(await pool.query(`INSERT INTO telegram_inbox_messages(empresa_id,cliente_id,chat_id,direcao,texto)
        VALUES($1,$2,'chat-sintetico','saida',$3) RETURNING id`,[EMP,cliente,o.resposta])).rows[0].id;
      await pool.query(`INSERT INTO telegram_atendimento_respostas VALUES($1,$2::jsonb)`,[entrada,JSON.stringify({resposta:{saidaInboxId:saida,providerId:String(10000+saida),estado:"aceito_telegram"}})]);
      entradaRef=`tg:${entrada}`;ref=`tg:${saida}`;
    } else {
      const entrada=(await pool.query(`INSERT INTO evolution_mensagens(empresa_id,cliente_id,contato,direcao,corpo,provider_id)
        VALUES($1,$2,'5511','entrada','texto',$3) RETURNING id`,[EMP,cliente,`ENTRADA-${rodada}`])).rows[0].id;
      const saida=(await pool.query(`INSERT INTO evolution_mensagens(empresa_id,cliente_id,contato,direcao,corpo,provider_id,status,mensagem_origem_id)
        VALUES($1,$2,'5511','saida',$3,$4,'aceito',$5) RETURNING id`,[EMP,cliente,o.resposta,`SAIDA-${rodada}`,entrada])).rows[0].id;
      entradaRef=`ev:${entrada}`;ref=`ev:${saida}`;
    }
  }
  return (await pool.query(`INSERT INTO homologacao_execucoes (empresa_id,rodada,caso_id,canal,cliente_id,texto_caso,despachado_em,status_final,saida_ref,entrada_ref)
    VALUES ($1,$2,$3,$4,$5,'texto',${o.despachada === false ? "NULL" : "NOW()"},$6,$7,$8) RETURNING id`, [EMP, rodada, caso, canal, cliente, o.final ?? "respondido", ref,entradaRef])).rows[0].id;
}
const estado = async (id: number) => (await pool.query(`SELECT avaliacao_status,avaliador,avaliado_via,avaliacao_msg_ref,resposta_hash FROM homologacao_execucoes WHERE id=$1`, [id])).rows[0];
const limpar = async () => {
  await pool.query(`DELETE FROM homologacao_kaizen; DELETE FROM homologacao_execucoes;
    DELETE FROM telegram_atendimento_respostas; DELETE FROM telegram_inbox_messages; DELETE FROM evolution_mensagens`);
};

beforeAll(async () => {
  pool = (await import("@workspace/db")).pool;
  await pool.query(`CREATE TABLE app_settings (key text primary key, value text)`);
  await pool.query(`CREATE TABLE clients(id int primary key,empresa_id int,status text,deleted_at timestamptz)`);
  await pool.query(`INSERT INTO clients VALUES(12,5,'active',null),(11,5,'active',null)`);
  await pool.query(`CREATE TABLE evolution_vinculos_cliente(empresa_id int,cliente_id int,telefone text)`);
  await pool.query(`INSERT INTO evolution_vinculos_cliente VALUES(5,12,'5511')`);
  await pool.query(`CREATE TABLE evolution_mensagens (id serial primary key, empresa_id int,cliente_id int, contato text, direcao text, corpo text,
    provider_id text,status text,criado_em timestamptz DEFAULT NOW(),mensagem_origem_id int,erro text,desfecho_atendimento text,reissue_request_id text)`);
  await pool.query(`CREATE TABLE telegram_inbox_messages (id serial primary key, empresa_id int, cliente_id int,chat_id text, direcao text, texto text,recebida_em timestamptz DEFAULT NOW())`);
  await pool.query(`CREATE TABLE telegram_atendimento_respostas(inbox_message_id int primary key,etapas jsonb)`);
  s = await import("../lib/homologacao-supervisor"); await s.garantirSupervisor();
  await pool.query(`INSERT INTO homologacao_participantes (empresa_id,canal,cliente_id) VALUES (${EMP},'whatsapp',${WA}),(${EMP},'telegram',${TG})`);
}, 120_000);
afterAll(async () => { await pool.end().catch(() => undefined); pg.parar(); });
beforeEach(async()=>{await s.declararPresenca(EMP,30,7);});

describe("OK só vale no contexto exclusivo de homologação", () => {
  it.each(["falha","incerto"] as const)("preserva %s sem identificador e nunca apresenta espera pelo motor",async(status)=>{
    await limpar();const id=await execucao("whatsapp",WA,{resposta:"TENTATIVA SINTÉTICA",final:"aguardando_motor"});
    const registro=async()=>(await pool.query(`SELECT * FROM homologacao_execucoes WHERE id=$1`,[id])).rows[0];
    const e=await registro(),saida=Number(e.saida_ref.split(":")[1]);
    await pool.query(`UPDATE homologacao_execucoes SET despachado_em=
      (SELECT criado_em-interval '1 microsecond' FROM evolution_mensagens WHERE id=$2) WHERE id=$1`,
      [id,Number(e.entrada_ref.split(":")[1])]);
    await pool.query(`UPDATE evolution_mensagens SET status=$2,provider_id=null,erro='HTTP_400' WHERE id=$1`,[saida,status]);
    const {atualizarEvidencias}=await import("../lib/atendimento-homologacao");
    await atualizarEvidencias(EMP);
    let atual=await registro();
    expect(atual.status_final).toBe(status==="falha"?"falha_envio_resposta":"resposta_incerta");
    expect(atual.status_provedor_resposta).toBe(status);
    expect(atual.motivo).toBe("HTTP_400");
    expect(atual.saida_ref).toBe(`ev:${saida}`);
    expect((await s.avaliarExecucao({empresaId:EMP,execucaoId:id,decisao:"aprovar",avaliador:"colaborador:7",via:"painel"})).ok).toBe(false);
    // Atualização posterior do fornecedor é observada; não se cria outro envio.
    await pool.query(`UPDATE evolution_mensagens SET status='entregue',provider_id='RETORNO-SINTETICO',erro=null WHERE id=$1`,[saida]);
    await atualizarEvidencias(EMP);atual=await registro();
    expect(atual.status_final).toBe("respondido");
    expect(atual.status_provedor_resposta).toBe("entregue");
    expect(atual.saida_ref).toBe(`ev:${saida}`);
    expect((await pool.query(`SELECT count(*)::int n FROM evolution_mensagens WHERE mensagem_origem_id=$1`,[Number(e.entrada_ref.split(":")[1])])).rows[0].n).toBe(1);
  });
  it("o painel também recusa aprovação e liberação sem presença real",async()=>{
    await limpar(); const id=await execucao("whatsapp",WA,{resposta:"SINTÉTICA"});
    await s.encerrarPresenca(EMP);
    for(const decisao of ["aprovar","liberar"] as const)
      expect(await s.avaliarExecucao({empresaId:EMP,execucaoId:id,decisao,avaliador:"colaborador:7",via:"painel"}))
        .toEqual({ok:false,motivo:"supervisor_nao_declarado_presente"});
    expect((await estado(id)).avaliacao_status).toBe("nao_avaliada");
  });
  it("recusa outro colaborador e presença sem identidade autenticada",async()=>{
    await limpar(); const id=await execucao("telegram",TG,{resposta:"SINTÉTICA"});
    expect(await s.avaliarExecucao({empresaId:EMP,execucaoId:id,decisao:"aprovar",avaliador:"colaborador:8",via:"painel"}))
      .toEqual({ok:false,motivo:"supervisor_divergente"});
    await expect(s.declararPresenca(EMP,60,null)).rejects.toThrow("supervisor_sem_identidade_autenticada");
  });
  it.each(["whatsapp","telegram"] as const)("recusa %s sem correlação, com outra clínica, falha ou identificador ausente",async(canal)=>{
    for(const defeito of ["origem","clinica","falha","identificador"]){
      await limpar(); const id=await execucao(canal,canal==="whatsapp"?WA:TG,{resposta:"SINTÉTICA"});
      const e=(await pool.query(`SELECT entrada_ref,saida_ref FROM homologacao_execucoes WHERE id=$1`,[id])).rows[0];
      const saida=Number(e.saida_ref.split(":")[1]),entrada=Number(e.entrada_ref.split(":")[1]);
      if(defeito==="origem") await pool.query(`UPDATE homologacao_execucoes SET entrada_ref=null WHERE id=$1`,[id]);
      else if(canal==="telegram"){
        if(defeito==="clinica") await pool.query(`UPDATE telegram_inbox_messages SET empresa_id=14 WHERE id=$1`,[saida]);
        else await pool.query(`UPDATE telegram_atendimento_respostas SET etapas=jsonb_set(etapas,$2::text[],$3::jsonb) WHERE inbox_message_id=$1`,
          [entrada,["resposta",defeito==="falha"?"estado":"providerId"],JSON.stringify(defeito==="falha"?"simulado":"0")]);
      } else if(defeito==="clinica") await pool.query(`UPDATE evolution_mensagens SET empresa_id=14 WHERE id=$1`,[saida]);
      else if(defeito==="falha") await pool.query(`UPDATE evolution_mensagens SET status='falha' WHERE id=$1`,[saida]);
      else await pool.query(`UPDATE evolution_mensagens SET provider_id=null WHERE id=$1`,[saida]);
      expect(await s.avaliarExecucao({empresaId:EMP,execucaoId:id,decisao:"aprovar",avaliador:"colaborador:7",via:"painel"}))
        .toEqual({ok:false,motivo:"evidencia_nao_comprovada"});
      expect((await estado(id)).avaliacao_status).toBe("nao_avaliada");
    }
  });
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
    expect(await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "aprovar", avaliador: "colaborador:7", via: "painel" })).toEqual({ ok: false, motivo: "resposta_nao_entregue" });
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
    expect(await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "reprovar", avaliador: "colaborador:7", via: "painel" })).toEqual({ ok: false, motivo: "observacao_obrigatoria" });
    const r: any = await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "reprovar", observacao: "Faltou citar o endereço", avaliador: "colaborador:7", via: "painel" });
    expect(r.ok && r.estado).toBe("reprovada"); expect(r.kaizenId).toBeGreaterThan(0);
    expect((await s.listarKaizen(EMP)).length).toBe(1);
    expect(await s.avaliarExecucao({ empresaId: EMP, execucaoId: id, decisao: "aprovar", avaliador: "colaborador:7", via: "painel" })).toEqual({ ok: false, motivo: "ja_avaliada" });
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
    await s.avaliarExecucao({ empresaId: EMP, execucaoId: w, decisao: "aprovar", avaliador: "colaborador:7", via: "painel" });
    expect(await s.canaisLivres(EMP)).toEqual(["whatsapp"]);
    await s.avaliarExecucao({ empresaId: EMP, execucaoId: t, decisao: "reprovar", observacao: "ruim demais", avaliador: "colaborador:7", via: "painel" });
    expect(await s.canaisLivres(EMP)).toEqual(["whatsapp"]);
    expect((await s.avaliarExecucao({ empresaId: EMP, execucaoId: t, decisao: "liberar", avaliador: "colaborador:7", via: "painel" })).ok).toBe(true);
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
