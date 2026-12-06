import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, ChevronDown, Maximize2, Minimize2, PackagePlus, Search, ShoppingCart } from "lucide-react";
import { Numeral } from "@/components/numeral/Numeral";
import { dataBr } from "../compras/api";
import { ToggleWell } from "./ToggleWell";
import { V, qtdTxt } from "./componentes";
import { CampoDinheiro, CampoInteiro } from "./reposicaoCampos";
import { MoverPainel } from "./ReposicaoMover";
import { gerarTodos, gravarFrete, gravarLimites, lerLimites, lerRascunhos, lerReposicao, type ItemReposicao, type Pedido, type SaldoLimites } from "./reposicaoApi";

type IdFaixa = "a" | "b" | "c";
const CHAVES = ["rp-limites", "rp-reposicao", "rp-rascunhos"];

function Faixa({ id, n, titulo, chips, aberta, maxima, onAbrir, onMaximizar, children }: {
  id: IdFaixa; n: number; titulo: string; chips: ReactNode; aberta: boolean; maxima: boolean; onAbrir: () => void; onMaximizar: () => void; children: ReactNode;
}) {
  return (
    <div className="mx-rp-faixa" data-faixa={id} data-max={maxima ? 1 : 0} data-aberta={aberta ? 1 : 0}>
      <div className="mx-rp-faixa-h">
        <button type="button" className="evo-trave mx-trave" aria-expanded={aberta} onClick={onAbrir}>
          <b className="mx-trave-n">{n}</b><span className="mx-trave-t">{titulo}</span>
          <span className="mx-trave-chips">{chips}</span>
          <span className="evo-bevel mx-trave-b" aria-hidden><ChevronDown size={14} className="mx-chev" data-open={aberta ? 1 : 0} /></span>
        </button>
        <button type="button" className="mx-btn mx-rp-max" disabled={!aberta} aria-pressed={maxima} onClick={onMaximizar}
          aria-label={maxima ? `Reduzir a faixa ${titulo}` : `Maximizar a faixa ${titulo}`}>
          {maxima ? <Minimize2 size={14} /> : <Maximize2 size={14} />}{maxima ? "Reduzir" : "Maximizar"}
        </button>
      </div>
      {aberta && <div className="mx-rp-faixa-b">{children}</div>}
    </div>
  );
}

/** Estoque e limites: três estoques com subtítulo e mínimo/máximo editáveis, uma linha por substância. */
function FaixaEstoque({ saldos, emPedido, falta, avisar, aoMudar }: {
  saldos: SaldoLimites[]; emPedido: Set<number>; falta: Map<number, number>; avisar: (t: string) => void; aoMudar: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [soAbaixo, setSoAbaixo] = useState(false);
  const salvar = useMutation({
    mutationFn: (v: { id: number; minimo: number; maximo: number }) => gravarLimites(v.id, v.minimo, v.maximo),
    onSuccess: () => { avisar("Limites gravados"); aoMudar(); },
    onError: (e: Error) => { avisar(e.message); aoMudar(); },
  });
  const lista = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return saldos.filter((s) => (!b || s.nome.toLowerCase().includes(b)) && (!soAbaixo || s.estatico < s.minimo));
  }, [saldos, busca, soAbaixo]);
  const mudar = (s: SaldoLimites, minimo: number, maximo: number) => {
    if (minimo > maximo) { avisar(`${s.nome}: o mínimo não pode ser maior que o máximo`); return false; }
    salvar.mutate({ id: s.substanciaId, minimo, maximo });
    return true;
  };
  return (<>
    <div className="mx-rp-tools">
      <label className="mx-rp-busca mx-well"><Search size={14} aria-hidden /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar substância" aria-label="Buscar substância" /></label>
      <ToggleWell checked={soAbaixo} onChange={setSoAbaixo} label="Só abaixo do mínimo" />
      <span className="mx-note">Pedido nasce quando o Estoque Real fica abaixo do mínimo e pede até o máximo. Padrão: mínimo 20, máximo 60.</span>
    </div>
    <div className="mx-rp-scroll">
      <div className="mx-rp-tab mx-rp-tab-e" role="table" aria-label="Estoque e limites por substância">
        <div className="mx-rp-th" role="row">
          <span role="columnheader">Substância</span>
          <span role="columnheader" className="mx-n">Estoque Comprometido<em>Reserva</em></span>
          <span role="columnheader" className="mx-n">Estoque Real<em>Livre</em></span>
          <span role="columnheader" className="mx-n">Estoque Vendável<em>Real mais Comprometido</em></span>
          <span role="columnheader" className="mx-n">Mínimo<em>dispara o pedido</em></span>
          <span role="columnheader" className="mx-n">Máximo<em>alvo do pedido</em></span>
          <span role="columnheader">Situação</span>
        </div>
        {lista.map((s) => {
          const abaixo = s.estatico < s.minimo;
          return (
            <div className="mx-rp-tr" role="row" key={s.substanciaId} data-baixo={abaixo ? 1 : 0}>
              <span role="cell" className="mx-rp-nome" title={s.nome}>{s.nome}</span>
              <span role="cell" className="mx-n"><Numeral peso={800}>{qtdTxt(s.dinamico)}</Numeral></span>
              <span role="cell" className="mx-n" style={{ color: s.estatico < 0 ? "#8c2f1b" : undefined }}><Numeral peso={800}>{qtdTxt(s.estatico)}</Numeral></span>
              <span role="cell" className="mx-n"><Numeral peso={800}>{qtdTxt(s.fisico)}</Numeral></span>
              <span role="cell" className="mx-n"><CampoInteiro valor={s.minimo} label={`Estoque mínimo de ${s.nome}`} onCommit={(v) => mudar(s, v, s.maximo)} /></span>
              <span role="cell" className="mx-n"><CampoInteiro valor={s.maximo} label={`Estoque máximo de ${s.nome}`} onCommit={(v) => mudar(s, s.minimo, v)} /></span>
              <span role="cell">{emPedido.has(s.substanciaId) ? <i className="evo-chip">Em pedido</i>
                : abaixo ? <i className="evo-chip mx-rp-chip-baixo">Repor <Numeral peso={800}>{qtdTxt(falta.get(s.substanciaId) ?? 0)}</Numeral></i>
                : <i className="evo-chip">Em dia</i>}</span>
            </div>
          );
        })}
        {lista.length === 0 && <p className="mx-empty" style={{ padding: 16 }}>Nenhuma substância encontrada.</p>}
      </div>
    </div>
  </>);
}

