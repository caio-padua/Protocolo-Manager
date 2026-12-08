/** Somente PostgreSQL descartável, contratos/clientes sintéticos e nenhum provedor financeiro. */
import {afterAll,beforeAll,describe,expect,it} from "vitest";
import {iniciarPgDescartavel} from "./helpers/pg-descartavel";
let pg:ReturnType<typeof iniciarPgDescartavel>|undefined;
let pool:any;
let servico:typeof import("../lib/paxcare-planos");
let id=2000;
const base={id:1,nome:"PLANO SINTÉTICO",descricao:null,status:"ativo",gratuito:false,preco_centavos:1000,periodicidade:"mensal",
  franquia_qtd:3,franquia_unidade:"evento",franquia_periodo:"mensal",preco_excedente_centavos:100,
  desconto_excedente_pct:"20.00",beneficios:[],termo_aceite:"TERMO SINTÉTICO"};
beforeAll(async()=>{
  pg=iniciarPgDescartavel();
  process.env.DATABASE_URL=pg.url;
  pool=(await import("@workspace/db")).pool;
  servico=await import("../lib/paxcare-planos");
  await pool.query(`CREATE TABLE clients(id integer primary key,name text,empresa_id integer)`);
  await servico.ensurePaxcarePlanosTables();
  await pool.query(`INSERT INTO paxcare_planos(id,nome) VALUES(1,'SINTÉTICO')`);
},60_000);
afterAll(async()=>{await pool?.end();pg?.parar();});
async function assinatura(p:unknown=base,empresa=5){
  const cliente=++id;
  await pool.query(`INSERT INTO clients VALUES($1,'CLIENTE SINTÉTICO',$2)`,[cliente,empresa]);
  const a=await pool.query(`INSERT INTO paxcare_assinaturas(client_id,plano_id,aceite_termo,aceite_hash,plano_snapshot,cobranca_status)
    VALUES($1,1,'SINTÉTICO','HASH-SINTETICO',$2::jsonb,'pendente_integracao') RETURNING id`,[cliente,JSON.stringify(p)]);
  return {cliente,assinatura:Number(a.rows[0].id)};
}
async function total(a:number){return (await pool.query(`SELECT count(*)::int n,COALESCE(sum(qtd),0)::int qtd,
  COALESCE(sum(dentro_franquia),0)::int dentro,COALESCE(sum(excedente),0)::int excedente,
  COALESCE(sum(valor_excedente_centavos),0)::int valor FROM paxcare_consumo WHERE assinatura_id=$1`,[a])).rows[0];}
