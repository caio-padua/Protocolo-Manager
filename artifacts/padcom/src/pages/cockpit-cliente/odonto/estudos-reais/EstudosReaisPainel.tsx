// Estudos reais com 3 IAs, por DATA. Lista lateral por data + comparação lado a lado (um cartão por estudo).
// Leitura apenas. Nada aqui libera fabricação: a decisão final é do dentista.
import { useEffect, useState } from "react";
import { Download, FileText, Image as ImagemIcone, Box, ShieldCheck } from "lucide-react";
import {
  abrirImagemExame, baixarArquivoExame, dataBr, listarEstudosReais, mm, receitaDo, ROTULO_ESTADO, ROTULO_PAPEL, ROTULO_PARECER, usd,
  type EstudoReal, type RevisaoEstudo, type SlotRev,
} from "./estudosReaisApi";

const COR_PARECER: Record<string, string> = { sem_ressalva: "text-emerald-700 dark:text-emerald-300", com_ressalva: "text-amber-700 dark:text-amber-300", recomenda_nao_seguir: "text-red-700 dark:text-red-300" };
const COR_SEV: Record<string, string> = { info: "text-sky-700 dark:text-sky-300", atencao: "text-amber-700 dark:text-amber-300", bloqueio: "text-red-700 dark:text-red-300" };
const TXT: Record<string, string> = { nao_alinhado: "não alinhado (comparação qualitativa)", nao_confirmada: "não confirmada", confirmada: "confirmada", contradiz: "contradiz o modelo" };
const NOME_ARQ: Record<string, string> = { lente11Stl: "Lente 11 (STL)", lente21Stl: "Lente 21 (STL)", mapaEspessura: "Mapa de visibilidade (cor = receita, não medição)", corte11: "Corte 11", corte21: "Corte 21", relatorioPdf: "Relatório (PDF)" };

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] items-start gap-2 py-1 text-xs">
      <span className="bevel-3d px-2 py-1 text-[10px] font-black uppercase tracking-wider">{rotulo}</span>
      <span className="concave-3d px-2 py-1">{children}</span>
    </div>
  );
}

function Miniatura({ exameId, legenda }: { exameId: number; legenda: string }) {
  const [url, setUrl] = useState<string | null>(null); const [falha, setFalha] = useState(false);
  useEffect(() => { let vivo = true, u: string | null = null; abrirImagemExame(exameId).then((x) => { u = x; if (vivo) setUrl(x); }).catch(() => vivo && setFalha(true)); return () => { vivo = false; if (u) URL.revokeObjectURL(u); }; }, [exameId]);
  if (falha) return <span className="text-[11px] text-red-700">{legenda}: imagem indisponível.</span>;
  return url ? <a href={url} target="_blank" rel="noreferrer" title={legenda}><img src={url} alt={legenda} className="h-28 w-full rounded-[4px] border border-border/60 bg-white object-contain" /></a> : <span className="text-[11px] text-muted-foreground">Carregando {legenda}...</span>;
}

