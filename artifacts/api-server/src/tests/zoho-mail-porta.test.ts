import { describe, expect, it, vi } from "vitest";
import { criarPortaTransporteZoho, type RequisicaoZoho } from "../lib/zoho-mail-porta";

// Provedor simulado exclusivamente neste teste: nenhuma mensagem ou credencial real é usada.
const original = Buffer.from("%PDF-1.7\nARQUIVO SINTÉTICO ORIGINAL\n%%EOF");
const meta = (id: string, destino="atendimento@clinica.test", remetente="cliente@exemplo.test") =>
  ({ messageId:id,folderId:"20",fromAddress:remetente,toAddress:destino,subject:"Pedido sintético",receivedTime:String(1000+Number(id)) });
function montar(opcoes: { entradas?: ReturnType<typeof meta>[]; autorizar?: () => Promise<void>; post?: unknown } = {}) {
  const requisitar = vi.fn<RequisicaoZoho>(async (path, init) => {
    if (init?.method === "POST") {
      if (path.includes("/attachments?")) return {storeName:"STORE-SINTÉTICO",attachmentName:"original.pdf",attachmentPath:"/Mail/arquivo-sintetico"};
      return opcoes.post ?? {messageId:"999"};
    }
    if (path.endsWith("/folders")) return [{folderId:"20",folderType:"Inbox"},{folderId:"21",folderType:"Sent"}];
    if (path.includes("folderId=21")) return [{...meta("999","cliente@exemplo.test","atendimento@clinica.test"),folderId:"21"}];
    if (path.includes("/messages/view?")) return opcoes.entradas ?? [meta("10")];
    if (path.endsWith("/content")) return {content:"<p>Conteúdo sintético</p>"};
    if (path.endsWith("/details")) return meta("10","outro@outra-clinica.test");
    throw new Error("Requisição sintética não prevista");
  });
  const autorizarEnvio=vi.fn(opcoes.autorizar ?? (async () => {}));
  const porta=criarPortaTransporteZoho({accountId:"123",enderecoPrincipal:"atendimento@clinica.test",destinatarioInstitucional:"atendimento@clinica.test",
    remetentesPermitidos:["atendimento@clinica.test"],remetentesEntradaPermitidos:["cliente@exemplo.test"],requisitar,autorizarEnvio});
  return {porta,requisitar,autorizarEnvio};
}
describe("adaptador Zoho: contrato de transporte, sem operação real",() => {
  it("declara Zoho e filtra destinatário institucional e participante antes de ler conteúdo",async () => {
    const {porta,requisitar}=montar({entradas:[meta("10"),meta("11","outro@outra-clinica.test"),meta("12","atendimento@clinica.test","terceiro@exemplo.test")]});
    expect(porta.provedor).toBe("zoho");
    const lote=await porta.listarNovas({historyId:null,max:25});
    expect(lote.ids).toEqual(["20:10"]);
    const msg=await porta.obter("20:10");
    expect(msg.labelIds).toEqual(["INBOX"]);
    expect(requisitar.mock.calls.filter(([p])=>p.endsWith("/content"))).toHaveLength(1);
  });
  it("avança o cursor sem perder o restante do lote",async () => {
    const {porta}=montar({entradas:[meta("12"),meta("11"),meta("10")]});
    const primeiro=await porta.listarNovas({historyId:null,max:1});
    const segundo=await porta.listarNovas({historyId:primeiro.historyId,max:1});
    expect(primeiro.ids).toEqual(["20:10"]); expect(segundo.ids).toEqual(["20:11"]);
  });
  it("recusa obtenção direta de mensagem de outro destino antes do conteúdo",async () => {
    const {porta,requisitar}=montar();
    await expect(porta.obter("20:10")).rejects.toThrow("fora_do_escopo");
    expect(requisitar.mock.calls.some(([p])=>p.endsWith("/content"))).toBe(false);
  });
  it("envia os mesmos bytes do original e mantém referência ao anexo do provedor",async () => {
    const {porta,requisitar,autorizarEnvio}=montar();
    const resultado=await porta.enviar({to:"cliente@exemplo.test",subject:"Teste sintético",html:"<p>Original</p>",
      threadId:"20:10",attachments:[{filename:"original.pdf",content:original,contentType:"application/pdf"}]});
    expect(autorizarEnvio).toHaveBeenCalledWith("cliente@exemplo.test");
    const upload=requisitar.mock.calls.find(([p])=>p.includes("/attachments?"))!;
    expect(Buffer.from(upload[1]!.body as Uint8Array)).toEqual(original);
    const enviada=requisitar.mock.calls.find(([p,i])=>p.endsWith("/messages/10") && i?.method==="POST")!;
    const body=JSON.parse(enviada[1]!.body as string);
    expect(body.action).toBe("reply"); expect(body.attachments).toHaveLength(1);
    expect(resultado).toMatchObject({success:true,messageId:"999",threadId:"20:10"});
  });
  it("não sobe anexos quando o supervisor ou destinatário não está autorizado",async () => {
    const {porta,requisitar}=montar({autorizar:async()=>{throw new Error("supervisor_ausente");}});
    await expect(porta.enviar({to:"cliente@exemplo.test",subject:"Teste",html:"",attachments:[{filename:"a.pdf",content:original,contentType:"application/pdf"}]})).rejects.toThrow("supervisor_ausente");
    expect(requisitar).not.toHaveBeenCalled();
  });
  it("recusa remetente não autorizado sem contato com o provedor",async () => {
    const {porta,requisitar}=montar();
    expect(await porta.enviar({from:"financeiro@outra-clinica.test",to:"cliente@exemplo.test",subject:"Teste",html:""})).toMatchObject({success:false});
    expect(requisitar).not.toHaveBeenCalled();
  });
  it("não transforma resposta sem identificador em aceite nem repete o envio",async () => {
    const {porta,requisitar}=montar({post:{}});
    await expect(porta.enviar({to:"cliente@exemplo.test",subject:"Teste",html:""})).rejects.toThrow("sem_identificador");
    expect(requisitar.mock.calls.filter(([,i])=>i?.method==="POST")).toHaveLength(1);
  });
  it("não usa número sem precisão como identificador do provedor",async () => {
    const {porta}=montar({post:{messageId:123456789012345678}});
    await expect(porta.enviar({to:"cliente@exemplo.test",subject:"Teste",html:""})).rejects.toThrow("sem_precisao");
  });
  it("só apresenta a saída como enviada após encontrá-la na pasta oficial",async () => {
    const {porta}=montar();
    expect((await porta.obter("999")).labelIds).toEqual(["SENT"]);
  });
});