describe("persistência segura do consumo",()=>{
  it("serializa dez lançamentos concorrentes sem exceder a franquia",async()=>{
    const a=await assinatura();
    const r=await Promise.all(Array.from({length:10},(_,i)=>servico.registrarConsumo(a.cliente,1,`SINTETICO-${i}`)));
    expect(r.every(x=>x.ok)).toBe(true);
    expect(await total(a.assinatura)).toEqual({n:10,qtd:10,dentro:3,excedente:7,valor:560});
  });
  it("dez repetições concorrentes geram uma única linha",async()=>{
    const a=await assinatura();
    const r=await Promise.all(Array.from({length:10},()=>servico.registrarConsumo(a.cliente,1,"MESMA-CHAVE")));
    expect(r.filter(x=>x.ok&&!x.repetido)).toHaveLength(1);
    expect(r.filter(x=>x.ok&&x.repetido)).toHaveLength(9);
    expect(await total(a.assinatura)).toMatchObject({n:1,qtd:1,dentro:1,valor:0});
  });
  it("quantidades diferentes com a mesma chave geram conflito mesmo concorrentes",async()=>{
    const a=await assinatura();
    const rs=await Promise.all([1,2].map(q=>servico.registrarConsumo(a.cliente,q,"MESMA-COM-VALORES-DIFERENTES")));
    expect(rs.filter(r=>r.ok&&!r.repetido)).toHaveLength(1);
    expect(rs.filter(r=>!r.ok&&r.motivo==="CHAVE_CONFLITANTE")).toHaveLength(1);
    expect((await total(a.assinatura)).n).toBe(1);
  });
  it("mistura entradas válidas e inválidas sem registrar as inválidas",async()=>{
    const a=await assinatura();
    const qs=[1,0,-1,0.5,2,Infinity];
    const r=await Promise.all(qs.map((q,i)=>servico.registrarConsumo(a.cliente,q,`MISTO-${i}`)));
    expect(r.filter(x=>x.ok)).toHaveLength(2);
    expect(r.filter(x=>!x.ok&&x.motivo==="DADOS_INVALIDOS")).toHaveLength(4);
    expect(await total(a.assinatura)).toMatchObject({n:2,qtd:3,dentro:3,excedente:0,valor:0});
  });
  it.each([
    {franquia_qtd:-5},{franquia_qtd:0.5},{desconto_excedente_pct:200},{desconto_excedente_pct:-1},
    {preco_centavos:-1},{preco_centavos:0.5},{preco_excedente_centavos:-1},{preco_excedente_centavos:0.5},
    {preco_excedente_centavos:2_147_483_648},{franquia_periodo:"inexistente"},
  ])("recusa snapshot inválido apesar de plano cadastrado válido: %j",async defeito=>{
    const a=await assinatura({...base,...defeito});
    expect(await servico.registrarConsumo(a.cliente,1,"INVALIDO")).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
    expect((await total(a.assinatura)).n).toBe(0);
  });
  it("recusa total monetário fora da faixa antes do INSERT",async()=>{
    const a=await assinatura({...base,franquia_qtd:0,preco_excedente_centavos:2_147_483_647,desconto_excedente_pct:0});
    expect(await servico.registrarConsumo(a.cliente,2,"EXCESSO")).toEqual({ok:false,motivo:"VALOR_FORA_LIMITE"});
    expect((await total(a.assinatura)).n).toBe(0);
  });
  it("preserva snapshot, isenção e idempotência sem marcar cobrança paga",async()=>{
    const a=await assinatura({...base,franquia_qtd:null,preco_centavos:null,gratuito:true},14);
    const original=(await pool.query(`SELECT plano_snapshot FROM paxcare_assinaturas WHERE id=$1`,[a.assinatura])).rows[0].plano_snapshot;
    expect(await servico.registrarConsumo(a.cliente,5,"SEM-FRANQUIA")).toMatchObject({ok:true,dentro:5,excedente:0,valorCentavos:null});
    await pool.query(`UPDATE paxcare_planos SET preco_centavos=999 WHERE id=1`);
    expect(await servico.registrarConsumo(a.cliente,5,"SEM-FRANQUIA")).toMatchObject({ok:true,repetido:true,dentro:5});
    expect(await servico.registrarConsumo(a.cliente,1,"SEM-FRANQUIA")).toEqual({ok:false,motivo:"CHAVE_CONFLITANTE"});
    expect((await total(a.assinatura)).qtd).toBe(5);
    const atual=(await pool.query(`SELECT plano_snapshot,cobranca_status FROM paxcare_assinaturas WHERE id=$1`,[a.assinatura])).rows[0];
    expect(atual.plano_snapshot).toEqual(original);
    expect(atual.cobranca_status).toBe("pendente_integracao");
  });
  it("não devolve registro histórico negativo como repetição bem-sucedida nem o altera",async()=>{
    const a=await assinatura();
    await pool.query(`INSERT INTO paxcare_consumo(assinatura_id,periodo_ref,qtd,chave_idem,dentro_franquia,excedente,valor_excedente_centavos)
      VALUES($1,'SINTETICO',1,'LEGADO',0,1,-100)`,[a.assinatura]);
    expect(await servico.registrarConsumo(a.cliente,1,"LEGADO")).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
    expect((await total(a.assinatura)).valor).toBe(-100); // Preserva evidência; não saneia saldo.
  });
  it("consumos dos clientes sintéticos das empresas cinco e catorze não se misturam",async()=>{
    const a=await assinatura(base,5),b=await assinatura(base,14);
    await Promise.all([servico.registrarConsumo(a.cliente,4,"IGUAL"),servico.registrarConsumo(b.cliente,1,"IGUAL")]);
    expect(await total(a.assinatura)).toMatchObject({qtd:4,dentro:3,excedente:1,valor:80});
    expect(await total(b.assinatura)).toMatchObject({qtd:1,dentro:1,excedente:0,valor:0});
  });
  it("não registra consumo se o cancelamento obteve a trava primeiro",async()=>{
    const a=await assinatura();
    const cx=await pool.connect();
    try {
      await cx.query("BEGIN");
      await cx.query("UPDATE paxcare_assinaturas SET status='cancelada',cancelado_em=NOW() WHERE id=$1",[a.assinatura]);
      const aguardando=servico.registrarConsumo(a.cliente,1,"APOS-CANCELAMENTO");
      const fim=Date.now()+5000;
      let bloqueada=false;
      while(Date.now()<fim){
        const r=await pool.query(`SELECT 1 FROM pg_stat_activity WHERE pid<>pg_backend_pid()
          AND wait_event_type='Lock' AND query ILIKE '%paxcare_assinaturas%' AND query ILIKE '%FOR UPDATE%'`);
        if(r.rows.length){bloqueada=true;break;}
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      expect(bloqueada).toBe(true);
      await cx.query("COMMIT");
      expect(await aguardando).toEqual({ok:false,motivo:"SEM_ASSINATURA"});
      expect((await total(a.assinatura)).n).toBe(0);
    } finally { await cx.query("ROLLBACK").catch(()=>{}); cx.release(); }
  });
  it.each([{dentro:2,valor:null},{dentro:1,valor:100}])
    ("recusa inconsistência do registro histórico sem comparar com a nova quantidade: %j",async legado=>{
      const a=await assinatura();
      await pool.query(`INSERT INTO paxcare_consumo(assinatura_id,periodo_ref,qtd,chave_idem,dentro_franquia,excedente,valor_excedente_centavos)
        VALUES($1,'SINTETICO',1,'INCONSISTENTE',$2,0,$3)`,[a.assinatura,legado.dentro,legado.valor]);
      expect(await servico.registrarConsumo(a.cliente,5,"INCONSISTENTE")).toEqual({ok:false,motivo:"DADOS_INVALIDOS"});
      expect((await total(a.assinatura)).n).toBe(1);
    });
});
