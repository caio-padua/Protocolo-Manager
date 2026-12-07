import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

// Componentes reais e transporte inteiramente sintético; sem sessão, banco ou mensagens reais.
async function montar(page:Page,falhar=false) {
  const chamadas:{metodo:string;url:string}[]=[];
  page.on("pageerror",e=>{throw e;});
  const fonte=await (await page.request.get("/src/pages/comunicacao/central-curadoria.tsx")).text();
  const hash=fonte.match(/react\.js\?v=([a-f0-9]+)/)?.[1];
  if(!hash)throw new Error("Dependência React do servidor de desenvolvimento não identificada");
  await page.route("**/api/**",async route=>{
    const url=new URL(route.request().url()); chamadas.push({metodo:route.request().method(),url:url.pathname});
    const path=url.pathname;
    if(path.endsWith("/homologacao/preflight"))return route.fulfill({json:{decisao:"NO-GO",verificacoes:[{item:"Supervisor",estado:"nao_verificado",detalhe:"Presença não declarada",acaoHumana:"Declarar presença real antes da rodada."}]}});
    if(path.endsWith("/zoho/prontidao"))return route.fulfill({json:{prontoParaTeste:false,homologado:false,verificacoes:[{item:"Caixa ou alias no Zoho",estado:"nao_verificado",detalhe:"pendente_provisionamento",acaoHumana:"Provisionar a caixa institucional no Zoho."}]}});
    if(path.endsWith("/homologacao/kaizen"))return route.fulfill({json:{kaizen:[],supervisorPresente:null}});
    if(path.endsWith("/homologacao")) {
      if(falhar)return route.fulfill({status:503,json:{error:"Serviço sintético indisponível"}});
      return route.fulfill({json:{participantes:[{canal:"whatsapp",name:"Participante sintética A"},{canal:"telegram",name:"Participante sintética B"}],totalCasos:9,
        execucoes:["whatsapp","telegram"].map((canal,i)=>({id:i+1,rodada:1,canal,codigo:"formula",titulo:"Documento sintético",texto_caso:`PERGUNTA SINTÉTICA ${i+1}`,
          status_envio:"aceito_pelo_provedor",status_final:"aguardando_cliente",despachado_em:"07/12/2026",provider_id:`INSTRUCAO-SINTETICA-${i}`,avaliacao_status:"nao_avaliada"}))}});
    }
    if(path.endsWith("/acoes"))return route.fulfill({json:{segmento:"Teste sintético",camadas:[],previaWhatsapp:"Prévia sintética"}});
    if(path.endsWith("/metricas"))return route.fulfill({json:{resumo:{porCanal:[],porRegra:[]},totais:{},porOrigem:{}}});
    if(path.endsWith("/segmentos"))return route.fulfill({json:{segmentos:[],disponiveis:[],origem:"sintética"}});
    if(path.endsWith("/planos"))return route.fulfill({json:{itens:[]}});
    return route.fulfill({status:501,json:{error:"Transporte sintético não previsto"}});
  });
  await page.route("**/__teste_cam__",r=>r.fulfill({contentType:"text/html",body:`<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>
    <h1>HOMOLOGAÇÃO SINTÉTICA — nenhuma operação real</h1><div id="root"></div><script type="module">
    import React from '/node_modules/.vite/deps/react.js?v=${hash}';
    import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js?v=${hash}';
    import '/src/index.css';import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>(t)=>t;window.__vite_plugin_react_preamble_installed__=true;
    const {default:Pagina}=await import('/src/pages/comunicacao/central-curadoria.tsx');
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(Pagina));
    </script></body></html>`}));
  await page.goto("/__teste_cam__");
  await expect(page.getByRole("button",{name:"Próxima rodada",exact:true})).toBeVisible();
  return chamadas;
}
for(const largura of [1280,390]){
  test(`mostra instruções sem repetir rodada e bloqueia ausência de supervisor em ${largura}`,async({page})=>{
    await page.setViewportSize({width:largura,height:1000});
    const chamadas=await montar(page);
    await expect(page.getByRole("button",{name:"Próxima rodada",exact:true})).toBeDisabled();
    const instrucoes=page.getByTestId("cam-instrucoes-pendentes");
    await expect(instrucoes).toContainText("PERGUNTA SINTÉTICA 1");await expect(instrucoes).toContainText("PERGUNTA SINTÉTICA 2");
    await expect(instrucoes).toContainText("não reenviar");
    await page.getByRole("button",{name:"Verificar prontidão sem enviar",exact:true}).click();
    await expect(page.getByTestId("cam-prontidao")).toContainText("BLOQUEADO");
    await page.getByRole("button",{name:"Verificar Zoho sem enviar",exact:true}).click();
    await expect(page.getByTestId("cam-zoho-prontidao")).toContainText("Provisionar a caixa institucional");
    expect(chamadas.filter(c=>c.metodo!=="GET")).toEqual([]);
    await page.screenshot({path:`test-results/cam-curadoria-${largura}.png`,fullPage:true});
  });
}
test("indisponibilidade não se transforma em alegação de falta de permissão",async({page})=>{
  await montar(page,true);
  await expect(page.getByRole("alert")).toContainText("Não foi possível carregar as evidências");
  await expect(page.getByText("Somente o dono da plataforma opera a homologação.")).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Próxima rodada",exact:true})).toBeDisabled();
});

