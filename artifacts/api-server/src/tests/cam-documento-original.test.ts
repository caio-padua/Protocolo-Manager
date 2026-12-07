import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
const portas=vi.hoisted(()=>({listar:vi.fn(),clinico:vi.fn(),plano:vi.fn()}));
vi.mock("../lib/atendimento-catalogo-documental",()=>({listarCatalogo:portas.listar}));
vi.mock("../lib/clinical-document-share",()=>({getIssuedDocument:portas.clinico}));
vi.mock("../lib/plano-prescricao-pdf",()=>({lerPdfPlano:portas.plano}));
import { lerOriginalCatalogado } from "../lib/cam-documento-original";

const escopo={clienteId:501,empresaId:5,locationId:8};
const pdf=Buffer.from("%PDF-1.7\nORIGINAL SINTÉTICO\n%%EOF");
const hash=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
beforeEach(()=>{vi.clearAllMocks();portas.listar.mockResolvedValue([]);});
describe("originais do catálogo — unidade sintética, não operação real",()=>{
  it("nunca busca globalmente um arquivo ausente no catálogo do cliente e clínica",async()=>{
    expect(await lerOriginalCatalogado(escopo,{tipo:"prescricao",id:10})).toBeNull();
    expect(portas.listar).toHaveBeenCalledWith(escopo);
    expect(portas.clinico).not.toHaveBeenCalled();expect(portas.plano).not.toHaveBeenCalled();
  });
  it.each(["prescricao","pedido_exames","atestado","encaminhamento","documento_assinado"])("preserva os bytes originais de %s",async tipo=>{
    portas.listar.mockResolvedValue([{documentType:tipo,documentId:10}]);
    portas.clinico.mockResolvedValue({clientId:501,empresaId:5,locationId:8,status:"emitted",pdfData:pdf.toString("base64"),fileName:"original.pdf"});
    const r=await lerOriginalCatalogado(escopo,{tipo,id:10});
    expect(r?.tipo).toBe("arquivo");
    if(r?.tipo==="arquivo")expect(hash(r.bytes)).toBe(hash(pdf));
  });
  it.each(["plano_alimentar","treino"])("liga %s à fonte arquivada sem converter ou reemitir",async tipo=>{
    const fonte={documentType:tipo,documentId:10,pdfStorageKey:"chave-sintetica"};
    portas.listar.mockResolvedValue([fonte]);portas.plano.mockResolvedValue(pdf);
    const r=await lerOriginalCatalogado(escopo,{tipo,id:10});
    expect(portas.plano).toHaveBeenCalledWith(fonte);expect(portas.clinico).not.toHaveBeenCalled();
    if(r?.tipo!=="arquivo")throw new Error("Original sintético não localizado");
    expect(hash(r.bytes)).toBe(hash(pdf));
  });
  it("preserva a URL oficial da nota autorizada sem baixar e converter a nota",async()=>{
    const url="https://fiscal.exemplo.test/documento-original";
    portas.listar.mockResolvedValue([{documentType:"nota_fiscal",documentId:10,url}]);
    expect(await lerOriginalCatalogado(escopo,{tipo:"nota_fiscal",id:10})).toEqual({tipo:"link_oficial",url});
    expect(portas.clinico).not.toHaveBeenCalled();expect(portas.plano).not.toHaveBeenCalled();
  });
  it("recusa um original que mudou para a empresa quatorze antes da leitura",async()=>{
    portas.listar.mockResolvedValue([{documentType:"prescricao",documentId:10}]);
    portas.clinico.mockResolvedValue({clientId:501,empresaId:14,locationId:18,status:"emitted",pdfData:pdf.toString("base64")});
    expect(await lerOriginalCatalogado(escopo,{tipo:"prescricao",id:10})).toBeNull();
  });
  it("recusa referências ambíguas sem acessar arquivos",async()=>{
    portas.listar.mockResolvedValue([{documentType:"prescricao",documentId:10},{documentType:"prescricao",documentId:10}]);
    expect(await lerOriginalCatalogado(escopo,{tipo:"prescricao",id:10})).toBeNull();
    expect(portas.clinico).not.toHaveBeenCalled();
  });
});
