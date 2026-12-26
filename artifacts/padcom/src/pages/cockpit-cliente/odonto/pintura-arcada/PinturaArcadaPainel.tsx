// PINTURA DA ARCADA (somente PAXODONTO): a IA de imagem pinta gengiva e esmalte nas vistas do STL real; a cor volta para os triângulos e vira uma separação dente x gengiva
// comparada com o corte manual. Nada aqui aprova clinicamente: é rascunho para o dentista e o protético revisarem. O corte manual e os estudos anteriores nunca são apagados.
// Grade fixa (Lei do Lugar Fixo): lista à esquerda, trabalho à direita; o botão de confirmar custo tem slot reservado ao lado do botão que o pede.
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import {
  abrirImagemPintura, baixarLentePintura, iniciarPintura, listarPinturas, mm, pct, registrarEscolha, ROTULO_ESTADO_PINTURA, usd,
  type ComparacaoDente, type DenteNominal, type Pintura, type RegistroRevisao, type RespostaLista,
} from "./pinturaArcadaApi";

const LED: Record<Pintura["estado"], string> = { em_andamento: "paxter-led-amber paxter-led-on", concluida: "paxter-led-green", falhou: "paxter-led-red", incerta: "paxter-led-amber" };
const ESCOLHAS: Array<{ v: RegistroRevisao["escolha"]; r: string }> = [{ v: "pintura", r: "Usar a pintura" }, { v: "corte_manual", r: "Usar o corte manual" }, { v: "indefinido", r: "Ainda indefinido" }];
const ROTULO_VISTA: Record<string, string> = { frente: "Frente", "obliqua-a": "Oblíqua lado A", "obliqua-b": "Oblíqua lado B", oclusal: "Oclusal" };
const TIPOS_IMG: Array<{ tipo: "foto" | "pintada" | "comparacao"; rotulo: string }> = [{ tipo: "foto", rotulo: "Render do STL" }, { tipo: "pintada", rotulo: "Pintada pela IA" }, { tipo: "comparacao", rotulo: "Pintura x corte manual" }];

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-start gap-2 py-1 text-xs">
      <span className="bevel-3d px-2 py-1 text-[10px] font-black uppercase tracking-wider">{rotulo}</span>
      <span className="concave-3d px-2 py-1">{children}</span>
    </div>
  );
}

function Imagem({ id, vista, tipo, rotulo }: { id: number; vista: string; tipo: "foto" | "pintada" | "comparacao"; rotulo: string }) {
  const [url, setUrl] = useState<string | null>(null); const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true, u: string | null = null; setUrl(null); setErro(null);
    abrirImagemPintura(id, vista, tipo).then((x) => { u = x; if (vivo) setUrl(x); else URL.revokeObjectURL(x); }).catch((e: Error) => vivo && setErro(e.message));
    return () => { vivo = false; if (u) URL.revokeObjectURL(u); };
  }, [id, vista, tipo]);
  return (
    <figure className="panel-3d-sub flex min-w-0 flex-col gap-1 p-2" data-testid={`pintura-img-${tipo}`}>
      <figcaption className="bevel-3d px-2 py-1 text-center text-[10px] font-black uppercase tracking-wider">{rotulo}</figcaption>
      <div className="concave-3d flex aspect-[3/2] w-full items-center justify-center overflow-hidden">
        {url ? <a href={url} target="_blank" rel="noreferrer" title={`${rotulo}: abrir em tamanho grande`}><img src={url} alt={rotulo} className="h-full w-full object-contain" /></a>
          : <span className="px-2 text-center text-[11px] text-muted-foreground">{erro ? `Indisponível: ${erro}` : "Carregando imagem..."}</span>}
      </div>
    </figure>
  );
}

