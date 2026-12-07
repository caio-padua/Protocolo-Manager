import { useCallback, useEffect, useState } from "react";
import { Headset, RefreshCw, Send, Save } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiJson } from "@/lib/api-fetch";
import { BlockTitle, ConsoleShell } from "./_shared";
import { ZohoCamProntidao } from "./zoho-cam-prontidao";

type Acao = { id?: number; escopoRef?: string; codigo: string; rotulo: string; aliases: string[]; tipoAcao: string; ordem: number; ativo: boolean; escopo: string };
type Execucao = {
  id: number; rodada: number; canal: string; codigo: string; titulo: string; destino_mascarado: string | null; texto_caso: string;
  status_envio: string; erro_envio: string | null; resposta_esperada: string; resposta_real: string | null;
  status_provedor_resposta: string | null; status_final: string; motivo: string | null;
  provider_id: string | null; despachado_em: string | null; entrada_em: string | null; resposta_real_em: string | null;
  providerIdResposta?: string | null;
  avaliacao_status: string; avaliador: string | null; avaliado_em: string | null; avaliado_via: string | null; resposta_hash: string | null; observacao_avaliacao: string | null;
};
type Kaizen = { id: number; execucao_id: number; titulo: string; observacao: string; status: string };
const AVALIACAO: Record<string, string> = { nao_avaliada: "Aguardando o supervisor", aprovada: "APROVADA", reprovada: "REPROVADA", reprovada_liberada: "Reprovada e liberada pelo supervisor" };
type Painel = { participantes: { canal: string; name: string }[]; execucoes: Execucao[]; totalCasos: number };
type Prontidao = { decisao: "GO" | "NO-GO"; verificacoes: { item: string; estado: "ok" | "falha" | "nao_verificado"; detalhe: string; acaoHumana: string | null }[] };

const ESTADO: Record<string, string> = {
  aguardando_envio: "Aguardando envio", nao_enviado: "NÃO enviado", aguardando_cliente: "Enviado ao canal; aguardando a pessoa responder",
  aguardando_motor: "Pergunta recebida; aguardando o motor", respondido: "Respondido pelo motor", falha_envio_resposta: "Resposta falhou no provedor",
  resposta_incerta:"Resultado incerto no provedor; conferir sem reenviar",saida_ambigua:"Mais de uma saída correlacionada; exige conferência humana",
};

