// Quadros da Linha Única: candidatas medidas, falha provocada e correção, validação, contatos, corte e versões gravadas.
import type { Candidata, Dente, Falha, RelatorioCorrecao, Validacao } from "@workspace/linha-unica";
import { perfilCorte, mmBR, resumirValidacao } from "./linhaLogica";
import { dataBR, type VersaoLinha } from "./linhaApi";

const TH = "bg-[#fff3d6] px-1 py-0.5 text-left";
const Titulo = ({ children }: { children: string }) => <h4 className="bevel-3d mb-1 inline-block px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">{children}</h4>;

export function QuadroCandidatas({ lista, onAplicar }: { lista: Candidata[]; onAplicar: (id: string) => void }) {
  return <section className="panel-3d-sub p-2" data-testid="linha-candidatas"><Titulo>Candidatas medidas pelo motor</Titulo>
    <div className="overflow-x-auto"><table className="w-full text-[11px]"><thead><tr><th className={TH}>Candidata</th><th className={TH}>Comprimento (mm)</th><th className={TH}>Virada máxima (graus)</th><th className={TH}>Trecho inferido (mm)</th><th className={TH}>Profundidade subgengival (mm)</th><th className={TH}>Falhas</th><th className={TH}>Ação</th></tr></thead>
      <tbody>{lista.map((c) => <tr key={c.id} className="border-t" data-testid={`linha-cand-${c.id}`}><td className="px-1">{c.nome}</td><td>{mmBR(c.medidas.comprimentoMm)}</td><td>{mmBR(c.medidas.viradaMaxGraus, 0)}</td><td>{mmBR(c.medidas.trechoInferidoMm)}</td><td>{mmBR(c.medidas.profundidadeSubgengivalMm)}</td>
        <td>{c.falhas.length === 0 ? "nenhuma" : c.falhas.map((f) => f.detalhe).join(" ")}</td>
        <td><button type="button" data-testid={`linha-aplicar-${c.id}`} disabled={c.falhas.length > 0} className="btn-3d-soft px-2 py-0.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-60" onClick={() => onAplicar(c.id)}>Aplicar</button></td></tr>)}</tbody></table></div></section>;
}

const ROTULO_FALHA = { invade_vizinho: "Invadir vizinho", curvatura_excessiva: "Curvatura excessiva", auto_interseccao: "Auto-interseção" } as const;
export type TipoFalha = keyof typeof ROTULO_FALHA;
export const TIPOS_FALHA = Object.keys(ROTULO_FALHA) as TipoFalha[];

export function QuadroFalha({ falhas, relatorio, onEscolher, onCorrigir, onAplicar, onDescartar, ativa }: {
  falhas: Falha[] | null; relatorio: RelatorioCorrecao | null; ativa: boolean;
  onEscolher: (t: TipoFalha) => void; onCorrigir: () => void; onAplicar: () => void; onDescartar: () => void;
}) {
  return <section className="panel-3d-sub p-2" data-testid="linha-quadro-falha"><Titulo>Falha provocada de teste</Titulo>
    <div className="flex flex-wrap gap-1" role="group" aria-label="Tipo de falha">{TIPOS_FALHA.map((t) => <button key={t} type="button" data-testid={`linha-falha-${t}`} className="btn-3d-soft px-2 py-1 text-xs" onClick={() => onEscolher(t)}>{ROTULO_FALHA[t]}</button>)}</div>
    {ativa && falhas && <div className="mt-1 grid gap-1 text-[11px]" role="status" data-testid="linha-falha-estado">
      <p className="concave-3d px-2 py-1">Detectado pelo motor: {falhas.length === 0 ? "nenhuma falha" : falhas.map((f) => `${f.codigo} (${f.detalhe})`).join(" · ")}</p>
      {relatorio && <div className="concave-3d px-2 py-1" data-testid="linha-correcao"><b>Correção feita pelo motor</b> (somente os pontos {relatorio.pontosAlterados.join(", ") || "nenhum"}; o resto ficou igual):
        <ul className="list-disc pl-4">{relatorio.correcoes.map((c, i) => <li key={i}>{c}</li>)}</ul>
        Falhas depois da correção: {relatorio.falhasDepois.length === 0 ? "nenhuma" : relatorio.falhasDepois.map((f) => f.detalhe).join(" ")}</div>}
      <div className="flex flex-wrap gap-1">
        <button type="button" data-testid="linha-corrigir" className="btn-3d-soft px-2 py-1 text-xs" disabled={relatorio !== null} onClick={onCorrigir}>Corrigir pelo motor</button>
        <button type="button" data-testid="linha-aplicar-correcao" className="btn-3d px-2 py-1 text-xs disabled:opacity-60" disabled={!relatorio || relatorio.falhasDepois.length > 0} onClick={onAplicar}>Aplicar correção</button>
        <button type="button" data-testid="linha-descartar-falha" className="btn-3d-soft px-2 py-1 text-xs" onClick={onDescartar}>Descartar</button></div></div>}
  </section>;
}