/** Cotações: menor preço de cada item a repor, com a data do preço. */
function FaixaCotacoes({ itens }: { itens: ItemReposicao[] }) {
  return (
    <div className="mx-rp-scroll">
      <div className="mx-rp-tab mx-rp-tab-c" role="table" aria-label="Cotações dos itens a repor">
        <div className="mx-rp-th" role="row">
          <span role="columnheader">Substância</span>
          <span role="columnheader" className="mx-n">Falta<em>até o máximo</em></span>
          <span role="columnheader">Menor preço<em>fornecedor</em></span>
          <span role="columnheader" className="mx-n">Preço da caixa<em>com quantidade</em></span>
          <span role="columnheader" className="mx-n">Por unidade<em>menor oferta</em></span>
          <span role="columnheader" className="mx-n">Preço de<em>data da lista</em></span>
          <span role="columnheader" className="mx-n">Caixas<em>para cobrir</em></span>
          <span role="columnheader" className="mx-n">Outras ofertas<em>fornecedores</em></span>
        </div>
        {itens.map((i) => {
          const o = i.ofertas.find((x) => x.menorGeral);
          return (
            <div className="mx-rp-tr" role="row" key={i.substanciaId}>
              <span role="cell" className="mx-rp-nome" title={i.nome}>{i.nome}</span>
              <span role="cell" className="mx-n"><Numeral peso={800}>{qtdTxt(i.necessidade)}</Numeral></span>
              <span role="cell" className="mx-rp-nome" title={o?.fornecedorNome}>{o ? o.fornecedorNome : <span className="mx-empty">Sem preço cadastrado</span>}</span>
              <span role="cell" className="mx-n">{o ? <><V c={o.caixaCentavos} peso={800} className="mx-money mx-m13" /><em className="mx-rp-sub"><Numeral peso={600}>{qtdTxt(o.quantidadeEmbalagem)}</Numeral> un.</em></> : "—"}</span>
              <span role="cell" className="mx-n">{o ? <V c={o.unitarioCentavos} peso={800} className="mx-money mx-m13" /> : "—"}</span>
              <span role="cell" className="mx-n">{o ? <Numeral peso={700}>{dataBr(o.precoEm)}</Numeral> : "—"}</span>
              <span role="cell" className="mx-n">{o ? <Numeral peso={800}>{o.caixasNecessarias}</Numeral> : "—"}</span>
              <span role="cell" className="mx-n"><Numeral peso={700}>{Math.max(i.ofertas.length - 1, 0)}</Numeral></span>
            </div>
          );
        })}
        {itens.length === 0 && <p className="mx-empty" style={{ padding: 16 }}>Nenhuma substância abaixo do mínimo agora.</p>}
      </div>
    </div>
  );
}


