import {beforeEach,describe,expect,it,vi} from "vitest";
vi.mock("@workspace/db",()=>({db:{transaction:vi.fn()}}));
import {db} from "@workspace/db";
import {calcularConsumo,registrarConsumo} from "../lib/paxcare-planos";

const plano={franquia_qtd:2,preco_excedente_centavos:1000,desconto_excedente_pct:20};
beforeEach(()=>vi.clearAllMocks());
describe("quatro caminhos legítimos do cálculo",()=>{
  it("preserva ausência de franquia",()=>expect(calcularConsumo({...plano,franquia_qtd:null},0,2))
    .toEqual({ok:true,dentro:2,excedente:0,valorCentavos:null}));
  it("preserva consumo integralmente incluído",()=>expect(calcularConsumo(plano,0,1))
    .toEqual({ok:true,dentro:1,excedente:0,valorCentavos:null}));
  it("separa franquia, excedente e desconto",()=>expect(calcularConsumo(plano,1,3))
    .toEqual({ok:true,dentro:1,excedente:2,valorCentavos:1600}));
  it("arredonda meio centavo para cima sem ponto flutuante",()=>expect(calcularConsumo(
    {franquia_qtd:0,preco_excedente_centavos:1,desconto_excedente_pct:"50.00"},0,1))
    .toEqual({ok:true,dentro:0,excedente:1,valorCentavos:1}));
});
describe("entradas inválidas não viram dinheiro",()=>{
  it.each([-1,0,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,2_147_483_648,"1",null])
    ("recusa quantidade %s",q=>expect(calcularConsumo(plano,0,q as number)).toEqual({ok:false,motivo:"DADOS_INVALIDOS"}));
  it.each([-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER])
    ("recusa acumulado inválido ou soma insegura %s",n=>expect(calcularConsumo(plano,n,1)).toEqual({ok:false,motivo:"DADOS_INVALIDOS"}));
  it.each([-1,200,NaN,Infinity,"", " ","200","1e1","20,5",0.001,false])
    ("recusa desconto %s mesmo sem franquia",v=>expect(calcularConsumo({...plano,franquia_qtd:null,desconto_excedente_pct:v as number},0,1))
      .toEqual({ok:false,motivo:"DADOS_INVALIDOS"}));
  it.each([-5,0.5,NaN,Infinity,2_147_483_648,undefined])
    ("recusa franquia %s",v=>expect(calcularConsumo({...plano,franquia_qtd:v as number},0,1)).toEqual({ok:false,motivo:"DADOS_INVALIDOS"}));
  it.each([-1,0.5,NaN,Infinity,2_147_483_648,Number.MAX_SAFE_INTEGER+1,"100",undefined])
    ("recusa preço %s no excedente e no preço base",v=>{
      expect(calcularConsumo({...plano,preco_excedente_centavos:v as number},0,1)).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
      expect(calcularConsumo({...plano,preco_centavos:v as number},0,1)).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
    });
  it("recusa produto que ultrapassa o inteiro do banco",()=>expect(calcularConsumo(
    {franquia_qtd:0,preco_excedente_centavos:2_147_483_647,desconto_excedente_pct:null},0,2))
      .toEqual({ok:false,motivo:"VALOR_FORA_LIMITE"}));
  it.each([null,{},[]])("recusa estrutura incompleta sem lançar exceção",p=>
    expect(calcularConsumo(p as never,0,1)).toEqual({ok:false,motivo:"DADOS_INVALIDOS"}));
});
describe("precisão e estados preservados",()=>{
  it("aceita desconto decimal do PostgreSQL sem alterar snapshot",()=>{
    const p=Object.freeze({franquia_qtd:0,preco_excedente_centavos:10001,desconto_excedente_pct:"29.99"});
    expect(calcularConsumo(p,0,1)).toMatchObject({ok:true,valorCentavos:7002});
    expect(p.desconto_excedente_pct).toBe("29.99");
  });
  it("desconto integral e preço zero são válidos, sem comprovar pagamento",()=>{
    expect(calcularConsumo({...plano,franquia_qtd:0,desconto_excedente_pct:100},0,1)).toMatchObject({ok:true,valorCentavos:0});
    expect(calcularConsumo({...plano,franquia_qtd:0,preco_excedente_centavos:0},0,1)).toMatchObject({ok:true,valorCentavos:0});
  });
  it("continua bloqueando excedente sem preço",()=>expect(calcularConsumo({...plano,preco_excedente_centavos:null},2,1))
    .toEqual({ok:false,motivo:"SEM_EXCEDENTE_PRECIFICADO"}));
});
describe("registro valida antes de acessar persistência",()=>{
  it.each([-1,0,1.2,NaN,Infinity,2_147_483_648])("não inicia transação para quantidade %s",async q=>{
    expect(await registrarConsumo(1001,q,"SINTETICO")).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it("recusa identidade e chave inválidas sem consultar o banco",async()=>{
    expect(await registrarConsumo(0,1,"SINTETICO")).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
    expect(await registrarConsumo(1001,1," ")).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
    expect(db.transaction).not.toHaveBeenCalled();
  });
});
