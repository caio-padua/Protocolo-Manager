/** PostgreSQL descartável; identidades exclusivamente sintéticas, sem qualquer transporte real. */
import {beforeAll,beforeEach,afterAll,it,expect} from "vitest";
import {bancoAtendimentoIsolado} from "./helpers/pg-atendimento-isolado";
import {validarVinculoDocumental} from "../lib/paxcare-chat";
let b:Awaited<ReturnType<typeof bancoAtendimentoIsolado>>;
const contexto={contaId:1,origemClienteId:501,empresaId:5,clinicaNome:"Clínica sintética cinco",
  clienteLocalId:501,locationId:8,nome:"Cliente sintético"};
beforeAll(async()=>{
  b=await bancoAtendimentoIsolado();
  await b.pool.query(`CREATE TABLE paxcare_contas(id int PRIMARY KEY,client_origem_id int);
    CREATE TABLE paxcare_conta_clientes(conta_id int,empresa_id int,client_id int);
    CREATE TABLE paxcare_vinculos(client_id int,empresa_id int,status text,PRIMARY KEY(client_id,empresa_id));`);
},30000);
beforeEach(async()=>{await b.pool.query(`TRUNCATE paxcare_contas,paxcare_conta_clientes,paxcare_vinculos;
  INSERT INTO paxcare_contas VALUES(1,501),(2,999);
  INSERT INTO paxcare_conta_clientes VALUES(1,5,501),(1,14,1401),(2,5,999);
  INSERT INTO paxcare_vinculos VALUES(501,5,'ativo'),(501,14,'ativo'),(999,5,'ativo');`);});
afterAll(async()=>b?.fechar());
it("autoriza vínculo documental explícito da empresa cinco",async()=>{
  await expect(validarVinculoDocumental(contexto,b.pool)).resolves.toBeUndefined();
});
it("autoriza a empresa quatorze somente com seu cliente local confirmado",async()=>{
  await expect(validarVinculoDocumental({...contexto,empresaId:14,clienteLocalId:1401,locationId:18},b.pool)).resolves.toBeUndefined();
});
it("recusa associação implícita sem vínculo, mesmo com cliente local conhecido",async()=>{
  await b.pool.query("DELETE FROM paxcare_vinculos WHERE client_id=501 AND empresa_id=5");
  await expect(validarVinculoDocumental(contexto,b.pool)).rejects.toThrow("vinculo_documental");
});
it("recusa ativo e revogado coexistentes na mesma identidade e clínica",async()=>{
  await b.pool.query("INSERT INTO paxcare_vinculos VALUES(1401,5,'revogado')");
  await expect(validarVinculoDocumental(contexto,b.pool)).rejects.toThrow("vinculo_documental");
});
it("recusa o cliente de outra conta e a associação local ambígua",async()=>{
  await expect(validarVinculoDocumental({...contexto,clienteLocalId:999},b.pool)).rejects.toThrow("vinculo_documental");
  await b.pool.query("INSERT INTO paxcare_conta_clientes VALUES(1,5,1401)");
  await expect(validarVinculoDocumental(contexto,b.pool)).rejects.toThrow("vinculo_documental");
});
it("revogação bloqueia o acesso documental anteriormente autorizado",async()=>{
  await validarVinculoDocumental(contexto,b.pool);
  await b.pool.query("UPDATE paxcare_vinculos SET status='revogado' WHERE client_id=501 AND empresa_id=5");
  await expect(validarVinculoDocumental(contexto,b.pool)).rejects.toThrow("vinculo_documental");
});