/** Pedidos em rascunho: gerar todos, frete por pedido e setas de transferência por item, por parte e por pedido. */
function FaixaPedidos({ pedidos, avisar, aoMudar, qtdAReporem }: { pedidos: Pedido[]; avisar: (t: string) => void; aoMudar: () => void; qtdAReporem: number }) {
  const [mover, setMover] = useState<{ pedidoId: number; itemId: number | null } | null>(null);
  const gerar = useMutation({
    mutationFn: gerarTodos,
    onSuccess: (r) => {
      const sem = r.ignorados.filter((x) => x.motivo === "sem_oferta").length;
      avisar(r.itensIncluidos ? `${r.itensIncluidos} itens em ${r.pedidos.length} pedidos${sem ? `; ${sem} sem preço cadastrado` : ""}` : sem ? `Nada gerado: ${sem} itens sem preço cadastrado` : "Nada novo para gerar: os itens já estão em pedido");
      aoMudar();
    },
    onError: (e: Error) => avisar(e.message),
  });
  const frete = useMutation({
    mutationFn: (v: { p: Pedido; c: number }) => gravarFrete(v.p, v.c),
    onSuccess: () => { avisar("Frete gravado"); aoMudar(); },
    onError: (e: Error) => { avisar(e.message); aoMudar(); },
  });
  const total = pedidos.reduce((a, p) => a + p.totalCentavos + p.freteCentavos, 0);
  const ativo = mover ? pedidos.find((p) => p.id === mover.pedidoId) : undefined;
  return (<>
    <div className="mx-rp-tools">
      <button type="button" className="mx-btn mx-btn-gold" disabled={gerar.isPending || qtdAReporem === 0} onClick={() => gerar.mutate()}>
        <PackagePlus size={15} />{gerar.isPending ? "Gerando…" : "Gerar todos os pedidos"}
      </button>
      <span className="mx-note">Um rascunho por fornecedor, cada item no menor preço. Nada é enviado; aprovar e exportar ficam na tela Compras.</span>
      <span className="mx-rp-tot concave-3d"><span>Total geral (itens mais fretes)</span><V c={total} peso={800} className="mx-money" /></span>
    </div>
    {ativo && mover && <MoverPainel key={`${ativo.id}-${mover.itemId}-${ativo.versao}`} pedido={ativo} itemId={mover.itemId} onFechar={() => setMover(null)} onFeito={() => { setMover(null); aoMudar(); }} avisar={avisar} />}
    <div className="mx-rp-peds">
      {pedidos.map((p) => (
        <div key={p.id} className="panel-3d-sub mx-rp-ped" aria-label={`Rascunho de ${p.fornecedor}`}>
          <div className="mx-rp-ped-h">
            <span className="bevel-3d mx-rp-rot" title={p.fornecedor}>{p.fornecedor}</span>
            <span className="mx-note"><Numeral peso={800}>{p.itensLista.length}</Numeral> itens</span>
            <button type="button" className="mx-btn mx-rp-seta" disabled={!p.itensLista.length} onClick={() => setMover({ pedidoId: p.id, itemId: null })} aria-label={`Transferir todos os itens de ${p.fornecedor}`}>
              <ArrowRightLeft size={14} />Todos
            </button>
          </div>
          <div className="mx-rp-itens">
            {p.itensLista.map((i) => (
              <div className="mx-rp-item" key={i.id}>
                <span className="mx-rp-nome" title={i.descricao}>{i.descricao}</span>
                <span className="mx-n"><Numeral peso={800}>{i.caixas}</Numeral><em className="mx-rp-sub">cx</em></span>
                <span className="mx-n"><V c={i.caixas * i.caixaCentavos} peso={700} className="mx-money mx-m13" /></span>
                <button type="button" className="mx-btn mx-rp-seta" onClick={() => setMover({ pedidoId: p.id, itemId: i.id })} aria-label={`Transferir ${i.descricao} para outro fornecedor`}><ArrowRightLeft size={13} /></button>
              </div>
            ))}
          </div>
          <div className="mx-rp-ped-f">
            <div className="mx-fld"><span>Frete</span>
              <div className="mx-well mx-fld-in"><b>R$</b><CampoDinheiro centavos={p.freteCentavos} label={`Frete do pedido de ${p.fornecedor} em reais`} disabled={frete.isPending} onCommit={(c) => frete.mutate({ p, c })} /></div>
            </div>
            <div className="mx-fld"><span>Itens</span><div className="mx-rp-val"><V c={p.totalCentavos} peso={700} className="mx-money mx-m13" /></div></div>
            <div className="mx-fld"><span>Total do pedido</span><div className="mx-rp-val"><V c={p.totalCentavos + p.freteCentavos} peso={800} className="mx-money" /></div></div>
          </div>
        </div>
      ))}
      {pedidos.length === 0 && <p className="mx-empty" style={{ padding: 16 }}>Nenhum rascunho aberto. Use “Gerar todos os pedidos”.</p>}
    </div>
  </>);
}

