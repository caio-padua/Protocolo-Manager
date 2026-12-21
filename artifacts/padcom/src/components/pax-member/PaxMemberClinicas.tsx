import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Numeral } from "@/components/numeral/Numeral";
import AvaliarClinica from "./AvaliarClinica";
import {
  categoriaInicial, filtrarClinicas, localDaClinica,
  type CategoriaDto, type ClinicaDto, type DiretorioDto,
} from "@/lib/pax-member-diretorio";
import { EVENTO_VINCULO_MUDOU, minhasPorCategoria } from "@/lib/pax-member-vitrine";

// PAXCARE > PAX MEMBER: todas as clínicas da rede por categoria e especialidade, com marca onde a pessoa JÁ é cliente.
// "Onde sou cliente" agrupa por categoria e especialidade e deixa avaliar a clínica. Não cria vínculo, não libera exame nem documento.
// Lista e categorias vêm do servidor (cadastro), nunca daqui. Aceitar um pedido de clínica recarrega esta lista sozinha (evento de janela).
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const PASSO = 10;

function Selo({ ativo, origem }: { ativo: boolean; origem: string | null }) {
  // Slot de largura fixa SEMPRE presente (Lei do Lugar Fixo): LED aceso = sou cliente; apagado = ainda não.
  return (
    <div className={`concave-3d flex h-full min-w-0 flex-col justify-center rounded-md px-2 py-1 ${ativo ? "" : "opacity-70"}`} data-testid="selo-cliente" data-ativo={ativo}>
      <span className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest">
        <span aria-hidden className={`paxter-led ${ativo ? "paxter-led-green" : "paxter-led-off"}`} />
        {ativo ? "Sou cliente" : "Não sou"}
      </span>
      <span className="truncate text-[9px] text-muted-foreground">{ativo ? origem : "—"}</span>
    </div>
  );
}

function LinhaClinica({ c }: { c: ClinicaDto }) {
  return (
    <li data-testid="clinica-linha" data-empresa-id={c.empresaId} data-sou-cliente={c.souCliente}
      className={`grid grid-cols-[minmax(0,1fr)_7.25rem] items-stretch gap-2 rounded-lg p-2 sm:grid-cols-[minmax(0,1fr)_9rem] ${c.souCliente ? "bevel-3d" : "concave-3d"}`}>
      <div className="min-w-0 self-center">
        <p className="truncate text-sm font-black" data-testid="clinica-nome">{c.nome}</p>
        <p className="truncate text-[11px] text-muted-foreground">{localDaClinica(c)} · {c.especialidades.join(", ")}</p>
      </div>
      <Selo ativo={c.souCliente} origem={c.origens.map((o) => o.rotulo).join(" + ") || null} />
    </li>
  );
}

