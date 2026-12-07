import {expect,test,type Page} from "@playwright/test";

// Interface verdadeira, transporte totalmente sintético: não autentica supervisor nem envia mensagens reais.
async function montar(page:Page,respondido=false,estadoSaida="aceito") {
  let presente=false;
  const chamadas:{metodo:string;caminho:string}[]=[];
  const erros:string[]=[];
  page.on("pageerror",e=>erros.push(e.message));
  const fonte=await(await page.request.get("/src/pages/comunicacao/central-curadoria.tsx")).text();
  const hash=fonte.match(/react\.js\?v=([a-f0-9]+)/)?.[1];
  if(!hash)throw new Error("React do servidor de desenvolvimento não identificado");
  await page.route("**/api/**",async r=>{
    const caminho=new URL(r.request().url()).pathname,metodo=r.request().method();
    chamadas.push({metodo,caminho});
    if(caminho.endsWith("/homologacao/preflight"))return r.fulfill({json:{decisao:presente?"GO":"NO-GO",verificacoes:[
      {item:"Supervisor",estado:presente?"ok":"nao_verificado",detalhe:"CENÁRIO EXCLUSIVAMENTE SINTÉTICO",acaoHumana:"Declarar presença real."}]}});
    if(caminho.endsWith("/homologacao/kaizen"))return r.fulfill({json:{kaizen:[],supervisorPresente:presente?{ate:"2030-01-01T12:00:00Z",por:7}:null}});
    if(caminho.endsWith("/homologacao"))return r.fulfill({json:{
      participantes:[{canal:"whatsapp",name:"PARTICIPANTE SINTÉTICA A"},{canal:"telegram",name:"PARTICIPANTE SINTÉTICA B"}],totalCasos:2,
      execucoes:["whatsapp","telegram"].map((canal,i)=>({id:i+1,rodada:1,canal,titulo:"Caso sintético",codigo:"formula",
        texto_caso:`PERGUNTA SINTÉTICA ${i+1}`,status_envio:"aceito_pelo_provedor",provider_id:`INSTRUCAO-SINTETICA-${i}`,
        despachado_em:"2026-12-05T19:10:00Z",status_final:respondido?(estadoSaida==="falha"?"falha_envio_resposta":estadoSaida==="incerto"?"resposta_incerta":"respondido"):"aguardando_cliente",
        entrada_em:respondido?"2026-12-05T19:11:00Z":null,resposta_real:respondido?"RESPOSTA SINTÉTICA":null,
        providerIdResposta:respondido&&estadoSaida==="aceito"?String(800+i):null,status_provedor_resposta:respondido?estadoSaida:null,
        avaliacao_status:"nao_avaliada"}))}});
    if(caminho.endsWith("/acoes"))return r.fulfill({json:{segmento:"Sintético",camadas:[],previaWhatsapp:"Prévia sintética"}});
    if(caminho.endsWith("/metricas"))return r.fulfill({json:{resumo:{porCanal:[],porRegra:[]},totais:{},porOrigem:{}}});
    if(caminho.endsWith("/segmentos"))return r.fulfill({json:{segmentos:[],disponiveis:[],origem:"sintética"}});
    if(caminho.endsWith("/planos"))return r.fulfill({json:{itens:[]}});
    return r.fulfill({status:501,json:{error:"Operação não permitida no teste sintético"}});
  });
  await page.route("**/__teste_dois_canais__",r=>r.fulfill({contentType:"text/html",body:`<!doctype html><html lang="pt-BR"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>
    <h1>TESTE SINTÉTICO — nenhuma mensagem ou aprovação real</h1><div id="root"></div><script type="module">
    import React from '/node_modules/.vite/deps/react.js?v=${hash}';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js?v=${hash}';
    import '/src/index.css';import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>(t)=>t;window.__vite_plugin_react_preamble_installed__=true;
    const {default:Pagina}=await import('/src/pages/comunicacao/central-curadoria.tsx');
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Pagina));
    </script></body></html>`}));
  await page.goto("/__teste_dois_canais__");
  await expect(page.getByRole("button",{name:"Próxima rodada",exact:true})).toBeVisible();
  return {chamadas,erros,declararSomenteNaSimulacao:()=>{presente=true;}};
}

for(const largura of [1280,390]){
  test(`perguntas copiáveis, data de Brasília e nenhum reenvio em ${largura}`,async({page,context})=>{
    await page.setViewportSize({width:largura,height:1000});
    await context.grantPermissions(["clipboard-read","clipboard-write"]);
    const c=await montar(page);
    const instrucoes=page.getByTestId("cam-instrucoes-pendentes");
    await expect(instrucoes).toContainText("05/12/2026, 16:10:00");
    await expect(instrucoes).toContainText("BLOQUEADO — aguardando a participante");
    await page.getByRole("button",{name:"Copiar pergunta do WhatsApp",exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe("PERGUNTA SINTÉTICA 1");
    await page.getByRole("button",{name:"Copiar pergunta do Telegram",exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toBe("PERGUNTA SINTÉTICA 2");
    await expect(page.getByRole("button",{name:"Próxima rodada",exact:true})).toBeDisabled();
    await page.getByRole("button",{name:"Atualizar",exact:true}).click();
    await expect(page.getByTestId("cam-prontidao")).toContainText("BLOQUEADO");
    expect(c.chamadas.filter(x=>x.metodo!=="GET")).toEqual([]);
    expect(c.erros).toEqual([]);
    await page.screenshot({path:`generated-artifacts/cam-dois-canais-${largura}-SINTETICO.png`,fullPage:true});
  });
}
test("resposta com identificador não libera aprovação sem supervisor",async({page})=>{
  const c=await montar(page,true);
  const aprovar=page.getByRole("button",{name:"Aprovar resposta",exact:true});
  await expect(aprovar).toHaveCount(2);
  for(const b of await aprovar.all())await expect(b).toBeDisabled();
  c.declararSomenteNaSimulacao();
  await page.getByRole("button",{name:"Atualizar",exact:true}).click();
  for(const b of await aprovar.all())await expect(b).toBeEnabled();
  expect(c.chamadas.filter(x=>x.metodo!=="GET")).toEqual([]);
  expect(c.erros).toEqual([]);
});
for(const estado of ["falha","incerto"]){
  test(`mostra ${estado} sem identificador e sem aprovação ou reenvio`,async({page})=>{
    const c=await montar(page,true,estado);
    await expect(page.getByText(estado==="falha"?"Resposta falhou no provedor":"Resultado incerto no provedor; conferir sem reenviar").first()).toBeVisible();
    await expect(page.getByRole("button",{name:"Aprovar resposta",exact:true})).toHaveCount(0);
    expect(c.chamadas.filter(x=>x.metodo!=="GET")).toEqual([]);
  });
}