const ROTULO_EXTREMO: Record<string, string> = { menor: "menor, toda a superfície (vermelho)", maior: "maior, toda a superfície (roxo)", menor_interior: "menor, longe do contorno (verde)", maior_interior: "maior, longe do contorno (turquesa)" };
const ROTULO_SLOT: Record<string, string> = { stl1: "STL1 arcada original", glb1: "GLB1 arcada", stl2: "STL2 segmentação", glb2: "GLB2 segmentação", stl3: "STL3 projeto", glb3: "GLB3 projeto", stl4: "STL4 peça (lente)", glb4: "GLB4 peça (lente)" };
const NOME_ARQ_REV: Record<string, string> = { stl3Projeto: "Mapa de revisão do protético (STL3)", mapaVisibilidade: "Mapa de visibilidade (rev. 2)", adendoPdf: "Adendo (PDF)", stl2Segmentacao: "Segmentação (STL2)" };
const resumoSlot = (v: SlotRev | Record<string, SlotRev>): string => {
  if ("estado" in v && typeof v.estado === "string") { const s = v as SlotRev; return s.estado === "ausente" ? `AUSENTE: ${s.nota}` : `presente${s.reaberto ? ", GLB reaberto" : ""}${s.triangulos ? `, ${s.triangulos} triângulos` : ""}`; }
  return Object.entries(v as Record<string, SlotRev>).map(([d, s]) => `${d}: ${s.estado}${s.reaberto ? " (reaberto)" : ""}`).join(" | ");
};
function Revisao({ r, numero, dataEstudo }: { r: RevisaoEstudo; numero: number; dataEstudo: string }) {
  const [erro, setErro] = useState<string | null>(null);
  const baixar = async (id: number, nome: string) => { setErro(null); try { await baixarArquivoExame(id, nome); } catch (x) { setErro((x as Error).message); } };
  return (
    <details className="concave-3d px-2 py-1 text-xs" data-testid={`revisao-${r.revisao}`}>
      <summary className="cursor-pointer font-bold">Revisão {r.revisao} (derivada da revisão {r.derivada_de_revisao}, {r.criado_em_brt}) | sem nova IA | custo de IA {usd(r.custo_ia_usd)}</summary>
      <p className="mt-1">{r.motivo}</p>
      <p className="mt-1"><b>Auditoria (IA 3) anterior:</b> vinculada à evidência da revisão {r.ia3_vinculo.revisaoDaEvidenciaAuditada ?? 1} (parecer "{r.ia3_vinculo.parecerAnterior ?? "?"}"). {r.ia3_vinculo.valeComoAuditoriaDestaRevisao === false ? "NÃO vale como auditoria desta revisão. " : ""}Nova auditoria: {r.ia3_vinculo.novaAuditoria ?? "não executada"}.</p>
      {r.evidencias.mapaNovo?.legenda && <p className="mt-1 text-muted-foreground">Mapa: {r.evidencias.mapaNovo.legenda}</p>}
      {r.evidencias.lateralidade && <p className="mt-1 text-muted-foreground">{r.evidencias.lateralidade}</p>}
      {r.arquivos.mapaVisibilidade && <div className="mt-1 w-48"><Miniatura exameId={r.arquivos.mapaVisibilidade} legenda="Mapa de visibilidade (rev. 2, cor = receita)" /></div>}
      <table className="mt-1 w-full text-left" data-testid={`revisao-${r.revisao}-slots`}><thead><tr className="font-bold"><th>Posição</th><th>Situação</th></tr></thead>
        <tbody>{Object.keys(ROTULO_SLOT).map((k) => <tr key={k}><td>{ROTULO_SLOT[k]}</td><td>{r.slots[k] ? resumoSlot(r.slots[k]!) : "sem registro"}</td></tr>)}</tbody></table>
      {r.evidencias.stl3 && (
        <section className="panel-3d-sub mt-1 p-2" data-testid={`revisao-${r.revisao}-stl3`} aria-label="Mapa de revisão do protético">
          <p><b>STL3 / GLB3 (mapa de revisão do protético):</b> {r.evidencias.stl3.definicao}</p>
          <p className="text-muted-foreground">{r.evidencias.stl3.aviso}</p>
          <table className="mt-1 w-full text-left"><thead><tr className="font-bold"><th>Dente (nominal)</th><th>Extremo</th><th>Terço</th><th>Espessura medida</th><th>Distância ao contorno</th></tr></thead>
            <tbody>{r.evidencias.stl3.marcadores.map((m, i) => <tr key={i}><td>{m.fdi}</td><td>{ROTULO_EXTREMO[m.tipo] ?? m.tipo}</td><td>{m.regiao}</td><td>{mm(m.mm)}</td><td>{m.distanciaContornoMm === undefined ? "não medida" : mm(m.distanciaContornoMm)}</td></tr>)}</tbody></table>
          {r.evidencias.stl3.ligacaoComIAs && <div className="mt-1">
            <p><b>IA 1:</b> {r.evidencias.stl3.ligacaoComIAs.ia1}</p>
            <p><b>IA 2:</b> {r.evidencias.stl3.ligacaoComIAs.ia2}</p>
            <p><b>IA 3 (parecer "{r.evidencias.stl3.ligacaoComIAs.ia3?.parecer ?? "?"}"):</b> {r.evidencias.stl3.ligacaoComIAs.ia3?.achados.map((a) => `dente ${a.fdi} [${a.severidade}] ${a.descricao}`).join(" | ") || "sem achados de atenção"}</p>
          </div>}
        </section>)}
      <div className="mt-1 flex flex-wrap gap-2">{["stl3Projeto", "mapaVisibilidade", "adendoPdf", "stl2Segmentacao"].filter((k) => r.arquivos[k]).map((k) => (
        <button key={k} type="button" onClick={() => baixar(r.arquivos[k]!, `${NOME_ARQ_REV[k]}-estudo-${numero}-${dataEstudo}`)} className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-[11px] font-bold"><Download className="h-3 w-3" />{NOME_ARQ_REV[k]}</button>))}</div>
      {erro && <p className="text-xs text-red-700">{erro}</p>}
    </details>
  );
}

function Cartao({ e }: { e: EstudoReal }) {
  const [erro, setErro] = useState<string | null>(null);
  const baixar = async (id: number, nome: string) => { setErro(null); try { await baixarArquivoExame(id, nome); } catch (x) { setErro((x as Error).message); } };
  const r11 = receitaDo(e, 11), r21 = receitaDo(e, 21), parecer = e.ia3?.parecer ?? e.parecer;
  return (
    <article className="panel-3d-sub flex min-w-[19rem] flex-1 flex-col gap-2 p-3" data-testid={`estudo-real-${e.numero}`}>
      <header className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-wide">Estudo {e.numero}</h3>
          <p className="text-xs text-muted-foreground" data-testid="estudo-data">{dataBr(e.data_estudo)} ({e.criado_em_brt.slice(11)} horário de Brasília)</p>
        </div>
        <span className="bevel-3d px-2 py-1 text-[10px] font-black uppercase tracking-wider">{ROTULO_ESTADO[e.estado]}</span>
      </header>
      {e.motivo && <p className="concave-3d px-2 py-1 text-xs text-red-700 dark:text-red-300">{e.motivo}</p>}
      <Linha rotulo="Parecer 3ª IA"><b className={parecer ? COR_PARECER[parecer] : ""}>{parecer ? ROTULO_PARECER[parecer] ?? parecer : "ainda sem parecer"}</b></Linha>
      <Linha rotulo="Dente 11">{r11 ? `cervical ${mm(r11.espessuraCervicalMm)} | meio ${mm(r11.espessuraMeioMm)} | incisal ${mm(r11.espessuraIncisalMm)}` : "sem receita"}</Linha>
      <Linha rotulo="Dente 21">{r21 ? `cervical ${mm(r21.espessuraCervicalMm)} | meio ${mm(r21.espessuraMeioMm)} | incisal ${mm(r21.espessuraIncisalMm)}` : "sem receita"}</Linha>
      {e.medidas?.lentes && <Linha rotulo="Lente no STL">{Object.entries(e.medidas.lentes).map(([f, c]) => `${f}: malha ${c.fechada ? "fechada" : "ABERTA"}, volume ${c.volumeMm3.toFixed(1).replace(".", ",")} mm³`).join(" | ")}</Linha>}
      {e.ia1?.lateralidade && <Linha rotulo="Lateralidade">{TXT[e.ia1.lateralidade.conclusao] ?? e.ia1.lateralidade.conclusao}: {e.ia1.lateralidade.justificativa}</Linha>}
      <Linha rotulo="Alinhamento">{e.alinhamento ? <span><b>{TXT[e.alinhamento.estado] ?? e.alinhamento.estado}.</b> {e.alinhamento.motivo}</span> : "não informado"}</Linha>
      {e.ia3?.achados && e.ia3.achados.length > 0 && (
        <details className="concave-3d px-2 py-1 text-xs" open>
          <summary className="cursor-pointer font-bold">Achados da auditoria ({e.ia3.achados.length})</summary>
          <ul className="mt-1 space-y-1">{e.ia3.achados.map((a, i) => (
            <li key={i}><b className={COR_SEV[a.severidade]}>[{a.severidade}] dente {a.fdi}</b> {a.descricao}<ul className="ml-3 list-disc text-muted-foreground">{a.evidencia.map((v, j) => <li key={j}>{v}</li>)}</ul></li>))}
          </ul>
          {e.ia3.recomendacaoAoDentista && <p className="mt-1"><b>Recomendação ao dentista:</b> {e.ia3.recomendacaoAoDentista}</p>}
        </details>
      )}
      {e.ia2?.propostas && (
        <details className="concave-3d px-2 py-1 text-xs"><summary className="cursor-pointer font-bold">Justificativa da IA 2 (projeto)</summary>
          {e.ia2.propostas.map((p) => {
            const av = e.justificativa_avaliacao?.porDente.find((d) => d.fdi === p.fdi)?.resultado;
            const livre = typeof p.justificativa === "string" ? p.justificativa : av?.textoNaoVerificado ?? null;
            return (
              <div key={p.fdi} className="mt-1" data-testid={`justificativa-${p.fdi}`}>
                <b>Dente {p.fdi} (confiança declarada {p.confiancaDeclarada}%):</b>
                {av?.estado === "coerente" && av.textoVerificado && <p><b className="text-emerald-700 dark:text-emerald-300">Conferido pelo servidor:</b> {av.textoVerificado}</p>}
                {av?.estado === "incoerente" && <p className="text-red-700 dark:text-red-300">Justificativa NÃO confere com os dados gravados: {av.problemas.slice(0, 3).map((x) => x.detalhe).join("; ")}</p>}
                {livre && <p className="text-muted-foreground"><b>{av?.estado === "nao_verificavel" || typeof p.justificativa === "string" ? "Texto da IA, NÃO VERIFICADO (registro anterior; não é prova):" : "Comentário da IA, não vale como prova:"}</b> {livre}</p>}
              </div>);
          })}
          {e.ia2.ressalvas?.map((x, i) => <p key={i} className="mt-1 text-muted-foreground">Ressalva: {x}</p>)}
        </details>
      )}
      {(e.arquivos.mapaEspessura || e.arquivos.corte11) && (
        <div className="grid grid-cols-3 gap-2">{(["mapaEspessura", "corte11", "corte21"] as const).map((k) => e.arquivos[k] ? <Miniatura key={k} exameId={e.arquivos[k]!} legenda={NOME_ARQ[k]!} /> : null)}</div>
      )}
      <div className="flex flex-wrap gap-2" data-testid="estudo-arquivos">
        {Object.entries(e.arquivos).map(([k, id]) => (
          <button key={k} type="button" onClick={() => baixar(id, `${NOME_ARQ[k] ?? k}-estudo-${e.numero}-${e.data_estudo}`)} className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-[11px] font-bold">
            {k.endsWith("Pdf") ? <FileText className="h-3 w-3" /> : k.includes("Stl") ? <Box className="h-3 w-3" /> : <ImagemIcone className="h-3 w-3" />}<Download className="h-3 w-3" />{NOME_ARQ[k] ?? k}
          </button>))}
      </div>
      {erro && <p className="text-xs text-red-700">{erro}</p>}
      {e.revisoes?.map((r) => <Revisao key={r.revisao} r={r} numero={e.numero} dataEstudo={e.data_estudo} />)}
      <details className="concave-3d px-2 py-1 text-[11px]"><summary className="cursor-pointer font-bold">Recibos das chamadas ({e.chamadas.length}) | custo {usd(e.custo_usd)}</summary>
        <table className="mt-1 w-full text-left"><thead><tr className="font-bold"><th>Papel</th><th>Modelo</th><th>Estado</th><th className="text-right">Tokens (ent./saída)</th><th className="text-right">Custo</th></tr></thead>
          <tbody>{e.chamadas.map((c, i) => <tr key={i}><td>{ROTULO_PAPEL[c.papel]}{c.tentativa > 1 ? ` (tentativa ${c.tentativa})` : ""}</td><td>{c.modeloResolvido ?? c.modeloPedido}</td><td>{c.estado}</td><td className="text-right">{c.tokensEntrada ?? "?"} / {c.tokensSaida ?? "?"}</td><td className="text-right">{usd(c.custoUsd)}</td></tr>)}</tbody></table>
      </details>
      <p className="flex items-center gap-1 text-[10px] text-muted-foreground"><ShieldCheck className="h-3 w-3" />Estimativa de engenharia. Nenhuma IA libera fabricação; a decisão é do dentista.</p>
    </article>
  );
}

export function EstudosReaisPainel({ clienteId }: { clienteId?: number }) {
  const [estudos, setEstudos] = useState<EstudoReal[] | null>(null); const [erro, setErro] = useState<string | null>(null); const [aviso, setAviso] = useState<string | null>(null);
  const [marcados, setMarcados] = useState<number[]>([]);
  const carregar = () => { if (!clienteId) return; setErro(null); listarEstudosReais(clienteId).then((r) => { setEstudos(r.estudos); setAviso(r.aviso ?? null); setMarcados(r.estudos.slice(0, 2).map((x) => x.id)); }).catch((e: Error) => setErro(e.message)); };
  useEffect(carregar, [clienteId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!clienteId) return <p className="concave-3d p-3 text-sm">Abra um cliente para ver os estudos.</p>;
  if (erro) return <div className="concave-3d space-y-2 p-3 text-sm" data-testid="estudos-erro"><p className="font-bold text-red-700 dark:text-red-300">Não foi possível ler os estudos: {erro}</p><button type="button" className="btn-3d px-3 py-1 text-xs font-bold uppercase" onClick={carregar}>Tentar novamente</button></div>;
  if (!estudos) return <p className="concave-3d p-3 text-sm">Carregando estudos...</p>;
  if (estudos.length === 0) return <p className="concave-3d p-3 text-sm" data-testid="estudos-vazio">{aviso ?? "Ainda não há estudo com 3 IAs gravado para este cliente."}</p>;
  const exibidos = estudos.filter((e) => marcados.includes(e.id));
  const alterna = (id: number) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  return (
    <div className="space-y-3" data-testid="estudos-reais">
      <section className="panel-3d-sub p-3">
        <h3 className="mb-2 text-xs font-black uppercase tracking-wider">Estudos por data (marque para comparar lado a lado)</h3>
        <div className="flex flex-wrap gap-2">{estudos.map((e) => (
          <button key={e.id} type="button" onClick={() => alterna(e.id)} aria-pressed={marcados.includes(e.id)} data-testid={`marcar-estudo-${e.numero}`}
            className={`${marcados.includes(e.id) ? "concave-3d" : "bevel-3d"} px-3 py-2 text-left text-xs`}>
            <b>{dataBr(e.data_estudo)}</b> | Estudo {e.numero}<br /><span className="text-muted-foreground">{ROTULO_ESTADO[e.estado]}{e.parecer ? ` | ${ROTULO_PARECER[e.parecer] ?? e.parecer}` : ""} | {usd(e.custo_usd)}</span>
          </button>))}</div>
      </section>
      <div className="flex flex-wrap gap-3">{exibidos.map((e) => <Cartao key={e.id} e={e} />)}</div>
    </div>
  );
}
