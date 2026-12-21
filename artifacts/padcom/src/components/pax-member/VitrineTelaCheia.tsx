import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, MapPin } from "lucide-react";
import { Numeral } from "@/components/numeral/Numeral";
import { EstrelasLeitura } from "./Estrelas";
import AvaliarClinica from "./AvaliarClinica";
import { barrasDistribuicao, notaTexto, temNota, type VitrineTelaDto } from "@/lib/pax-member-vitrine";
import { localDaClinica } from "@/lib/pax-member-diretorio";

// PAX MEMBER > vitrine da clínica em TELA CHEIA, aberta ao tocar numa recomendação.
// Mostra chamada, diferencial, sobre, destaques e a NOTA dada pelos clientes (atendimento e qualidade). Somente leitura; avaliações recentes sem nome.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const fmtData = (iso: string): string => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

function Quesito({ rotulo, valor, testid }: { rotulo: string; valor: number | null; testid: string }) {
  return (
    <div className="concave-3d rounded-lg px-3 py-2" data-testid={testid}>
      <p className="text-[9px] font-black uppercase tracking-widest">{rotulo}</p>
      <p className="flex items-center gap-2"><span className="text-xl font-black"><Numeral peso={800}>{notaTexto(valor)}</Numeral></span>{valor !== null && <EstrelasLeitura nota={valor} tamanho={12} />}</p>
    </div>
  );
}