function Tabela({ d }: { d: ComparacaoDente }) {
  const dif = (a: number, b: number) => `${b - a >= 0 ? "+" : ""}${(b - a).toFixed(2).replace(".", ",")} mm`;
  const linhas: Array<[string, string, string, string]> = [
    ["Triângulos do dente", String(d.triangulosManual), String(d.triangulosPintado), `${d.somenteManual} só manual | ${d.somentePintado} só pintura`],
    ["Altura da coroa", mm(d.manual.alturaMm), mm(d.pintado.alturaMm), dif(d.manual.alturaMm, d.pintado.alturaMm)],
    ["Largura", mm(d.manual.larguraMm), mm(d.pintado.larguraMm), dif(d.manual.larguraMm, d.pintado.larguraMm)],
    ["Margem gengival (altura z)", mm(d.manual.zMargemMm), mm(d.pintado.zMargemMm), dif(d.manual.zMargemMm, d.pintado.zMargemMm)],
    ["Lente fechada (sem furo)", d.lenteManual.fechada ? "sim" : "NÃO", d.lentePintada.fechada ? "sim" : "NÃO", ""],
    ["Arestas de contorno da lente", String(d.lenteManual.contornoArestas), String(d.lentePintada.contornoArestas), ""],
    ["Espessura longe do contorno (menor | mediana | maior)", d.lenteManual.interior ? `${mm(d.lenteManual.interior.minMm)} | ${mm(d.lenteManual.interior.medianaMm)} | ${mm(d.lenteManual.interior.maxMm)}` : "não medida", d.lentePintada.interior ? `${mm(d.lentePintada.interior.minMm)} | ${mm(d.lentePintada.interior.medianaMm)} | ${mm(d.lentePintada.interior.maxMm)}` : "não medida", ""],
    ["Espessura em toda a superfície (inclui borda)", `${mm(d.lenteManual.global.minMm)} a ${mm(d.lenteManual.global.maxMm)}`, `${mm(d.lentePintada.global.minMm)} a ${mm(d.lentePintada.global.maxMm)}`, "valores na borda podem ser artefato"],
  ];
  return (
    <section className="panel-3d-sub p-2" data-testid={`pintura-tabela-${d.fdi}`} aria-label={`Comparação do dente ${d.fdi}`}>
      <h4 className="bevel-3d mb-1 inline-block px-2 py-1 text-[11px] font-black uppercase tracking-wider">Dente {d.fdi} (nominal) | sobreposição {pct(d.jaccard)}</h4>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-xs">
          <thead><tr className="font-bold"><th className="py-1 pr-2">Medida</th><th className="pr-2">Corte manual</th><th className="pr-2">Pintura</th><th>Diferença</th></tr></thead>
          <tbody>{linhas.map((l) => <tr key={l[0]} className="border-t border-border/50"><td className="py-1 pr-2 font-semibold">{l[0]}</td><td className="pr-2">{l[1]}</td><td className="pr-2">{l[2]}</td><td className="text-muted-foreground">{l[3] || "—"}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Origem dos triângulos da pintura: {d.fonte.pintados} decididos pela cor, {d.fonte.regraAntigaPorFaltaDeVoto} sem voto (ficaram pela regra antiga) e {d.fonte.excluidosPorGengivaPintada} excluídos por serem gengiva pintada.</p>
    </section>
  );
}

function Revisor({ pintura, papel, onFeito }: { pintura: Pintura; papel: RegistroRevisao["papel"]; onFeito: () => void }) {
  const [fdi, setFdi] = useState<DenteNominal>(11); const [escolha, setEscolha] = useState<RegistroRevisao["escolha"]>("indefinido"); const [nota, setNota] = useState("");
  const [msg, setMsg] = useState<string | null>(null); const [ocupado, setOcupado] = useState(false);
  const mine = (pintura.revisao_humana.historico ?? []).filter((h) => h.papel === papel);
  const registrar = async () => {
    setOcupado(true); setMsg(null);
    try { await registrarEscolha(pintura.id, { fdi, escolha, papel, nota }); setNota(""); setMsg("Escolha registrada. Isto não aprova nada clinicamente."); onFeito(); } catch (e) { setMsg((e as Error).message); } finally { setOcupado(false); }
  };
  return (
    <div className="mt-2 space-y-2" data-testid={`pintura-revisor-${papel}`}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[6rem_1fr]">
        <label className="text-[10px] font-black uppercase tracking-wider">Dente
          <select className="field-engraved mt-1 h-10 w-full px-2 text-sm" value={fdi} onChange={(e) => setFdi(Number(e.target.value) as DenteNominal)}><option value={11}>11</option><option value={21}>21</option></select></label>
        <label className="text-[10px] font-black uppercase tracking-wider">Contorno a usar na próxima etapa
          <select className="field-engraved mt-1 h-10 w-full px-2 text-sm" value={escolha} onChange={(e) => setEscolha(e.target.value as RegistroRevisao["escolha"])}>{ESCOLHAS.map((x) => <option key={x.v} value={x.v}>{x.r}</option>)}</select></label>
      </div>
      <textarea className="field-engraved w-full px-2 py-1 text-sm" rows={2} maxLength={500} placeholder="Observação (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} aria-label="Observação do revisor" />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-3d px-4 py-2 text-xs font-bold uppercase" disabled={ocupado} onClick={() => void registrar()} data-testid={`pintura-registrar-${papel}`}>Registrar escolha</button>
        <span className="min-h-5 text-[11px] text-muted-foreground" role="status">{msg ?? ""}</span>
      </div>
      <ul className="space-y-1 text-[11px]">
        {mine.length === 0 ? <li className="text-muted-foreground">Nenhuma escolha registrada por este papel.</li>
          : mine.slice(-3).reverse().map((h, i) => <li key={i} className="concave-3d px-2 py-1">Dente {h.fdi}: {ESCOLHAS.find((x) => x.v === h.escolha)?.r} | {new Date(h.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}{h.nota ? ` | ${h.nota}` : ""}</li>)}
      </ul>
    </div>
  );
}

export function PinturaArcadaPainel({ clienteId }: { clienteId?: number }) {
  const [dados, setDados] = useState<RespostaLista | null>(null); const [erro, setErro] = useState<string | null>(null);
  const [sel, setSel] = useState<number | null>(null); const [vista, setVista] = useState("frente");
  const [confirma, setConfirma] = useState(false); const [msgIniciar, setMsgIniciar] = useState<string | null>(null); const [baixando, setBaixando] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const carregar = useCallback(async () => {
    if (clienteId === undefined) return;
    try { const r = await listarPinturas(clienteId); setDados(r); setErro(null); setSel((s) => (s !== null && r.pinturas.some((p) => p.id === s) ? s : r.pinturas[0]?.id ?? null)); }
    catch (e) { setErro((e as Error).message); }
  }, [clienteId]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => { // enquanto houver pintura em andamento, consulta a cada 8 segundos
    if (timer.current) clearTimeout(timer.current);
    if (dados?.pinturas.some((p) => p.estado === "em_andamento")) timer.current = setTimeout(() => void carregar(), 8000);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [dados, carregar]);

  if (clienteId === undefined) return <p className="text-sm">Abra um cliente para ver as pinturas da arcada.</p>;
  if (erro && !dados) return <div className="concave-3d p-3 text-sm" role="alert">Não foi possível carregar: {erro} <button type="button" className="btn-3d-soft ml-2 px-3 py-1 text-xs font-bold uppercase" onClick={() => void carregar()}>Tentar novamente</button></div>;
  if (!dados) return <p className="text-sm text-muted-foreground">Carregando pinturas...</p>;

  const p = dados.pinturas.find((x) => x.id === sel) ?? null;
  const custoMax = Math.round(dados.vistasPadrao.length * dados.reservaPorChamadaUsd * 100) / 100;
  const iniciar = async () => {
    setMsgIniciar(null);
    try { const r = await iniciarPintura(clienteId, dados.vistasPadrao.map((v) => v.id), custoMax); setMsgIniciar(r.aviso); setConfirma(false); setTimeout(() => void carregar(), 1500); } catch (e) { setMsgIniciar((e as Error).message); setConfirma(false); }
  };
  const baixar = async (fonte: "manual" | "pintada", fdi: DenteNominal, formato: "stl" | "glb") => {
    if (!p) return; const k = `${fonte}-${fdi}-${formato}`; setBaixando(k);
    try { await baixarLentePintura(p.id, fonte, fdi, formato); } catch (e) { setMsgIniciar((e as Error).message); } finally { setBaixando(null); }
  };

  return (
    <div className="space-y-3" data-testid="pintura-arcada-painel">
      <div className="panel-3d-sub flex flex-wrap items-center gap-3 p-3">
        <div className="min-w-0 flex-1 text-xs">
          <p className="font-black uppercase tracking-wide">Pintura da arcada (IA de imagem)</p>
          <p className="text-muted-foreground">A IA pinta gengiva e esmalte sobre o STL real; a cor volta para os triângulos. É rascunho para o dentista e o protético revisarem: nada aqui aprova ou libera fabricação, e o corte manual continua guardado para comparação.</p>
        </div>
        {dados.podeIniciar && (
          <div className="flex items-center gap-2" data-testid="pintura-iniciar-slot">
            <button type="button" className="btn-3d px-4 py-2 text-xs font-bold uppercase" onClick={() => setConfirma(true)} disabled={confirma || dados.pinturas.some((x) => x.estado === "em_andamento")}>Iniciar nova pintura</button>
            <button type="button" className={`btn-3d-soft px-3 py-2 text-xs font-bold uppercase ${confirma ? "" : "invisible"}`} tabIndex={confirma ? 0 : -1} onClick={() => void iniciar()} data-testid="pintura-confirmar">Confirmar custo de até US$ {custoMax.toFixed(2).replace(".", ",")}</button>
            <button type="button" className={`btn-3d-soft px-3 py-2 text-xs font-bold uppercase ${confirma ? "" : "invisible"}`} tabIndex={confirma ? 0 : -1} onClick={() => setConfirma(false)}>Desistir</button>
          </div>
        )}
        <button type="button" className="btn-3d-soft flex h-10 w-10 items-center justify-center" title="Atualizar lista" aria-label="Atualizar lista" onClick={() => void carregar()}><RefreshCw className="h-4 w-4" /></button>
      </div>
      <p className="min-h-4 text-[11px] text-muted-foreground" role="status">{msgIniciar ?? dados.aviso ?? ""}</p>

      {dados.pinturas.length === 0 ? <div className="concave-3d p-3 text-sm" data-testid="pintura-vazio">Ainda não há pintura da arcada gravada para este cliente.{dados.podeIniciar ? " Use o botão acima para iniciar a primeira." : ""}</div> : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[15rem_1fr]">
          <aside className="space-y-2" aria-label="Pinturas por data" data-testid="pintura-lista">
            {dados.pinturas.map((x) => (
              <button key={x.id} type="button" onClick={() => setSel(x.id)} aria-pressed={x.id === sel}
                className={`panel-3d-sub grid w-full grid-cols-[auto_1fr] items-center gap-x-2 border-l-4 p-2 text-left text-xs ${x.id === sel ? "border-l-primary" : "border-l-transparent"}`}>
                <span className={`paxter-led ${LED[x.estado]}`} aria-hidden />
                <span className="font-bold">{x.criado_em_brt}</span>
                <span />
                <span className="text-muted-foreground">{ROTULO_ESTADO_PINTURA[x.estado]} | {usd(x.custo_usd)}</span>
              </button>
            ))}
          </aside>

          {p && (
            <div className="min-w-0 space-y-3" data-testid="pintura-detalhe">
              <div className="panel-3d-sub p-2">
                <Linha rotulo="Situação">{ROTULO_ESTADO_PINTURA[p.estado]}{p.motivo ? ` | ${p.motivo}` : ""}</Linha>
                <Linha rotulo="Custo da IA">{usd(p.custo_usd)} | modelo {p.modelo} | {p.vistas.some((v) => v.recibo?.custoEstado === "estimado_por_tokens") ? "estimativa pela tabela de preço do gpt-image-1 (preço do gpt-image-2 não conferido)" : "reserva mantida"}</Linha>
                {p.marcas.triangulos ? <Linha rotulo="Tecidos pintados">{p.marcas.gengiva} gengiva | {p.marcas.esmalte} esmalte | {p.marcas.cervical} cervical | {p.marcas.semVoto} sem voto de nenhuma vista | {p.marcas.vistasUsadas} vista(s) usada(s)</Linha> : null}
                <Linha rotulo="Lateralidade">{p.comparacao.lateralidade ?? "11 e 21 são nominais; direita e esquerda do cliente não confirmadas."}</Linha>
                {p.comparacao.separacao && p.comparacao.dentesMotor ? (
                  <Linha rotulo="Separação dos dentes">
                    <span data-testid="pintura-separacao-motor">Motor do Estúdio Matrix (revisão {p.comparacao.separacao.revisaoReferencia.slice(0, 7)}), arcada {p.comparacao.separacao.arcada} | {p.comparacao.dentesMotor.length} dentes: {p.comparacao.dentesMotor.map((d) => d.fdiProvisorio).join(", ")} (numeração provisória, não confirmada) | {p.comparacao.separacao.emDentes} triângulos em dentes, {p.comparacao.separacao.gengiva} em gengiva, {p.comparacao.separacao.semIdentificacao} sem identificação{p.comparacao.separacao.auditoria ? ` | auditoria do motor ${p.comparacao.separacao.auditoria.nota}/100` : ""}</span>
                  </Linha>
                ) : p.estado === "concluida" ? <Linha rotulo="Separação dos dentes">Pintura anterior à integração do motor: separada pelo método antigo (mantida como foi gerada).</Linha> : null}
              </div>

              {p.vistas.length > 0 && (
                <>
                  <div className="flex flex-wrap gap-2" role="tablist" aria-label="Vistas">
                    {p.vistas.map((v) => <button key={v.vista} type="button" role="tab" aria-selected={v.vista === vista} onClick={() => setVista(v.vista)} className={`${v.vista === vista ? "btn-3d" : "btn-3d-soft"} min-h-10 px-3 py-2 text-xs font-bold uppercase`}>{ROTULO_VISTA[v.vista] ?? v.rotulo}</button>)}
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {TIPOS_IMG.map((t) => {
                      const v = p.vistas.find((x) => x.vista === vista);
                      return (t.tipo === "pintada" && !v?.temPintada) || (t.tipo === "comparacao" && p.estado !== "concluida")
                        ? <div key={t.tipo} className="panel-3d-sub p-2 text-[11px] text-muted-foreground">{t.rotulo}: indisponível para esta vista.</div>
                        : <Imagem key={`${p.id}-${vista}-${t.tipo}`} id={p.id} vista={vista} tipo={t.tipo} rotulo={t.rotulo} />;
                    })}
                  </div>
                  {p.estado === "concluida" && (
                    <table className="w-full text-left text-[11px]" aria-label="Legenda das cores da comparação"><thead><tr className="font-bold"><th className="w-8 py-1">Cor</th><th>Significado na imagem “Pintura x corte manual”</th></tr></thead>
                      <tbody>{dados.legenda.map((l) => <tr key={l.cor} className="border-t border-border/50"><td className="py-1"><span className="inline-block h-4 w-6 border border-border" style={{ background: l.cor }} /></td><td>{l.texto}</td></tr>)}</tbody></table>
                  )}
                </>
              )}

              {p.estado === "concluida" && p.comparacao.dentes && (
                <>
                  {p.comparacao.dentes.map((d) => <Tabela key={d.fdi} d={d} />)}

                  <section className="panel-3d-sub p-2" aria-label="Para o dentista" data-testid="pintura-bloco-dentista">
                    <h4 className="bevel-3d inline-block px-2 py-1 text-[11px] font-black uppercase tracking-wider">Para o dentista</h4>
                    <p className="mt-2 text-xs">Confira na imagem “Pintura x corte manual” se a linha da gengiva (margem) está onde você a vê na boca. Vermelho é o que a pintura acrescentou; azul é o que só o corte manual tinha. A escolha abaixo só indica qual contorno seguir; a decisão clínica continua sendo sua.</p>
                    <Revisor pintura={p} papel="dentista" onFeito={() => void carregar()} />
                  </section>

                  <section className="panel-3d-sub p-2" aria-label="Para o protético" data-testid="pintura-bloco-protetico">
                    <h4 className="bevel-3d inline-block px-2 py-1 text-[11px] font-black uppercase tracking-wider">Para o protético</h4>
                    <p className="mt-2 text-xs">Baixe a lente de cada método para conferir contorno e espessura no programa de modelagem. São rascunhos de estudo, não peças para fresar. A espessura “longe do contorno” é a mais confiável; valores extremos na borda tendem a ser artefato.</p>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {([11, 21] as DenteNominal[]).flatMap((fdi) => (["manual", "pintada"] as const).map((fonte) => (
                        <div key={`${fdi}-${fonte}`} className="concave-3d flex flex-wrap items-center gap-2 px-2 py-2 text-xs">
                          <span className="min-w-[9rem] flex-1 font-semibold">Dente {fdi} | {fonte === "manual" ? "corte manual" : "pintura"}</span>
                          {(["stl", "glb"] as const).map((f) => <button key={f} type="button" className="btn-3d-soft flex min-h-10 items-center gap-1 px-3 text-[11px] font-bold uppercase" disabled={baixando !== null} onClick={() => void baixar(fonte, fdi, f)}><Download className="h-3.5 w-3.5" />{f.toUpperCase()}</button>)}
                        </div>
                      )))}
                    </div>
                    <Revisor pintura={p} papel="protetico" onFeito={() => void carregar()} />
                  </section>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
