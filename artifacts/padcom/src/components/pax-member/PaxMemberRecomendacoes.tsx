import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Numeral } from "@/components/numeral/Numeral";
import { EstrelasLeitura } from "./Estrelas";
import VitrineTelaCheia from "./VitrineTelaCheia";
import { localDaClinica } from "@/lib/pax-member-diretorio";
import {
  EVENTO_VINCULO_MUDOU, FILTROS_VAZIOS, filtrarRecomendacoes, filtrosAtivos, limparFiltrosOrfaos, nomeDoEstado, notaTexto, opcoesDisponiveis, temNota,
  type ChaveFiltro, type Filtros, type RecomendacoesDto,
} from "@/lib/pax-member-vitrine";

// PAXCARE > PAX MEMBER > "Clínicas recomendadas": só clínicas parceiras que contrataram o módulo e publicaram a vitrine, e onde a pessoa ainda NÃO é cliente.
// Filtros: categoria, especialidade, região, estado e cidade. Tocar numa clínica abre a vitrine em tela cheia com a nota dos clientes.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const PASSO = 6;
const emTemaEscuro = (el: Element | null): boolean => !!el?.closest(".dark");

function Seletor({ rotulo, valor, opcoes, onChange, testid, todas }: { rotulo: string; valor: string; opcoes: { valor: string; texto: string }[]; onChange: (v: string) => void; testid: string; todas: string }) {
  return (
    <label className="block min-w-0 text-[9px] font-black uppercase tracking-widest">
      {rotulo}
      <select value={valor} onChange={(e) => onChange(e.target.value)} data-testid={testid} className="field-engraved mt-1 min-h-[44px] w-full min-w-0 rounded-lg px-2 text-sm font-normal normal-case tracking-normal">
        <option value="">{todas}</option>
        {opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
      </select>
    </label>
  );
}

export default function PaxMemberRecomendacoes({ token, previa = false }: { token: string; previa?: boolean }) {
  const [dados, setDados] = useState<RecomendacoesDto | null>(null);
  const [erro, setErro] = useState("");
  const [f, setF] = useState<Filtros>(FILTROS_VAZIOS);
  const [limite, setLimite] = useState(PASSO);
  const [aberta, setAberta] = useState<{ empresaId: number; escuro: boolean } | null>(null);
  const raiz = useRef<HTMLElement>(null);
  const corrida = useRef(0);

  const carregar = useCallback(async () => {
    if (previa) return;
    const minha = ++corrida.current;
    try {
      const r = await fetch(`${API}/area-paciente/pax-member/recomendacoes`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json().catch(() => ({}));
      if (minha !== corrida.current) return;
      if (!r.ok) { setErro(j.error ?? "Não foi possível carregar as recomendações."); return; }
      if (!j || typeof j !== "object" || !Array.isArray(j.recomendacoes) || !j.facetas) { setErro("Resposta inesperada do servidor. Tente novamente."); return; }
      setDados(j as RecomendacoesDto); setErro("");
    } catch { if (minha === corrida.current) setErro("Sem conexão com o servidor. Tente novamente."); }
  }, [token, previa]);
  useEffect(() => { void carregar(); return () => { corrida.current += 1; }; }, [carregar]);
  // Aceitar um pedido de clínica muda quem é "já cliente": a lista se refaz sozinha.
  useEffect(() => { const h = () => void carregar(); window.addEventListener(EVENTO_VINCULO_MUDOU, h); return () => window.removeEventListener(EVENTO_VINCULO_MUDOU, h); }, [carregar]);

  // Se a lista mudou e uma opção escolhida sumiu, solta o filtro (o seletor não pode mostrar "Todas" com a lista vazia).
  useEffect(() => {
    if (!dados) return;
    setF((a) => { const n = limparFiltrosOrfaos(dados.recomendacoes, a); return Object.keys(n).every((k) => n[k as ChaveFiltro] === a[k as ChaveFiltro]) ? a : n; });
  }, [dados]);

  const lista = dados?.recomendacoes ?? [];
  const visiveis = useMemo(() => filtrarRecomendacoes(lista, f), [lista, f]);
  const op = useMemo(() => opcoesDisponiveis(lista, f), [lista, f]);
  const muda = (k: ChaveFiltro) => (v: string) => { setF((a) => ({ ...a, [k]: v })); setLimite(PASSO); };

  const topo = (
    <div className="login-card-topbar px-4 py-3">
      <p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest">PAX MEMBER</p>
      <h2 className="text-primary text-xl font-black" style={{ fontFamily: "'EB Garamond', serif" }}>Clínicas recomendadas</h2>
    </div>
  );
  const moldura = (corpo: React.ReactNode) => <section ref={raiz} className="panel-3d overflow-hidden rounded-xl" data-testid="pax-member-recomendacoes" aria-label="PAX Member: clínicas recomendadas">{topo}{corpo}</section>;

  if (previa) return moldura(<p className="p-4 text-sm" role="status">Prévia do administrador: as recomendações dependem de quem o cliente já atende e só abrem na sessão dele.</p>);
  if (!dados) return moldura(
    <div className="space-y-3 p-4">
      <p role={erro ? "alert" : "status"} className={`text-sm ${erro ? "text-red-600" : ""}`}>{erro || "Carregando as recomendações…"}</p>
      {erro && <button type="button" onClick={() => void carregar()} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>}
    </div>);

  return (<>
    {moldura(
      <div className="space-y-4 p-4">
        <p className="text-xs text-muted-foreground">Clínicas parceiras do PAX Member que você ainda não frequenta. Toque numa clínica para ver a vitrine e a nota dos clientes. Ver não cria vínculo.</p>
        <div role="status" aria-live="polite" className="min-h-[20px] text-sm text-red-600">{erro}</div>

        <div className="grid grid-cols-2 gap-2" data-testid="filtros-recomendacao">
          <Seletor rotulo="Categoria" valor={f.categoria} testid="filtro-categoria" todas="Todas" onChange={muda("categoria")} opcoes={op.categorias.map((c) => ({ valor: c.slug, texto: c.nome }))} />
          <Seletor rotulo="Especialidade" valor={f.especialidade} testid="filtro-especialidade" todas="Todas" onChange={muda("especialidade")} opcoes={op.especialidades.map((e) => ({ valor: e, texto: e }))} />
          <Seletor rotulo="Região" valor={f.regiao} testid="filtro-regiao" todas="Todas" onChange={muda("regiao")} opcoes={op.regioes.map((r) => ({ valor: r, texto: r }))} />
          <Seletor rotulo="Estado" valor={f.estado} testid="filtro-estado" todas="Todos" onChange={muda("estado")} opcoes={op.estados.map((e) => ({ valor: e.uf, texto: `${nomeDoEstado(dados.facetas, e.uf)} (${e.uf})` }))} />
          <div className="col-span-2"><Seletor rotulo="Cidade" valor={f.cidade} testid="filtro-cidade" todas="Todas" onChange={muda("cidade")} opcoes={op.cidades.map((c) => ({ valor: c, texto: c }))} /></div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground" role="status" data-testid="recomendacao-contagem"><Numeral>{visiveis.length}</Numeral> {visiveis.length === 1 ? "clínica" : "clínicas"}{filtrosAtivos(f) > 0 ? <> de <Numeral>{lista.length}</Numeral></> : null}</p>
          <button type="button" onClick={() => { setF(FILTROS_VAZIOS); setLimite(PASSO); }} disabled={filtrosAtivos(f) === 0} data-testid="limpar-filtros"
            className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest disabled:opacity-50">Limpar filtros</button>
        </div>

        {lista.length === 0
          ? <p className="concave-3d rounded-lg p-3 text-sm" data-testid="recomendacao-vazia">Nenhuma clínica parceira para recomendar agora. Quando houver, ela aparece aqui.</p>
          : visiveis.length === 0
            ? <p className="concave-3d rounded-lg p-3 text-sm" data-testid="recomendacao-filtro-vazio">Nenhuma clínica com estes filtros. Use "Limpar filtros" para ver todas.</p>
            : <ul className="space-y-2" data-testid="lista-recomendacoes">{visiveis.slice(0, limite).map((r) => (
                <li key={r.empresaId} data-testid="recomendacao-linha" data-empresa-id={r.empresaId}>
                  <button type="button" onClick={() => setAberta({ empresaId: r.empresaId, escuro: emTemaEscuro(raiz.current) })} aria-label={`Ver a vitrine de ${r.nome}`}
                    className="bevel-3d grid w-full grid-cols-[minmax(0,1fr)_5.5rem] items-stretch gap-2 rounded-lg p-2 text-left">
                    <span className="min-w-0 self-center">
                      <span className="block text-[9px] font-black uppercase tracking-widest rotulo-ouro">Parceira PAX Member</span>
                      <span className="block truncate text-sm font-black" data-testid="recomendacao-nome">{r.nome}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{localDaClinica(r)} · {r.categorias.map((c) => c.nome).join(", ")}{r.especialidades.length ? ` · ${r.especialidades.join(", ")}` : ""}</span>
                      <span className="mt-0.5 line-clamp-2 break-words text-xs">{r.chamada}</span>
                    </span>
                    <span className="concave-3d flex min-w-0 flex-col items-center justify-center rounded-md px-1 py-1 text-center" data-testid="recomendacao-nota" data-tem-nota={temNota(r.nota)}>
                      <span className="text-lg font-black leading-none"><Numeral peso={800}>{notaTexto(r.nota.geral)}</Numeral></span>
                      <EstrelasLeitura nota={r.nota.geral} tamanho={10} />
                      <span className="text-[9px]">{temNota(r.nota) ? <><Numeral>{r.nota.total}</Numeral> {r.nota.total === 1 ? "avaliação" : "avaliações"}</> : "—"}</span>
                    </span>
                  </button>
                </li>))}</ul>}
        {visiveis.length > limite && (
          <button type="button" data-testid="recomendacao-mais" onClick={() => setLimite((l) => l + PASSO)} className="btn-3d-soft min-h-[44px] w-full px-4 text-[10px] font-black uppercase tracking-widest">
            Mostrar mais ({visiveis.length - limite} restantes)</button>)}
      </div>)}
    {aberta && <VitrineTelaCheia token={token} empresaId={aberta.empresaId} escuro={aberta.escuro} onFechar={() => setAberta(null)} />}
  </>);
}
