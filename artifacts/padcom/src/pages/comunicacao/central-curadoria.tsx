import { useCallback, useEffect, useState } from "react";
import { Headset, RefreshCw, Send, Save } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiJson } from "@/lib/api-fetch";
import { BlockTitle, ConsoleShell } from "./_shared";

type Acao = { id?: number; escopoRef?: string; codigo: string; rotulo: string; aliases: string[]; tipoAcao: string; ordem: number; ativo: boolean; escopo: string };
type Execucao = {
  id: number; rodada: number; canal: string; codigo: string; titulo: string; destino_mascarado: string | null; texto_caso: string;
  status_envio: string; erro_envio: string | null; resposta_esperada: string; resposta_real: string | null;
  status_provedor_resposta: string | null; status_final: string; motivo: string | null;
};
type Painel = { participantes: { canal: string; name: string }[]; execucoes: Execucao[]; totalCasos: number };

const ESTADO: Record<string, string> = {
  aguardando_envio: "Aguardando envio", nao_enviado: "NÃO enviado", aguardando_cliente: "Enviado ao canal; aguardando a pessoa responder",
  aguardando_motor: "Pergunta recebida; aguardando o motor", respondido: "Respondido pelo motor", falha_envio_resposta: "Resposta falhou no provedor",
};

export default function CentralCuradoria() {
  const { toast } = useToast();
  const [acoes, setAcoes] = useState<Acao[]>([]);
  const [segmento, setSegmento] = useState("");
  const [previa, setPrevia] = useState("");
  const [painel, setPainel] = useState<Painel | null>(null);
  const [metricas, setMetricas] = useState<{ porCanal: Record<string, unknown>[]; porRegra: Record<string, unknown>[] } | null>(null);
  const [nomes, setNomes] = useState({ whatsapp: "Dayana Ludman", telegram: "Carlucia Santos" });
  const [ocupado, setOcupado] = useState(false);
  const [totais, setTotais] = useState<Record<string, number | null> | null>(null);
  const [porOrigem, setPorOrigem] = useState<Record<string, { perguntas: number; aliases: number }>>({});
  const [hab, setHab] = useState<{ segmentos: string[]; origem: string; disponiveis: { codigo: string; rotulo: string; integracao: { modulo: string; rotulo: string; implementado: boolean } | null }[] } | null>(null);
  const [planos, setPlanos] = useState<{ tipo: string; id: number; cliente: string; situacao: string }[]>([]);
  const [semPermissao, setSemPermissao] = useState(false);

  const carregar = useCallback(async () => {
    try {
      const a = await apiJson<{ segmento: string; camadas: Acao[]; previaWhatsapp: string }>("/central-atendimento/acoes");
      setAcoes(a.camadas); setSegmento(a.segmento); setPrevia(a.previaWhatsapp);
      const m = await apiJson<{ resumo: { porCanal: Record<string, unknown>[]; porRegra: Record<string, unknown>[] }; totais: Record<string, number | null>; porOrigem: Record<string, { perguntas: number; aliases: number }> }>("/central-atendimento/metricas");
      setMetricas(m.resumo); setTotais(m.totais); setPorOrigem(m.porOrigem);
      setHab(await apiJson("/central-atendimento/segmentos"));
      setPlanos((await apiJson<{ itens: typeof planos }>("/central-atendimento/planos")).itens);
    } catch (e) { toast({ title: "Falha ao carregar a Central", description: (e as Error).message, variant: "destructive" }); }
    try { setPainel(await apiJson<Painel>("/central-atendimento/homologacao")); setSemPermissao(false); }
    catch { setSemPermissao(true); }
  }, [toast]);
  useEffect(() => { void carregar(); }, [carregar]);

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
      const r = await apiJson<{ fim: boolean; resultados: { canal: string; statusEnvio: string; erro: string | null }[] }>("/central-atendimento/homologacao/proxima-rodada", { method: "POST" });
      toast({ title: r.fim ? "Todos os casos já foram enviados" : "Rodada disparada", description: r.resultados.map((x) => `${x.canal}: ${x.statusEnvio}${x.erro ? ` (${x.erro})` : ""}`).join(" | ") });
      await carregar();
    } catch (e) { toast({ title: "Falha", description: (e as Error).message, variant: "destructive" }); } finally { setOcupado(false); }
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
        {semPermissao ? <p className="text-sm">Somente o dono da plataforma opera a homologação.</p> : (<>
          <div className="flex flex-wrap items-end gap-2 text-sm">
            <label>WhatsApp (nome)<input className="field-engraved block px-2 py-1" value={nomes.whatsapp} onChange={(e) => setNomes({ ...nomes, whatsapp: e.target.value })} /></label>
            <label>Telegram (nome)<input className="field-engraved block px-2 py-1" value={nomes.telegram} onChange={(e) => setNomes({ ...nomes, telegram: e.target.value })} /></label>
            <button className="btn-3d-soft px-3 py-1" disabled={ocupado} onClick={descobrir}>Vincular participantes</button>
            <button className="bevel-3d px-3 py-1 font-semibold" disabled={ocupado || (painel?.participantes.length ?? 0) < 2} onClick={proxima}>Próxima rodada</button>
            <button className="btn-3d-soft px-3 py-1" onClick={() => void carregar()}><RefreshCw className="inline h-3 w-3" /> Atualizar</button>
          </div>
          <p className="text-xs">Vinculados: {painel?.participantes.map((p) => `${p.canal} = ${p.name}`).join(" | ") || "nenhum"}. Casos: {painel?.totalCasos ?? 0}.</p>
          <div className="overflow-x-auto"><table className="w-full text-xs">
            <thead><tr className="text-left"><th>Rodada</th><th>Caso</th><th>Canal / destino</th><th>Envio</th><th>Esperado (catálogo)</th><th>Resposta real do motor</th><th>Estado</th></tr></thead>
            <tbody>{painel?.execucoes.map((x) => (
              <tr key={x.id} className="border-t align-top">
                <td>{x.rodada}</td><td>{x.titulo}<br />{x.texto_caso}</td><td>{x.canal}<br />{x.destino_mascarado}</td>
                <td>{x.status_envio}{x.erro_envio ? ` (${x.erro_envio})` : ""}</td><td>{x.resposta_esperada}</td>
                <td>{x.resposta_real ?? "-"}<br />{x.status_provedor_resposta ? `provedor: ${x.status_provedor_resposta}` : ""}{x.motivo ? ` | ${x.motivo}` : ""}</td>
                <td>{ESTADO[x.status_final] ?? x.status_final}</td>
              </tr>))}</tbody></table></div>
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