async function montarConversa(page:Page,nota=false,respostaInvalida=false) {
  const original=Buffer.from("%PDF-1.7\nORIGINAL EXCLUSIVAMENTE SINTÉTICO\n%%EOF");
  const fonte=await (await page.request.get("/src/components/area/ConversaPaxcare.tsx")).text();
  const hash=fonte.match(/react\.js\?v=([a-f0-9]+)/)?.[1];
  if(!hash)throw new Error("Dependência React não identificada");
  const chamadas:{url:string;authorization:string|undefined}[]=[];
  await page.route("**/api/**",async route=>{
    const url=new URL(route.request().url());
    chamadas.push({url:url.href,authorization:route.request().headers().authorization});
    if(url.pathname.includes("/conversa/documentos/") && respostaInvalida)return route.fulfill({contentType:"text/html",body:"<html>Não é documento</html>"});
    if(url.pathname.includes("/conversa/documentos/"))return nota
      ? route.fulfill({json:{tipo:"link_oficial",url:"https://fiscal.exemplo.test/original"}})
      : route.fulfill({contentType:"application/pdf",body:original});
    if(url.pathname.endsWith("/clinicas"))return route.fulfill({json:{padraoEmpresaId:5,clinicas:[
      {empresaId:5,nome:"CLÍNICA SINTÉTICA CINCO",estado:"ativo",origem:true},
      {empresaId:14,nome:"CLÍNICA SINTÉTICA QUATORZE",estado:"revogado",origem:false}]}});
    if(url.pathname.endsWith("/conversa")){
      if(url.searchParams.get("empresaId")==="14")return route.fulfill({status:403,json:{error:"Vínculo sintético revogado"}});
      return route.fulfill({json:{clinica:{empresaId:5,nome:"CLÍNICA SINTÉTICA CINCO"},menu:[],segmentos:[],mensagens:[
        {id:1,autor:"sistema",texto:"Documento sintético localizado",encaminhada:false,criadoEm:"2026-12-07T12:00:00-03:00",
          documentos:[{documentType:nota?"nota_fiscal":"plano_alimentar",documentId:10,rotulo:"ORIGINAL SINTÉTICO",emitidoEm:"07/12/2026"}]}]}});
    }
    return route.fulfill({status:501,json:{error:"Transporte sintético não previsto"}});
  });
  await page.route("**/__teste_cam_original__",r=>r.fulfill({contentType:"text/html",body:`<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body><h1>HOMOLOGAÇÃO SINTÉTICA — nenhum original real</h1><div id="root"></div><script type="module">
    import React from '/node_modules/.vite/deps/react.js?v=${hash}';import ReactDOM from '/node_modules/.vite/deps/react-dom_client.js?v=${hash}';
    import '/src/index.css';import RefreshRuntime from '/@react-refresh';RefreshRuntime.injectIntoGlobalHook(window);
    window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>(t)=>t;window.__vite_plugin_react_preamble_installed__=true;
    const {ConversaPaxcare}=await import('/src/components/area/ConversaPaxcare.tsx');
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(ConversaPaxcare,{token:'TOKEN-SINTETICO-SEM-SESSAO'}));
    </script></body></html>`}));
  await page.goto("/__teste_cam_original__");
  await expect(page.getByTestId("conversa-baixar-original")).toBeVisible();
  return {original,chamadas};
}
test("PAXCARE baixa os mesmos bytes e envia a clínica escolhida, sem token no endereço",async({page})=>{
  const {original,chamadas}=await montarConversa(page);
  const download=page.waitForEvent("download");
  await page.getByTestId("conversa-baixar-original").click();
  const caminho=await (await download).path();
  expect(caminho).not.toBeNull();
  expect(await readFile(caminho!)).toEqual(original);
  const req=chamadas.find(x=>x.url.includes("/conversa/documentos/"))!;
  expect(new URL(req.url).searchParams.get("empresaId")).toBe("5");
  expect(req.authorization).toBe("Bearer TOKEN-SINTETICO-SEM-SESSAO");
  expect(req.url).not.toContain("TOKEN-SINTETICO");
});
test("PAXCARE preserva a ligação oficial da nota, sem converter seu formato",async({page})=>{
  await montarConversa(page,true);
  await page.getByTestId("conversa-baixar-original").click();
  const link=page.getByRole("link",{name:"Abrir nota fiscal no provedor oficial"});
  await expect(link).toHaveAttribute("href","https://fiscal.exemplo.test/original");
  await expect(link).toHaveAttribute("rel","noopener noreferrer");
});
test("PAXCARE rejeita uma página de erro em vez de simular um PDF entregue",async({page})=>{
  await montarConversa(page,false,true);
  let downloads=0;page.on("download",()=>downloads++);
  await page.getByTestId("conversa-baixar-original").click();
  await expect(page.getByText("A resposta não contém um PDF original válido.")).toBeVisible();
  expect(downloads).toBe(0);
});
test("PAXCARE retira o documento da clínica anterior quando o outro vínculo é recusado",async({page})=>{
  const {chamadas}=await montarConversa(page);
  await page.getByTestId("conversa-clinica-14").click();
  await expect(page.getByTestId("conversa-bloqueio")).toBeVisible();
  await expect(page.getByTestId("conversa-baixar-original")).toHaveCount(0);
  expect(chamadas.filter(x=>x.url.includes("/conversa/documentos/"))).toHaveLength(0);
});