export function ReposicaoDock({ avisar, aoMudar }: { avisar: (t: string) => void; aoMudar: () => void }) {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(true);
  const [abertas, setAbertas] = useState<Record<IdFaixa, boolean>>({ a: true, b: true, c: true });
  const [maxima, setMaxima] = useState<IdFaixa | null>(null);
  const limites = useQuery({ queryKey: ["rp-limites"], queryFn: lerLimites });
  const repos = useQuery({ queryKey: ["rp-reposicao"], queryFn: lerReposicao });
  const rascunhos = useQuery({ queryKey: ["rp-rascunhos"], queryFn: lerRascunhos });
  const atualizar = () => { for (const k of CHAVES) void qc.invalidateQueries({ queryKey: [k] }); aoMudar(); };

  const saldos = limites.data?.itens ?? [];
  const itens = repos.data?.itens ?? [];
  const emPedido = useMemo(() => new Set(itens.filter((i) => i.emPedidoAberto).map((i) => i.substanciaId)), [itens]);
  const falta = useMemo(() => new Map(itens.map((i) => [i.substanciaId, i.necessidade])), [itens]);
  const pedidos = rascunhos.data ?? [];
  const erro = limites.error ?? repos.error ?? rascunhos.error;
  const abaixo = saldos.filter((s) => s.estatico < s.minimo).length;
  const todasAbertas = abertas.a && abertas.b && abertas.c;
  const alt = (f: IdFaixa) => setAbertas((v) => ({ ...v, [f]: !v[f] }));
  const max = (f: IdFaixa) => setMaxima((m) => (m === f ? null : f));
  const comum = (f: IdFaixa) => ({ id: f, aberta: abertas[f], maxima: maxima === f, onAbrir: () => alt(f), onMaximizar: () => max(f) });

  return (
    <section className="mx-panel mx-dock mx-rp" aria-label="Melhor Preço e Reposição" data-testid="painel-melhor-preco-reposicao">
      <button type="button" className="evo-trave mx-trave" aria-expanded={aberto} onClick={() => setAberto((v) => !v)} title={aberto ? "Recolher" : "Abrir"}>
        <ShoppingCart size={14} className="mx-trave-i" aria-hidden />
        <span className="mx-trave-t">Melhor Preço e Reposição</span>
        <span className="mx-trave-chips">
          <i className="evo-chip"><Numeral peso={800}>{abaixo}</Numeral> abaixo do mínimo</i>
          <i className="evo-chip"><Numeral peso={800}>{pedidos.length}</Numeral> rascunhos</i>
        </span>
        <span className="evo-bevel mx-trave-b" aria-hidden><ChevronDown size={14} className="mx-chev" data-open={aberto ? 1 : 0} /></span>
      </button>
      {aberto && (
        <div className="mx-rp-corpo">
          <div className="mx-rp-topo">
            <button type="button" className="mx-btn" style={{ height: 28 }} onClick={() => { setAbertas({ a: !todasAbertas, b: !todasAbertas, c: !todasAbertas }); setMaxima(null); }}>{todasAbertas ? "Fechar faixas" : "Abrir faixas"}</button>
            <span className="mx-note">Pedido = Estoque Real abaixo do mínimo; quantidade = máximo menos Real; fornecedor = menor preço.</span>
          </div>
          {erro && <p className="mx-note mx-note-err" role="alert" style={{ padding: "0 14px" }}>{(erro as Error).message}</p>}
          <Faixa {...comum("a")} n={1} titulo="Estoque e limites" chips={<><i className="evo-chip"><Numeral peso={800}>{saldos.length}</Numeral> substâncias</i><i className="evo-chip">Mínimo e máximo editáveis</i></>}>
            <FaixaEstoque saldos={saldos} emPedido={emPedido} falta={falta} avisar={avisar} aoMudar={atualizar} />
          </Faixa>
          <Faixa {...comum("b")} n={2} titulo="Cotações" chips={<><i className="evo-chip"><Numeral peso={800}>{itens.length}</Numeral> a repor</i><i className="evo-chip">Menor preço e data</i></>}>
            <FaixaCotacoes itens={itens} />
          </Faixa>
          <Faixa {...comum("c")} n={3} titulo="Pedidos" chips={<><i className="evo-chip"><Numeral peso={800}>{pedidos.length}</Numeral> rascunhos</i><i className="evo-chip">Setas de transferência e frete</i></>}>
            <FaixaPedidos pedidos={pedidos} avisar={avisar} aoMudar={atualizar} qtdAReporem={itens.length} />
          </Faixa>
        </div>
      )}
    </section>
  );
}