export function QuadroValidacao({ v }: { v: Validacao }) {
  const r = resumirValidacao(v);
  return <section className="panel-3d-sub p-2 text-[11px]" data-testid="linha-validacao"><Titulo>Conferência do motor</Titulo>
    <p className="concave-3d px-2 py-1" data-testid="linha-situacao">{r.situacao}. Liberado para fabricação: <b data-testid="linha-liberado">{r.liberado ? "sim" : "NÃO"}</b>{r.liberado ? "" : " (há itens não medidos)"}.</p>
    {r.falhas.length > 0 && <ul className="list-disc pl-4 text-red-700" data-testid="linha-falhas">{r.falhas.map((x, i) => <li key={i}>{x}</li>)}</ul>}
    <div className="overflow-x-auto"><table className="mt-1 w-full"><thead><tr><th className={TH}>Par</th><th className={TH}>Contato a papila (mm)</th><th className={TH}>Folga entre quinas (mm)</th><th className={TH}>Situação</th></tr></thead>
      <tbody>{v.contatos.map((c) => <tr key={c.papilaId} className="border-t" data-testid={`linha-contato-${c.papilaId}`}><td className="px-1">{c.fdiA} e {c.fdiB}</td><td>{mmBR(c.distanciaContatoPapilaMm)}</td><td>{mmBR(c.folgaMm)}</td><td>{c.estado.replace("_", " ")}</td></tr>)}</tbody></table></div>
    {r.avisos.length > 0 && <ul className="list-disc pl-4 text-amber-700" data-testid="linha-avisos">{r.avisos.map((x, i) => <li key={i}>{x}</li>)}</ul>}
    <details className="mt-1"><summary className="cursor-pointer font-semibold">Não medido ({r.naoMedido.length})</summary><ul className="list-disc pl-4" data-testid="linha-nao-medido">{r.naoMedido.map((x, i) => <li key={i}>{x}</li>)}</ul></details></section>;
}

export function QuadroCorte({ d }: { d: Dente }) {
  const p = perfilCorte(d), pad = 0.15;
  return <section className="panel-3d-sub p-2" data-testid="linha-corte"><Titulo>{`Corte: profundidade (z) ao longo da linha do dente ${String(d.fdi)}`}</Titulo>
    <svg viewBox={`${d.observado[0]!.u - 0.3} ${-p.zMax - pad} ${d.larguraMm + 0.6} ${p.zMax - p.zMin + 2 * pad}`} preserveAspectRatio="none" className="h-24 w-full rounded" style={{ background: "#faf7f0" }} role="img" aria-label="Perfil de profundidade, escala vertical ampliada">
      <polyline points={p.observado} fill="none" stroke="#64748b" strokeWidth={1.5} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      <polyline points={p.termino} fill="none" stroke="#0f766e" strokeWidth={2.5} vectorEffect="non-scaling-stroke" /></svg>
    <p className="text-[10px]">Escala vertical ampliada. Tracejado cinza = escaneamento; verde-azulado = término proposto. Intervalo de z: {mmBR(p.zMin)} a {mmBR(p.zMax)} mm.</p></section>;
}

export function QuadroVersoes({ versoes, aviso, onCarregar }: { versoes: VersaoLinha[]; aviso: { ok: boolean; texto: string } | null; onCarregar: (v: VersaoLinha) => void }) {
  return <section className="panel-3d-sub p-2 text-[11px]" data-testid="linha-versoes"><Titulo>Versões gravadas deste caso</Titulo>
    {aviso && <p role="alert" data-testid="linha-aviso-versao" className={`concave-3d mb-1 px-2 py-1 ${aviso.ok ? "text-emerald-700" : "text-red-700"}`}>{aviso.texto}</p>}
    {versoes.length === 0 ? <p className="concave-3d px-2 py-1">Nenhuma versão gravada ainda.</p>
      : <ul className="grid gap-1">{versoes.map((v) => <li key={v.id} className="flex flex-wrap items-center gap-2" data-testid={`linha-versao-${v.versao}`}><b>Versão {v.versao}</b><span>{dataBR(v.criado_em)}</span><span>{v.nome}</span>
        <button type="button" data-testid={`linha-carregar-${v.versao}`} className="btn-3d-soft px-2 py-0.5" onClick={() => onCarregar(v)}>Carregar versão</button></li>)}</ul>}</section>;
}