export default function PaxMemberClinicas({ token, previa = false }: { token: string; previa?: boolean }) {
  const [dir, setDir] = useState<DiretorioDto | null>(null);
  const [erro, setErro] = useState("");
  const [catId, setCatId] = useState<number | null>(null);
  const [esp, setEsp] = useState<string | null>(null);
  const [soMinhas, setSoMinhas] = useState(false);
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(PASSO);
  const [avaliando, setAvaliando] = useState<{ empresaId: number; nome: string; escuro: boolean } | null>(null);
  const raiz = useRef<HTMLElement>(null);
  const corrida = useRef(0);

  const carregar = useCallback(async () => {
    if (previa) return;
    const minha = ++corrida.current;
    try {
      const r = await fetch(`${API}/area-paciente/pax-member/clinicas`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json().catch(() => ({}));
      if (minha !== corrida.current) return; // resposta atrasada de uma carga anterior nunca vence a mais nova
      if (!r.ok) { setErro(j.error ?? "Não foi possível carregar as clínicas."); return; }
      if (!j || typeof j !== "object" || !j.totais || !Array.isArray(j.categorias)) { setErro("Resposta inesperada do servidor. Tente novamente."); return; }
      setDir(j as DiretorioDto); setErro(""); setCatId((atual) => atual ?? categoriaInicial(j as DiretorioDto));
    } catch { if (minha === corrida.current) setErro("Sem conexão com o servidor. Tente novamente."); }
  }, [token, previa]);
  useEffect(() => { void carregar(); return () => { corrida.current += 1; }; }, [carregar]);
  useEffect(() => { const h = () => void carregar(); window.addEventListener(EVENTO_VINCULO_MUDOU, h); return () => window.removeEventListener(EVENTO_VINCULO_MUDOU, h); }, [carregar]);

  const cat: CategoriaDto | undefined = dir?.categorias.find((c) => c.id === catId);
  const visiveis = useMemo(() => (cat ? filtrarClinicas(cat, { especialidade: esp, soMinhas, busca }) : []), [cat, esp, soMinhas, busca]);
  const grupos = useMemo(() => (dir ? minhasPorCategoria(dir) : []), [dir]);
  const escolherCategoria = (id: number) => { setCatId(id); setEsp(null); setBusca(""); setLimite(PASSO); };

  const topo = (
    <div className="login-card-topbar px-4 py-3">
      <p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest">PAX MEMBER</p>
      <h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>Clínicas por categoria</h2>
    </div>
  );

  if (previa) return (
    <section className="panel-3d rounded-xl overflow-hidden" data-testid="pax-member-clinicas" aria-label="PAX Member: clínicas">{topo}
      <p className="p-4 text-sm" role="status">Prévia do administrador: esta tela mostra as clínicas em que o próprio cliente é atendido e só abre na sessão dele.</p></section>
  );
  if (!dir) return (
    <section className="panel-3d rounded-xl overflow-hidden" data-testid="pax-member-clinicas" aria-label="PAX Member: clínicas">{topo}
      <div className="space-y-3 p-4">
        <p role={erro ? "alert" : "status"} className={`text-sm ${erro ? "text-red-600" : ""}`}>{erro || "Carregando as clínicas…"}</p>
        {erro && <button type="button" onClick={() => void carregar()} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>}
      </div></section>
  );

  return (
    <section ref={raiz} className="panel-3d rounded-xl overflow-hidden" data-testid="pax-member-clinicas" aria-label="PAX Member: clínicas">
      {topo}
      <div className="space-y-4 p-4">
        <p className="text-xs text-muted-foreground">Todas as clínicas da rede, por categoria e especialidade. As marcadas com "Sou cliente" já atendem você. Esta tela só mostra: não cria vínculo nem libera dados.</p>
        <div role="status" aria-live="polite" className="min-h-[20px] text-sm text-red-600">{erro}</div>

        <div className="grid grid-cols-3 gap-2" data-testid="resumo">
          {([["Clínicas na rede", dir.totais.clinicas, "resumo-clinicas"], ["Categorias", dir.totais.categorias, "resumo-categorias"], ["Onde sou cliente", dir.totais.souClienteEm, "resumo-cliente"]] as const).map(([rot, n, id]) => (
            <div key={id} className="bevel-3d rounded-lg p-2 text-center">
              <p className="text-[8px] font-black uppercase tracking-widest sm:text-[9px]">{rot}</p>
              <p className="text-2xl font-black" data-testid={id}><Numeral peso={800}>{n}</Numeral></p>
            </div>))}
        </div>

        <div className="space-y-3" data-testid="minhas-clinicas">
          <h3 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Onde sou cliente</h3>
          {grupos.length === 0
            ? <p className="concave-3d rounded-lg p-3 text-sm" data-testid="minhas-vazio">Você ainda não aparece como cliente em nenhuma clínica da rede.</p>
            : grupos.map((g) => (
              <div key={g.slug} className="space-y-2" data-testid="minha-categoria" data-categoria={g.slug}>
                <p className="concave-3d flex items-center justify-between gap-2 rounded-md px-2 py-1 text-[10px] font-black uppercase tracking-widest">
                  <span className="truncate">{g.categoria}</span><span className="whitespace-nowrap"><Numeral>{g.clinicas.length}</Numeral> {g.clinicas.length === 1 ? "clínica" : "clínicas"}</span>
                </p>
                <ul className="space-y-2">{g.clinicas.map((m) => (
                  <li key={m.empresaId} data-testid="minha-linha" data-empresa-id={m.empresaId} className="bevel-3d space-y-2 rounded-lg p-2">
                    <div className="grid grid-cols-[minmax(0,1fr)_7.25rem] items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_9rem]">
                      <div className="min-w-0 self-center">
                        <p className="truncate text-sm font-black">{m.nome}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{localDaClinica(m)}</p>
                        <p className="truncate text-[11px] text-muted-foreground" data-testid="minha-especialidades">{m.especialidades.length ? m.especialidades.join(", ") : "Sem especialidade informada"}</p>
                      </div>
                      <Selo ativo origem={m.origens.join(" + ")} />
                    </div>
                    {/* Botão sempre no mesmo lugar: último item da linha, largura total (Lei do Lugar Fixo). */}
                    <button type="button" data-testid="minha-avaliar" aria-label={`Avaliar ${m.nome}`} onClick={() => setAvaliando({ empresaId: m.empresaId, nome: m.nome, escuro: !!raiz.current?.closest(".dark") })}
                      className="btn-3d-soft min-h-[44px] w-full px-3 text-[10px] font-black uppercase tracking-widest">Avaliar atendimento e qualidade</button>
                  </li>))}</ul>
              </div>))}
        </div>

        <div className="space-y-3" data-testid="todas-clinicas">
          <h3 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Todas as clínicas</h3>

          {/* Duas colunas sempre: a coluna do conteúdo da área do cliente tem ~480 px mesmo no computador. */}
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Categoria">
            {dir.categorias.map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === catId} data-testid={`categoria-${c.slug}`} onClick={() => escolherCategoria(c.id)}
                className={`flex min-h-[56px] min-w-0 flex-col items-start justify-between gap-1 rounded-lg px-2 py-1.5 text-left ${c.id === catId ? "btn-3d" : "btn-3d-soft"}`}>
                <span className="line-clamp-2 w-full break-words text-[10px] font-black uppercase leading-tight tracking-wide">{c.nome}</span>
                <span className="flex w-full items-center justify-between gap-1 whitespace-nowrap text-[9px]">
                  <span><Numeral>{c.clinicas}</Numeral> {c.clinicas === 1 ? "clínica" : "clínicas"}</span>
                  <span className={`font-black ${c.souClienteEm > 0 ? "" : "invisible"}`} data-testid="categoria-marca">Cliente em <Numeral>{c.souClienteEm}</Numeral></span>
                </span>
              </button>))}
          </div>

          {cat && <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Especialidade" data-testid="especialidades">
              <button type="button" aria-pressed={esp === null} data-testid="esp-todas" onClick={() => { setEsp(null); setLimite(PASSO); }}
                className={`min-h-[44px] rounded-lg px-3 text-[10px] font-black uppercase tracking-widest ${esp === null ? "btn-3d" : "btn-3d-soft"}`}>Todas (<Numeral>{cat.clinicas}</Numeral>)</button>
              {cat.especialidades.map((e) => (
                <button key={e.nome} type="button" aria-pressed={esp === e.nome} data-testid="esp-botao" onClick={() => { setEsp(e.nome); setLimite(PASSO); }}
                  className={`min-h-[44px] rounded-lg px-3 text-[10px] font-black uppercase tracking-widest ${esp === e.nome ? "btn-3d" : "btn-3d-soft"}`}>{e.nome} (<Numeral>{e.clinicas}</Numeral>)</button>))}
            </div>

            <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
              <div className="flex gap-2" role="group" aria-label="Mostrar">
                <button type="button" aria-pressed={!soMinhas} data-testid="ver-todas" onClick={() => { setSoMinhas(false); setLimite(PASSO); }}
                  className={`min-h-[44px] flex-1 rounded-lg px-3 text-[10px] font-black uppercase tracking-widest ${!soMinhas ? "btn-3d" : "btn-3d-soft"}`}>Todas</button>
                <button type="button" aria-pressed={soMinhas} data-testid="ver-minhas" onClick={() => { setSoMinhas(true); setLimite(PASSO); }}
                  className={`min-h-[44px] flex-1 rounded-lg px-3 text-[10px] font-black uppercase tracking-widest ${soMinhas ? "btn-3d" : "btn-3d-soft"}`}>Só onde sou cliente</button>
              </div>
              <input type="search" value={busca} onChange={(e) => { setBusca(e.target.value); setLimite(PASSO); }} data-testid="busca-clinica"
                aria-label="Buscar clínica ou cidade nesta categoria" placeholder="Buscar clínica ou cidade nesta categoria" className="field-engraved min-h-[44px] w-full rounded-lg px-3 text-sm" />
            </div>

            <p className="text-xs text-muted-foreground" role="status" data-testid="contagem">
              {cat.nome}{esp ? ` / ${esp}` : ""}: <Numeral>{visiveis.length}</Numeral> {visiveis.length === 1 ? "clínica" : "clínicas"}
            </p>
            {visiveis.length === 0
              ? <p className="concave-3d rounded-lg p-3 text-sm" data-testid="lista-vazia">{soMinhas ? "Você não é cliente de nenhuma clínica com este filtro." : "Nenhuma clínica com este filtro."}</p>
              : <ul className="space-y-2" data-testid="lista-clinicas">{visiveis.slice(0, limite).map((c) => <LinhaClinica key={c.empresaId} c={c} />)}</ul>}
            {visiveis.length > limite && (
              <button type="button" data-testid="mostrar-mais" onClick={() => setLimite((l) => l + PASSO)} className="btn-3d-soft min-h-[44px] w-full px-4 text-[10px] font-black uppercase tracking-widest">
                Mostrar mais ({visiveis.length - limite} restantes)</button>)}
          </>}
        </div>
      </div>
      {avaliando && <AvaliarClinica token={token} empresaId={avaliando.empresaId} nome={avaliando.nome} escuro={avaliando.escuro} onFechar={() => setAvaliando(null)} />}
    </section>
  );
}