export default function CentralCuradoria() {
  const { toast } = useToast();
  const [acoes, setAcoes] = useState<Acao[]>([]);
  const [segmento, setSegmento] = useState("");
  const [previa, setPrevia] = useState("");
  const [painel, setPainel] = useState<Painel | null>(null);
  const [metricas, setMetricas] = useState<{ porCanal: Record<string, unknown>[]; porRegra: Record<string, unknown>[] } | null>(null);
  const [nomes, setNomes] = useState({ whatsapp: "", telegram: "" });
  const [ocupado, setOcupado] = useState(false);
  const [totais, setTotais] = useState<Record<string, number | null> | null>(null);
  const [porOrigem, setPorOrigem] = useState<Record<string, { perguntas: number; aliases: number }>>({});
  const [hab, setHab] = useState<{ segmentos: string[]; origem: string; disponiveis: { codigo: string; rotulo: string; integracao: { modulo: string; rotulo: string; implementado: boolean } | null }[] } | null>(null);
  const [planos, setPlanos] = useState<{ tipo: string; id: number; cliente: string; situacao: string }[]>([]);
  const [semPermissao, setSemPermissao] = useState(false);
  const [erroHomologacao, setErroHomologacao] = useState<string | null>(null);
  const [kaizen, setKaizen] = useState<Kaizen[]>([]);
  const [presente, setPresente] = useState<{ ate: string } | null>(null);
  const [obs, setObs] = useState<Record<number, string>>({});
  const [prontidao, setProntidao] = useState<Prontidao | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [erroProntidao, setErroProntidao] = useState<string | null>(null);

  const carregar = useCallback(async (somenteEvidencias=false) => {
    if(!somenteEvidencias) try {
      const a = await apiJson<{ segmento: string; camadas: Acao[]; previaWhatsapp: string }>("/central-atendimento/acoes");
      setAcoes(a.camadas); setSegmento(a.segmento); setPrevia(a.previaWhatsapp);
      const m = await apiJson<{ resumo: { porCanal: Record<string, unknown>[]; porRegra: Record<string, unknown>[] }; totais: Record<string, number | null>; porOrigem: Record<string, { perguntas: number; aliases: number }> }>("/central-atendimento/metricas");
      setMetricas(m.resumo); setTotais(m.totais); setPorOrigem(m.porOrigem);
      setHab(await apiJson("/central-atendimento/segmentos"));
      setPlanos((await apiJson<{ itens: typeof planos }>("/central-atendimento/planos")).itens);
    } catch (e) { toast({ title: "Falha ao carregar a Central", description: (e as Error).message, variant: "destructive" }); }
    try {
      const p = await apiJson<Painel>("/central-atendimento/homologacao");
      setPainel(p); setSemPermissao(false); setErroHomologacao(null);
      // Nome vem do cadastro do cliente já vinculado como participante (nunca um sobrenome digitado de memória).
      const doCadastro = (canal: string) => p.participantes.find((x) => x.canal === canal)?.name;
      setNomes((n) => ({ whatsapp: doCadastro("whatsapp") ?? n.whatsapp, telegram: doCadastro("telegram") ?? n.telegram }));
    }
    catch (e) {
      const status = (e as Error & { status?: number }).status;
      setPainel(null); setSemPermissao(status === 401 || status === 403);
      setErroHomologacao(status === 401 || status === 403 ? null : "Não foi possível carregar as evidências da homologação; não confundir indisponibilidade com falta de permissão.");
    }
    try { const k = await apiJson<{ kaizen: Kaizen[]; supervisorPresente: { ate: string } | null }>("/central-atendimento/homologacao/kaizen"); setKaizen(k.kaizen); setPresente(k.supervisorPresente); } catch { setPresente(null); }
  }, [toast]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => {
    const timer=window.setInterval(()=>{void carregar(true);},15000);
    return ()=>window.clearInterval(timer);
  },[carregar]);
  async function copiarPergunta(texto:string) {
    try { await navigator.clipboard.writeText(texto); toast({title:"Pergunta salva copiada, sem enviar mensagem"}); }
    catch { toast({title:"Não foi possível copiar",description:"Selecione o texto da pergunta abaixo e copie pelo seu aparelho.",variant:"destructive"}); }
  }

  async function salvar(a: Acao, escopo: "clinica" | "segmento") {
    try {
      await apiJson(`/central-atendimento/acoes/${a.codigo}`, { method: "PUT", body: JSON.stringify({ ...a, escopo }) });
      toast({ title: "Ação salva" }); await carregar();
    } catch (e) { toast({ title: "Não salvou", description: (e as Error).message, variant: "destructive" }); }
  }
  async function descobrir() {
    setOcupado(true);
    try {
      const r = await apiJson<Record<string, { ok: boolean; erro?: string; nome?: string }>>("/central-atendimento/homologacao/descobrir", { method: "POST", body: JSON.stringify(nomes) });
      toast({ title: "Participantes", description: Object.entries(r).map(([c, v]) => `${c}: ${v.ok ? v.nome : v.erro}`).join(" | ") });
      await carregar();
    } catch (e) { toast({ title: "Falha", description: (e as Error).message, variant: "destructive" }); } finally { setOcupado(false); }
  }
  async function proxima() {
    setOcupado(true);
    try {
      const r = await apiJson<{ fim: boolean; aguardandoAprovacao?: boolean; aguardandoSupervisor?: boolean; aguardandoVerificacoes?: boolean; resultados: { canal: string; statusEnvio: string; erro: string | null }[] }>("/central-atendimento/homologacao/proxima-rodada", { method: "POST" });
      toast({ title: r.aguardandoSupervisor ? "Bloqueado: falta supervisor presente" : r.aguardandoVerificacoes ? "Bloqueado: confira a prontidão dos canais" : r.fim ? "Todos os casos já foram enviados" : r.aguardandoAprovacao ? "Nenhum canal livre: falta aprovar a resposta pendente" : "Resultado da tentativa de rodada", description: r.resultados.map((x) => `${x.canal}: ${x.statusEnvio}${x.erro ? ` (${x.erro})` : ""}`).join(" | ") });
      await carregar();
    } catch (e) { toast({ title: "Falha", description: (e as Error).message, variant: "destructive" }); } finally { setOcupado(false); }
  }
  async function verificarProntidao() {
    setVerificando(true); setErroProntidao(null);
    try { setProntidao(await apiJson<Prontidao>("/central-atendimento/homologacao/preflight")); }
    catch (e) { setProntidao(null); setErroProntidao((e as Error).message); }
    finally { setVerificando(false); }
  }
  async function presenca(encerrar: boolean) {
    try { await apiJson("/central-atendimento/homologacao/supervisor-presente", { method: "POST", body: JSON.stringify(encerrar ? { encerrar: true } : { minutos: 60 }) }); await carregar(); }
    catch (e) { toast({ title: "Falha", description: (e as Error).message, variant: "destructive" }); }
  }
  async function avaliar(id: number, decisao: "aprovar" | "reprovar" | "liberar") {
    try {
      await apiJson(`/central-atendimento/homologacao/execucoes/${id}/avaliar`, { method: "POST", body: JSON.stringify({ decisao, observacao: obs[id] ?? "" }) });
      toast({ title: decisao === "aprovar" ? "Rodada aprovada" : decisao === "reprovar" ? "Reprovada; card de melhoria aberto" : "Canal liberado" }); await carregar();
    } catch (e) { toast({ title: "Não registrou", description: (e as Error).message, variant: "destructive" }); }
  }
  async function assinarPlano(tipo: string, id: number) {
    try {
      await apiJson(`/central-atendimento/planos/${tipo}/${id}/assinar`, { method: "POST" });
      toast({ title: "PDF emitido e assinado com o certificado do médico logado" }); await carregar();
    } catch (e) { toast({ title: "Não assinou", description: (e as Error).message, variant: "destructive" }); }
  }
  async function alternarSegmento(codigo: string) {
    if (!hab) return;
    const atual = hab.segmentos.includes(codigo) ? hab.segmentos.filter((x) => x !== codigo) : [...hab.segmentos, codigo];
    if (!atual.length) { toast({ title: "A clínica precisa de ao menos um segmento", variant: "destructive" }); return; }
    try { await apiJson("/central-atendimento/segmentos", { method: "PUT", body: JSON.stringify({ itens: atual.map((segmento) => ({ segmento })) }) }); await carregar(); }
    catch (e) { toast({ title: "Não salvou", description: (e as Error).message, variant: "destructive" }); }
  }
  const editar = (i: number, p: Partial<Acao>) => setAcoes((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));

  return (
    <ConsoleShell icon={Headset} title="Curadoria da Central" subtitle="Ações do menu, métricas e homologação real por canal">
      <div className="panel-3d-sub space-y-3 p-4">
        <BlockTitle icon={Send}>Homologação real</BlockTitle>
        {erroHomologacao && <p className="text-sm" role="alert">{erroHomologacao}</p>}
        {semPermissao ? <p className="text-sm">Somente o dono da plataforma opera a homologação.</p> : (<>
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <label>WhatsApp (nome)<input className="field-engraved block px-2 py-1" value={nomes.whatsapp} onChange={(e) => setNomes({ ...nomes, whatsapp: e.target.value })} /></label>
            <label>Telegram (nome)<input className="field-engraved block px-2 py-1" value={nomes.telegram} onChange={(e) => setNomes({ ...nomes, telegram: e.target.value })} /></label>
            <button className="btn-3d-soft px-3 py-1" disabled={ocupado} onClick={descobrir}>Vincular participantes</button>
            <button className="bevel-3d px-3 py-1 font-semibold" disabled={ocupado || !presente || (painel?.participantes.length ?? 0) < 2} onClick={proxima}>Próxima rodada</button>
            <button className="btn-3d-soft px-3 py-1" onClick={() => void presenca(!!presente)}>{presente ? "Encerrar presença do supervisor" : "Declarar supervisor presente (60 minutos)"}</button>
            <button className="btn-3d-soft px-3 py-1" onClick={() => {void carregar(true);void verificarProntidao();}}><RefreshCw className="inline h-3 w-3" /> Atualizar</button>
          </div>
          <p className="text-xs">Supervisor: {presente ? `presente até ${new Date(presente.ate).toLocaleTimeString("pt-BR",{timeZone:"America/Sao_Paulo"})}; a palavra OK só é avaliada com prova da resposta` : "não declarado presente; nenhuma aprovação é permitida, nem por mensagem nem pelos botões"}. Declare presença somente quando estiver realmente acompanhando as participantes.</p>
          <p className="text-xs">Atualização das evidências a cada quinze segundos, sem enviar mensagens; a próxima pergunta só sai por ação explícita após a aprovação.</p>
          <p className="text-xs">Vinculados: {painel?.participantes.map((p) => `${p.canal} = ${p.name}`).join(" | ") || "nenhum"}. Casos: {painel?.totalCasos ?? 0}.</p>
          <div className="concave-3d space-y-3 p-3" data-testid="cam-prontidao">
            <button className="btn-3d-soft px-3 py-2" disabled={verificando} onClick={() => void verificarProntidao()}>Verificar prontidão sem enviar</button>
            <p className="text-sm" role="status">{verificando ? "Consultando os provedores, sem enviar mensagens." : prontidao ? (prontidao.decisao === "GO" ? "Verificações dos canais aprovadas; isso não comprova entrega de documento." : "BLOQUEADO: há verificações obrigatórias pendentes.") : "Prontidão não verificada; nenhuma conexão ou entrega foi presumida."}</p>
            {erroProntidao && <p role="alert">Não foi possível verificar: {erroProntidao}</p>}
            {prontidao && <div className="overflow-x-auto"><table className="w-full text-left text-xs">
              <thead><tr><th>Verificação</th><th>Estado</th><th>Evidência</th><th>O que falta</th></tr></thead>
              <tbody>{prontidao.verificacoes.map(v => <tr key={v.item} className="border-t align-top">
                <td className="p-2">{v.item}</td><td className="p-2">{v.estado === "ok" ? "PASSOU" : v.estado === "falha" ? "FALHOU" : "BLOQUEADO"}</td>
                <td className="p-2">{v.detalhe}</td><td className="p-2">{v.estado === "ok" ? "—" : v.acaoHumana ?? "Verificação ainda necessária."}</td>
              </tr>)}</tbody></table></div>}
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2" data-testid="cam-instrucoes-pendentes">
            {["whatsapp", "telegram"].map(canal => {
              const ultima=painel?.execucoes.find(x=>x.canal===canal && x.despachado_em);
              const pendente = painel?.execucoes.find(x => x.canal === canal && x.status_final === "aguardando_cliente" && x.despachado_em);
              const nome = painel?.participantes.find(p => p.canal === canal)?.name ?? "Participante não vinculado";
              return <div key={canal} className="concave-3d space-y-2 p-3">
                <b className="text-sm">{canal === "whatsapp" ? "WhatsApp" : "Telegram"} — {nome}</b>
                <p className="text-xs">{pendente ? "A instrução já foi enviada; não reenviar a rodada. Peça à participante para responder, no mesmo canal, exatamente:" : "Nenhuma instrução já enviada aguarda resposta neste canal; confira as evidências abaixo."}</p>
                <p className="field-engraved min-h-12 whitespace-pre-wrap break-words p-3 text-sm">{pendente?.texto_caso ?? "—"}</p>
                <button className="btn-3d-soft min-h-11 px-3 py-2" disabled={!pendente} onClick={()=>pendente&&void copiarPergunta(pendente.texto_caso)}>
                  Copiar pergunta do {canal==="whatsapp"?"WhatsApp":"Telegram"}
                </button>
                <p className="text-xs">Rodada enviada: {ultima?.despachado_em ? new Date(ultima.despachado_em).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}) : "—"} (horário de Brasília). Copiar não envia nem repete a instrução.</p>
                <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div><dt className="font-semibold">Pergunta real recebida</dt><dd>{ultima?.entrada_em?"PASSOU — entrada correlacionada":"BLOQUEADO — aguardando a participante"}</dd></div>
                  <div><dt className="font-semibold">Resposta real e identificador do provedor</dt><dd>{ultima?.providerIdResposta?`Registrado: ${ultima.providerIdResposta}`:"BLOQUEADO — sem saída comprovada"}</dd></div>
                  <div><dt className="font-semibold">Entrega da resposta</dt><dd>{canal==="telegram"?"O Telegram não fornece confirmação de entrega ou leitura ao bot.":ultima?.status_provedor_resposta??"BLOQUEADO — sem retorno correlacionado"}</dd></div>
                  <div><dt className="font-semibold">Decisão do supervisor</dt><dd>{ultima?AVALIACAO[ultima.avaliacao_status]??"BLOQUEADO":"BLOQUEADO — sem execução"}</dd></div>
                </dl>
                <p className="text-xs">Documento autorizado e aberto precisa ser conferido na conversa e no registro original; uma orientação ou aceite do provedor não comprova entrega de documento.</p>
                <p className="text-xs">Após responder, aguardar o atendimento; se ele pedir confirmação de reenvio, confirmar apenas o próprio documento.</p>
                <p className="text-xs">Aceite da instrução pelo provedor não comprova leitura, resposta nem entrega de documento.</p>
              </div>;
            })}
          </div>
          <ZohoCamProntidao />
          <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-xs">
            <thead><tr className="text-left"><th>Rodada</th><th>Caso</th><th>Canal / destino</th><th>Envio</th><th>Esperado (catálogo)</th><th>Resposta real do motor</th><th>Estado</th><th>Evidências e decisão</th></tr></thead>
            <tbody>{painel?.execucoes.map((x) => (
              <tr key={x.id} className="border-t align-top">
                <td>{x.rodada}</td><td>{x.titulo}<br />{x.texto_caso}</td><td>{x.canal}<br />{x.destino_mascarado}</td>
                <td>{x.status_envio}{x.erro_envio ? ` (${x.erro_envio})` : ""}</td><td>{x.resposta_esperada}</td>
                <td>{x.resposta_real ?? "-"}<br />{x.status_provedor_resposta ? `provedor: ${x.status_provedor_resposta}` : ""}{x.motivo ? ` | ${x.motivo}` : ""}</td>
                <td>{ESTADO[x.status_final] ?? x.status_final}</td>
                <td>
                  Identificador da rodada: R{x.id}<br />Código da instrução no provedor: {x.provider_id ?? "—"}<br />Código da resposta no provedor: {x.providerIdResposta ?? "Não comprovado"}<br />Enviado: {x.despachado_em ?? "—"}<br />Pergunta recebida: {x.entrada_em ?? "Não comprovada"}<br />Resposta: {x.resposta_real_em ?? "Não comprovada"}<br />
                  Entrega: {["entregue", "lido", "delivered", "read"].includes(x.status_provedor_resposta ?? "") ? "Confirmada pelo provedor" : "Não comprovada; aceite não equivale a entrega"}<br />
                  Avaliação: {AVALIACAO[x.avaliacao_status] ?? x.avaliacao_status}{x.avaliador ? ` (${x.avaliador}, ${x.avaliado_via}, ${x.avaliado_em})` : ""}{x.resposta_hash ? <><br />Hash da resposta: {x.resposta_hash.slice(0, 16)}</> : null}{x.observacao_avaliacao ? <><br />Observação: {x.observacao_avaliacao}</> : null}
                  {x.status_final === "respondido" && x.avaliacao_status === "nao_avaliada" && (<div className="space-y-1">
                    <input className="field-engraved block w-full px-1" placeholder="Observação (obrigatória para reprovar)" value={obs[x.id] ?? ""} onChange={(e) => setObs({ ...obs, [x.id]: e.target.value })} />
                    <button className="bevel-3d px-2 py-0.5" disabled={!presente || !x.providerIdResposta || !["aceito_telegram","aceito","enviado","entregue","lido"].includes(x.status_provedor_resposta??"")} onClick={() => void avaliar(x.id, "aprovar")}>Aprovar resposta</button>{" "}
                    <button className="btn-3d-soft px-2 py-0.5" disabled={!presente || !x.providerIdResposta} onClick={() => void avaliar(x.id, "reprovar")}>Reprovar com observação</button></div>)}
                  {x.avaliacao_status === "reprovada" && <button className="btn-3d-soft px-2 py-0.5" disabled={!presente} onClick={() => void avaliar(x.id, "liberar")}>Liberar próxima pergunta mesmo assim</button>}
                </td>
              </tr>))}</tbody></table></div>
          <div className="text-xs"><b>Melhorias abertas (Kaizen)</b>: {kaizen.length ? kaizen.map((k) => `#${k.id} ${k.titulo}: ${k.observacao}`).join(" | ") : "nenhuma"}. Nenhum texto clínico é alterado automaticamente.</div>
        </>)}
      </div>

      <div className="panel-3d-sub space-y-3 p-4">
        <BlockTitle icon={Save}>{`Ações do menu (segmento: ${segmento})`}</BlockTitle>
        <div className="flex flex-wrap gap-3 text-xs">
          <span>Segmentos oferecidos ({hab?.origem === "derivada_do_cadastro" ? "derivado do cadastro; marque para configurar" : "configurado"}):</span>
          {hab?.disponiveis.map((d) => (
            <label key={d.codigo}><input type="checkbox" checked={hab.segmentos.includes(d.codigo)} onChange={() => void alternarSegmento(d.codigo)} /> {d.rotulo}
              {d.integracao ? ` (${d.integracao.rotulo}: ${d.integracao.implementado ? "ligado ao Órgão Dieta/Treino" : "módulo ainda não construído"})` : ""}</label>))}
        </div>
        <table className="w-full text-xs"><thead><tr className="text-left"><th>Nº</th><th>Código</th><th>Rótulo</th><th>Aliases (vírgula)</th><th>Ordem</th><th>Ativo</th><th>Origem</th><th /></tr></thead>
          <tbody>{acoes.map((a, i) => (
            <tr key={`${a.escopo}-${a.codigo}`} className="border-t">
              <td>{a.id}</td><td>{a.codigo}</td>
              <td><input className="field-engraved px-1" value={a.rotulo} onChange={(e) => editar(i, { rotulo: e.target.value })} /></td>
              <td><input className="field-engraved px-1" value={a.aliases.join(", ")} onChange={(e) => editar(i, { aliases: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} /></td>
              <td><input type="number" className="field-engraved w-14 px-1" value={a.ordem} onChange={(e) => editar(i, { ordem: Number(e.target.value) })} /></td>
              <td><input type="checkbox" checked={a.ativo} onChange={(e) => editar(i, { ativo: e.target.checked })} /></td>
              <td>{a.escopo}{a.escopoRef ? `: ${a.escopoRef}` : ""}</td>
              <td><button className="btn-3d-soft px-2 py-0.5" onClick={() => salvar(a, "clinica")}>Salvar para esta clínica</button></td>
            </tr>))}</tbody></table>
        <pre className="concave-3d whitespace-pre-wrap p-2 text-xs">{previa}</pre>
      </div>

      <div className="panel-3d-sub space-y-2 p-4 text-xs">
        <BlockTitle icon={Save}>Planos alimentares e fichas de treino (prescrições ativas)</BlockTitle>
        <p>Só entram no catálogo da Central depois de emitidos e assinados pelo médico responsável, logado com o próprio certificado.</p>
        <table className="w-full"><thead><tr className="text-left"><th>Tipo</th><th>Prescrição</th><th>Cliente</th><th>Situação</th><th /></tr></thead>
          <tbody>{planos.map((p) => (
            <tr key={`${p.tipo}-${p.id}`} className="border-t">
              <td>{p.tipo === "treino" ? "Ficha de treino" : "Plano alimentar"}</td><td>{p.id}</td><td>{p.cliente}</td>
              <td>{p.situacao === "signed" ? "Assinado" : p.situacao === "not_signed" ? "Emitido, sem assinatura" : "Ainda não emitido"}</td>
              <td>{p.situacao !== "signed" && <button className="btn-3d-soft px-2 py-0.5" onClick={() => void assinarPlano(p.tipo, p.id)}>Emitir e assinar</button>}</td>
            </tr>))}</tbody></table>
      </div>

      <div className="panel-3d-sub space-y-2 p-4 text-xs">
        <BlockTitle icon={Headset}>Métricas (30 dias)</BlockTitle>
        <p>Perguntas: {totais?.perguntas} | Aliases: {totais?.aliases} | Uso (30 dias): {totais?.usoUltimos30Dias} | Encaminhadas: {totais?.encaminhadasParaEquipe} | Taxa de resolução: {totais?.taxaDeResolucao == null ? "sem uso ainda" : `${String(totais.taxaDeResolucao).replace(".", ",")}%`} | Falhas de envio: {totais?.falhasDeEnvio}</p>
        <p>Por origem: {Object.entries(porOrigem).map(([k, v]) => `${k} = ${v.perguntas} perguntas, ${v.aliases} aliases`).join(" | ")}</p>
        <p>Por canal: {JSON.stringify(metricas?.porCanal ?? [])}</p>
        <p>Por regra: {JSON.stringify(metricas?.porRegra ?? [])}</p>
      </div>
    </ConsoleShell>
  );
}
