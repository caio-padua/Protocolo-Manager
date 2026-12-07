import { afterAll, beforeAll, expect, it } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { startIsolatedPostgres } from "./helpers/postgres-isolado";
import { consultarCandidatosDocumentais } from "../lib/clinical-document-candidates";
import { decidirPreflight, type VerificacaoPreflight } from "../lib/homologacao-preflight-decisao";
import { buscarSaidaTelegramCorrelacionada } from "../lib/homologacao-evidencia-telegram";

let banco: Awaited<ReturnType<typeof startIsolatedPostgres>>;
beforeAll(async () => {
  banco = await startIsolatedPostgres();
  await banco.pool.query(`
    CREATE TABLE prescriptions(id int PRIMARY KEY,client_id int,empresa_id int,issued_empresa_id int,issued_location_id int,
      status text,signature_status text,emitted_at timestamptz);
    CREATE TABLE recipes(id int PRIMARY KEY,prescription_id int,pdf_data text);
    CREATE TABLE exam_request_pdfs(id int PRIMARY KEY,client_id int,issued_empresa_id int,issued_location_id int,pdf_data text,created_at timestamptz);
    CREATE TABLE medical_certificates(id int PRIMARY KEY,client_id int,issued_empresa_id int,issued_location_id int,status text,emitted_at timestamptz,pdf_data text);
    CREATE TABLE referrals(LIKE medical_certificates INCLUDING ALL);
    CREATE TABLE clinical_document_archives(id int PRIMARY KEY,document_type text,client_id int,empresa_id int,location_id int,archive_status text,issued_at timestamptz);
    CREATE TABLE assinatura_solicitacoes(id int PRIMARY KEY,paciente_id int,status text,pdf_storage_key text,hash_assinado text,metadata jsonb,concluido_em timestamptz);
    CREATE TABLE telegram_inbox_messages(id bigint PRIMARY KEY,empresa_id int,cliente_id int,chat_id text,texto text,direcao text,recebida_em timestamptz DEFAULT NOW());
    CREATE TABLE telegram_atendimento_respostas(inbox_message_id bigint PRIMARY KEY,etapas jsonb);
    INSERT INTO telegram_inbox_messages(id,empresa_id,cliente_id,chat_id,texto,direcao) VALUES
      (100,5,100,'chat-sintetico','entrada sintética','entrada'),
      (101,5,100,'chat-sintetico','saída correlacionada','saida'),
      (102,5,100,'chat-sintetico','saída sem relação, no mesmo horário','saida'),
      (103,14,100,'chat-sintetico','outra clínica','saida'),
      (104,5,200,'chat-sintetico','outro cliente','saida'),
      (105,5,100,'outro-chat','outro chat','saida');
    INSERT INTO telegram_atendimento_respostas VALUES(100,'{}');
  `);
  // O mesmo cliente aparece em duas clínicas; há também outro cliente e outra unidade.
  for (const [id, cliente, empresa, unidade] of [[1,100,5,8],[2,100,14,18],[3,200,5,8],[4,100,5,9]]) {
    await banco.pool.query(`INSERT INTO prescriptions VALUES($1,$2,$3,$3,$4,'emitted','signed',NOW());
    `,[id,cliente,empresa,unidade]);
    await banco.pool.query("INSERT INTO recipes VALUES($1,$1,'PDF SINTÉTICO NÃO CARREGÁVEL')",[id]);
    await banco.pool.query("INSERT INTO exam_request_pdfs VALUES($1,$2,$3,$4,'PDF SINTÉTICO NÃO CARREGÁVEL',NOW())",[id,cliente,empresa,unidade]);
    for (const tabela of ["medical_certificates","referrals"]) {
      await banco.pool.query(`INSERT INTO ${tabela} VALUES($1,$2,$3,$4,'emitted',NOW(),'PDF SINTÉTICO NÃO CARREGÁVEL')`,[id,cliente,empresa,unidade]);
    }
    await banco.pool.query("INSERT INTO clinical_document_archives VALUES($1,'protocolo',$2,$3,$4,'emitted',NOW())",[id,cliente,empresa,unidade]);
    await banco.pool.query(`INSERT INTO assinatura_solicitacoes VALUES($1,$2,'CONCLUIDO','origem-sintetica','hash-sintetico',$3::jsonb,NOW())`,
      [id,cliente,JSON.stringify({empresaId:empresa,locationId:unidade})]);
  }
}, 30000);
afterAll(async () => { await banco?.stop(); });