export default function VitrineTelaCheia({ token, empresaId, escuro, onFechar }: { token: string; empresaId: number; escuro: boolean; onFechar: () => void }) {
  const [v, setV] = useState<VitrineTelaDto | null>(null);
  const [erro, setErro] = useState("");
  const [avaliando, setAvaliando] = useState(false);
  const voltar = useRef<HTMLButtonElement>(null);
  const corrida = useRef(0);

  const carregar = useCallback(async () => {
    const minha = ++corrida.current;
    try {
      const r = await fetch(`${API}/area-paciente/pax-member/vitrine/${empresaId}`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json().catch(() => ({}));
      if (minha !== corrida.current) return;
      if (!r.ok) { setV(null); setErro(r.status === 404 ? "Esta vitrine não está disponível no momento." : (j.error ?? "Não foi possível abrir a vitrine.")); return; }
      setV(j as VitrineTelaDto); setErro("");
    } catch { if (minha === corrida.current) setErro("Sem conexão com o servidor. Tente novamente."); }
  }, [empresaId, token]);
  useEffect(() => { void carregar(); return () => { corrida.current += 1; }; }, [carregar]);

  useEffect(() => {
    if (avaliando) return;
    const anterior = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    voltar.current?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onFechar(); };
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("keydown", tecla); document.body.style.overflow = overflow; anterior?.focus?.(); };
  }, [onFechar, avaliando]);

  return createPortal(
    <div className={escuro ? "dark" : ""}>
      <div role="dialog" aria-modal="true" aria-label={v ? `Vitrine de ${v.nome}` : "Vitrine da clínica"} data-testid="vitrine-tela-cheia"
        className="fixed inset-0 z-[60] overflow-y-auto"
        style={{ background: escuro ? "linear-gradient(160deg, #0b1e3a 0%, #0e2244 55%, #122a50 100%)" : "#f3ecdd", color: escuro ? "#f4ecd8" : "#16284a" }}>
        <div className="mx-auto w-full max-w-3xl space-y-4 px-4 pb-16 pt-4">
          <div className="flex items-center gap-2">
            <button ref={voltar} type="button" onClick={onFechar} data-testid="vitrine-voltar" className="btn-3d flex min-h-[44px] items-center gap-2 px-4 text-[10px] font-black uppercase tracking-widest">
              <ArrowLeft width={16} height={16} aria-hidden="true" />Voltar
            </button>
            <span className="text-[9px] font-black uppercase tracking-widest opacity-80">PAX MEMBER · vitrine</span>
          </div>

          {!v && <div className="panel-3d rounded-xl p-4" role={erro ? "alert" : "status"} data-testid="vitrine-estado">
            <p className={`text-sm ${erro ? "text-red-600" : ""}`}>{erro || "Abrindo a vitrine…"}</p>
            {erro && <button type="button" onClick={() => void carregar()} className="btn-3d-soft mt-3 min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>}
          </div>}

          {v && <>
            <header className="panel-3d overflow-hidden rounded-xl">
              <div className="login-card-topbar px-4 py-4">
                <p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest">PARCEIRA PAX MEMBER</p>
                <h1 className="text-primary text-3xl font-black leading-tight" style={{ fontFamily: "'EB Garamond', serif" }} data-testid="vitrine-nome">{v.nome}</h1>
                <p className="mt-1 flex items-center gap-1 text-xs text-primary"><MapPin width={12} height={12} aria-hidden="true" />{localDaClinica(v)}{v.regiao ? ` · ${v.regiao}` : ""}</p>
              </div>
              <div className="space-y-3 p-4">
                <div className="flex flex-wrap gap-1.5" aria-label="Categorias e especialidades">
                  {v.categorias.map((c) => <span key={c.slug} className="bevel-3d rounded px-2 py-1 text-[9px] font-black uppercase tracking-widest">{c.nome}</span>)}
                  {v.especialidades.map((e) => <span key={e} className="concave-3d rounded px-2 py-1 text-[9px] font-black uppercase tracking-widest">{e}</span>)}
                </div>
                <p className="text-lg font-black leading-snug" style={{ fontFamily: "'EB Garamond', serif" }} data-testid="vitrine-chamada">{v.chamada}</p>
              </div>
            </header>

            <section className="panel-3d rounded-xl p-4" aria-label="Nota dada pelos clientes" data-testid="vitrine-nota">
              <h2 className="bevel-3d mb-3 inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Nota dos clientes</h2>
              {!temNota(v.nota)
                ? <p className="concave-3d rounded-lg p-3 text-sm" data-testid="vitrine-sem-nota">Ainda sem avaliações. A nota aparece quando os clientes da clínica avaliarem.</p>
                : <div className="space-y-3">
                    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
                      <div className="bevel-3d flex flex-col items-center justify-center rounded-lg p-2 text-center">
                        <p className="text-4xl font-black leading-none" data-testid="vitrine-nota-geral"><Numeral peso={800}>{notaTexto(v.nota.geral)}</Numeral></p>
                        <EstrelasLeitura nota={v.nota.geral} />
                        <p className="mt-1 text-[10px]"><Numeral>{v.nota.total}</Numeral> {v.nota.total === 1 ? "avaliação" : "avaliações"}</p>
                      </div>
                      <ul className="space-y-1" aria-label="Distribuição das notas">
                        {barrasDistribuicao(v.nota).map((b) => (
                          <li key={b.estrelas} className="grid grid-cols-[1.5rem_minmax(0,1fr)_2rem] items-center gap-2 text-[10px]">
                            <span className="text-right font-black"><Numeral>{b.estrelas}</Numeral>★</span>
                            <span className="concave-3d block h-3 overflow-hidden rounded-sm"><span className="block h-full bg-amber-500" style={{ width: `${b.percentual}%` }} /></span>
                            <span className="text-right"><Numeral>{b.quantidade}</Numeral></span>
                          </li>))}
                      </ul>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Quesito rotulo="Atendimento" valor={v.nota.atendimento} testid="vitrine-nota-atendimento" />
                      <Quesito rotulo="Qualidade" valor={v.nota.qualidade} testid="vitrine-nota-qualidade" />
                    </div>
                  </div>}
              {v.souCliente && <button type="button" onClick={() => setAvaliando(true)} data-testid="vitrine-avaliar" className="btn-3d mt-3 min-h-[44px] w-full px-4 text-[10px] font-black uppercase tracking-widest">Avaliar esta clínica</button>}
            </section>

            <section className="panel-3d space-y-2 rounded-xl p-4" aria-label="Diferencial">
              <h2 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Diferencial</h2>
              <p className="text-sm leading-relaxed" data-testid="vitrine-diferencial">{v.diferencial}</p>
              {v.destaques.length > 0 && <ul className="grid gap-2 sm:grid-cols-2" data-testid="vitrine-destaques">
                {v.destaques.map((d) => <li key={d} className="concave-3d rounded-lg px-3 py-2 text-xs font-bold">{d}</li>)}</ul>}
            </section>

            {v.sobre.trim() && <section className="panel-3d space-y-2 rounded-xl p-4" aria-label="Sobre a clínica">
              <h2 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Sobre a clínica</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed" data-testid="vitrine-sobre">{v.sobre}</p>
            </section>}

            <section className="panel-3d space-y-2 rounded-xl p-4" aria-label="Avaliações recentes" data-testid="vitrine-avaliacoes">
              <h2 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">O que dizem os clientes</h2>
              {v.avaliacoes.length === 0
                ? <p className="concave-3d rounded-lg p-3 text-sm">Nenhum comentário ainda.</p>
                : <ul className="space-y-2">{v.avaliacoes.map((a, i) => (
                    <li key={`${a.em}-${i}`} className="concave-3d rounded-lg p-3" data-testid="vitrine-comentario">
                      <p className="flex flex-wrap items-center gap-2 text-[10px]"><EstrelasLeitura nota={(a.atendimento + a.qualidade) / 2} tamanho={12} />
                        <span>Atendimento <Numeral>{a.atendimento}</Numeral> · Qualidade <Numeral>{a.qualidade}</Numeral> · <Numeral>{fmtData(a.em)}</Numeral></span></p>
                      <p className="mt-1 text-sm">{a.comentario}</p>
                    </li>))}</ul>}
            </section>
            <p className="px-1 text-[10px] opacity-80">Esta vitrine é um espaço de divulgação da clínica parceira. Ver a vitrine não cria vínculo nem libera exames, laudos ou documentos.</p>
          </>}
        </div>
      </div>
      {avaliando && v && <AvaliarClinica token={token} empresaId={v.empresaId} nome={v.nome} escuro={escuro} onFechar={() => setAvaliando(false)} onSalvo={() => void carregar()} />}
    </div>, document.body);
}