it.each([[5,8,1],[14,18,2],[5,9,4]])("consulta todas as fontes originais apenas na clínica %i e unidade %i",async (empresaId,locationId,id) => {
  const resultados=await consultarCandidatosDocumentais(drizzle(banco.pool),{clientId:100,empresaId,locationId});
  expect(resultados).toHaveLength(6);
  for(const r of resultados) expect(r.rows.map(v=>(v as {id:number}).id)).toEqual([id]);
});

it("não encontra referências de cliente ou clínica inexistente e não modifica as origens",async () => {
  const antes=await banco.pool.query("SELECT jsonb_agg(to_jsonb(t) ORDER BY id) AS dados FROM assinatura_solicitacoes t");
  for(const escopo of [{clientId:300,empresaId:5,locationId:8},{clientId:100,empresaId:14,locationId:8}]) {
    const resultados=await consultarCandidatosDocumentais(drizzle(banco.pool),escopo);
    expect(resultados.every(r=>r.rows.length===0)).toBe(true);
  }
  const depois=await banco.pool.query("SELECT jsonb_agg(to_jsonb(t) ORDER BY id) AS dados FROM assinatura_solicitacoes t");
  expect(depois.rows).toEqual(antes.rows);
});

it("aceita as chaves históricas de escopo da assinatura, mas não assinatura sem clínica",async () => {
  await banco.pool.query(`INSERT INTO assinatura_solicitacoes VALUES
    (5,100,'CONCLUIDO','origem-sintetica','hash-sintetico','{"empresa_id":5,"location_id":8}',NOW()),
    (6,100,'CONCLUIDO','origem-sintetica','hash-sintetico','{}',NOW())`);
  const resultados=await consultarCandidatosDocumentais(drizzle(banco.pool),{clientId:100,empresaId:5,locationId:8});
  expect(resultados[5].rows.map(v=>(v as {id:number}).id).sort()).toEqual([1,5]);
});

it("recusa escopo ausente ou inválido antes de consultar qualquer fonte",async () => {
  let chamadas=0;
  const exec={async execute(){chamadas++;return {rows:[]};}};
  await expect(consultarCandidatosDocumentais(exec,{clientId:100,empresaId:NaN,locationId:8})).rejects.toThrow("escopo_documental_invalido");
  expect(chamadas).toBe(0);
});

it.each(["falha","nao_verificado"] as const)("não libera a homologação com item %s",estado => {
  const item:VerificacaoPreflight={item:"Supervisor",estado,detalhe:"SINTÉTICO",acaoHumana:null};
  expect(decidirPreflight([{...item,estado:"ok"},item])).toBe("NO-GO");
});
it("só libera com todas as verificações positivas e nunca com lista vazia",() => {
  expect(decidirPreflight([])).toBe("NO-GO");
  expect(decidirPreflight([{item:"SINTÉTICO",estado:"ok",detalhe:"SINTÉTICO",acaoHumana:null}])).toBe("GO");
});

const etapa = async (saidaInboxId: number, providerId: string | null = "8001", estado = "aceito_telegram") =>
  banco.pool.query("UPDATE telegram_atendimento_respostas SET etapas=$1::jsonb WHERE inbox_message_id=100",
    [JSON.stringify({resposta:{saidaInboxId,providerId,estado}})]);

it("correlaciona a saída pela reserva original, não pela primeira mensagem no mesmo horário",async () => {
  await etapa(101);
  const r=await buscarSaidaTelegramCorrelacionada(drizzle(banco.pool),{empresaId:5,clienteId:100,entradaId:100});
  expect(Number(r?.id)).toBe(101);
  expect(r?.provider_id).toBe("8001");
});

it.each([103,104,105])("recusa saída %i de outra clínica, cliente ou chat",async saidaId => {
  await etapa(saidaId);
  expect(await buscarSaidaTelegramCorrelacionada(drizzle(banco.pool),{empresaId:5,clienteId:100,entradaId:100})).toBeUndefined();
});

it.each([[null,"aceito_telegram"],["8001","simulado"],["sem-identificador-valido","aceito_telegram"],["0","aceito_telegram"]] as const)("não apresenta %s / %s como resposta real",async (providerId,estado) => {
  await etapa(101,providerId,estado);
  expect(await buscarSaidaTelegramCorrelacionada(drizzle(banco.pool),{empresaId:5,clienteId:100,entradaId:100})).toBeUndefined();
});

it("não deixa outra clínica consultar a prova da resposta",async () => {
  await etapa(101);
  expect(await buscarSaidaTelegramCorrelacionada(drizzle(banco.pool),{empresaId:14,clienteId:100,entradaId:100})).toBeUndefined();
});
