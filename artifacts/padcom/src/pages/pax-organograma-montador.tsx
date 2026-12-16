import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { ALTURA_CARD, ALTURA_FAIXA, CHAVE, GRADE, ORGANOGRAMA_INICIAL, type Bloco, type Ligacao, type Organograma, type Setor } from "./pax-organograma-dados";

// PAX Organograma (montador): o Dr. Caio arrasta, edita, cria e apaga blocos sem pedir à IA. Salva neste navegador (DEV).
const clonar = <T,>(o: T): T => JSON.parse(JSON.stringify(o));
const carregar = (): Organograma => {
  try { const t = localStorage.getItem(CHAVE); if (t) { const o = JSON.parse(t) as Organograma; if (Array.isArray(o.blocos) && Array.isArray(o.setores)) return o; } } catch { /* usa o inicial */ }
  return clonar(ORGANOGRAMA_INICIAL);
};
const altura = (b: Bloco) => (b.tipo === "faixa" ? ALTURA_FAIXA : ALTURA_CARD);
const ponto = (b: Bloco, lado: "t" | "b" | "l" | "r") => {
  const h = altura(b);
  return lado === "t" ? [b.x + b.w / 2, b.y] : lado === "b" ? [b.x + b.w / 2, b.y + h] : lado === "l" ? [b.x, b.y + h / 2] : [b.x + b.w, b.y + h / 2];
};
const caminho = (a: Bloco, z: Bloco) => {
  const dx = z.x + z.w / 2 - (a.x + a.w / 2), dy = z.y + altura(z) / 2 - (a.y + altura(a) / 2);
  const [la, lz]: Array<"t" | "b" | "l" | "r"> = Math.abs(dy) > Math.abs(dx) * 0.35 ? (dy > 0 ? ["b", "t"] : ["t", "b"]) : (dx > 0 ? ["r", "l"] : ["l", "r"]);
  const [x1, y1] = ponto(a, la), [x2, y2] = ponto(z, lz);
  return `M${x1},${y1} L${x2},${y2}`;
};
const campo = "w-full border border-[#B39865]/50 rounded px-2 py-1 text-xs bg-background";
const rotulo = "block text-[9px] font-black uppercase tracking-widest text-muted-foreground mt-2";

export default function PaxOrganogramaMontadorPage() {
  const [org, setOrg] = useState<Organograma>(carregar);
  const [sel, setSel] = useState<string | null>(null);
  const [salvoEm, setSalvoEm] = useState("");
  const arraste = useRef<{ id: string; dx: number; dy: number } | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const [servidor, setServidor] = useState<"lendo" | "pronto" | "erro">("lendo");
  const [statusSrv, setStatusSrv] = useState("Lendo do servidor...");
  const mexeu = useRef(false);
  useEffect(() => {
    let vivo = true;
    fetch(`${import.meta.env.BASE_URL}api/ceo/pax-organograma`, { headers: collabAuthHeaders(), cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json() as Promise<{ organograma: Organograma | null; versao: number | null }>; })
      .then((d) => { if (!vivo) return; if (d.organograma && !mexeu.current) { setOrg(d.organograma); setStatusSrv(`Servidor: versão ${d.versao}`); } else setStatusSrv(d.organograma ? "Servidor lido" : "Servidor: ainda sem versão salva"); setServidor("pronto"); })
      .catch(() => { if (vivo) { setServidor("erro"); setStatusSrv("ERRO ao ler do servidor. Salvando só neste navegador."); } });
    return () => { vivo = false; };
  }, []);
  useEffect(() => { try { localStorage.setItem(CHAVE, JSON.stringify(org)); setSalvoEm(new Date().toLocaleTimeString("pt-BR")); } catch { setSalvoEm("ERRO ao salvar"); } }, [org]);
  const primeira = useRef(true);
  useEffect(() => {
    if (primeira.current) { primeira.current = false; return; }
    mexeu.current = true;
    if (servidor !== "pronto") return;
    setStatusSrv("Salvando no servidor...");
    const t = setTimeout(() => {
      fetch(`${import.meta.env.BASE_URL}api/ceo/pax-organograma`, { method: "PUT", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(org) })
        .then(async (r) => { if (!r.ok) throw new Error(); const d = (await r.json()) as { versao: number }; setStatusSrv(`Salvo no servidor: versão ${d.versao} às ${new Date().toLocaleTimeString("pt-BR")}`); })
        .catch(() => setStatusSrv("ERRO ao salvar no servidor. Está salvo só neste navegador; use Exportar arquivo."));
    }, 1500);
    return () => clearTimeout(t);
  }, [org, servidor]);
  const porId = useMemo(() => new Map(org.blocos.map((b) => [b.id, b])), [org.blocos]);
  const setorDe = (id: string): Setor => org.setores.find((s) => s.id === id) ?? { id, nome: "Sem setor", cor: "#6B7280" };
  const atual = sel ? porId.get(sel) ?? null : null;
  const mudar = (id: string, p: Partial<Bloco>) => setOrg((o) => ({ ...o, blocos: o.blocos.map((b) => (b.id === id ? { ...b, ...p } : b)) }));

  const iniciar = (e: React.PointerEvent, b: Bloco) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    arraste.current = { id: b.id, dx: e.clientX - r.left - b.x, dy: e.clientY - r.top - b.y };
    setSel(b.id);
  };
  const mover = (e: React.PointerEvent) => {
    const a = arraste.current; if (!a) return;
    const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const x = Math.max(0, Math.round((e.clientX - r.left - a.dx) / GRADE) * GRADE), y = Math.max(0, Math.round((e.clientY - r.top - a.dy) / GRADE) * GRADE);
    mudar(a.id, { x, y });
  };
  const soltar = () => { arraste.current = null; };

  const novo = (tipo: Bloco["tipo"]) => {
    const id = `b${Date.now()}`;
    const bloco: Bloco = { id, tipo, x: 20, y: 20, w: tipo === "faixa" ? 700 : 230, titulo: tipo === "faixa" ? "NOVA FAIXA" : "NOVO BLOCO", subtitulo: "Descrição curta", vantagens: ["Vantagem 1", "Vantagem 2", "Vantagem 3"], setor: org.setores[0]?.id ?? "" };
    setOrg((o) => ({ ...o, blocos: [...o.blocos, bloco] })); setSel(id);
  };
  const duplicar = (b: Bloco) => { const id = `b${Date.now()}`; setOrg((o) => ({ ...o, blocos: [...o.blocos, { ...clonar(b), id, x: b.x + 30, y: b.y + 30, titulo: b.titulo + " (cópia)" }] })); setSel(id); };
  const apagar = (b: Bloco) => {
    if (!window.confirm(`Apagar o bloco "${b.titulo}" e as ligações dele? Dá para voltar com o botão DESFAZER TUDO só se você tiver exportado antes.`)) return;
    setOrg((o) => ({ ...o, blocos: o.blocos.filter((x) => x.id !== b.id), ligacoes: o.ligacoes.filter((l) => l.de !== b.id && l.para !== b.id) })); setSel(null);
  };
  const ligar = (de: string, para: string, tipo: Ligacao["tipo"]) => { if (!para || de === para) return; setOrg((o) => ({ ...o, ligacoes: [...o.ligacoes, { id: `l${Date.now()}`, de, para, tipo }] })); };
  const novoSetor = () => { const nome = window.prompt("Nome do novo setor:"); if (!nome?.trim()) return; const cor = window.prompt("Cor em formato #RRGGBB (exemplo: #1F4E79):", "#1F4E79") ?? "#1F4E79"; setOrg((o) => ({ ...o, setores: [...o.setores, { id: `s${Date.now()}`, nome: nome.trim(), cor: /^#[0-9a-fA-F]{6}$/.test(cor) ? cor : "#1F4E79" }] })); };
  const exportar = useCallback(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(org, null, 2)], { type: "application/json" })); a.download = "pax-organograma.json"; a.click(); }, [org]);
  const importar = async (f?: File) => { if (!f) return; try { const o = JSON.parse(await f.text()) as Organograma; if (!Array.isArray(o.blocos) || !Array.isArray(o.setores) || !Array.isArray(o.ligacoes)) throw new Error(); setOrg(o); setSel(null); } catch { window.alert("Arquivo inválido. Nada foi alterado."); } };
  const restaurar = () => { if (window.confirm("Voltar ao desenho inicial (o que foi definido em 16/12/2026)? O desenho atual será substituído. Exporte antes se quiser guardar.")) { setOrg(clonar(ORGANOGRAMA_INICIAL)); setSel(null); } };

  const largura = Math.max(1300, ...org.blocos.map((b) => b.x + b.w + 40)), alturaTotal = Math.max(900, ...org.blocos.map((b) => b.y + altura(b) + 60));
  const btn = "btn-3d-soft min-h-[40px] px-3 text-[10px] font-black uppercase tracking-widest";

  return (
    <div className="space-y-3" data-testid="pax-organograma-montador">
      <header className="panel-3d rounded-xl overflow-hidden"><div className="login-card-topbar px-5 py-3 flex flex-wrap items-center gap-3 justify-between">
        <div>
          <p className="text-accent text-[9px] font-black uppercase tracking-widest">ECOSSISTEMA PAX · MONTADOR</p>
          <input aria-label="Título do organograma" value={org.titulo} onChange={(e) => setOrg({ ...org, titulo: e.target.value })} className="bg-transparent text-primary font-black text-2xl w-full outline-none" style={{ fontFamily: "'EB Garamond', serif" }} />
          <p className="text-muted-foreground text-xs">Arraste os blocos. Clique num bloco para editar à direita. {statusSrv}. Cópia neste navegador {salvoEm && `(${salvoEm})`}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => novo("card")}>+ Bloco</button>
          <button type="button" className={btn} onClick={() => novo("faixa")}>+ Faixa larga</button>
          <button type="button" className={btn} onClick={novoSetor}>+ Setor</button>
          <button type="button" className={btn} onClick={exportar}>Exportar arquivo</button>
          <button type="button" className={btn} onClick={() => arquivo.current?.click()}>Importar arquivo</button>
          <button type="button" className={btn} onClick={restaurar}>Desfazer tudo</button>
          <input ref={arquivo} type="file" accept="application/json" className="hidden" onChange={(e) => { void importar(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </div></header>

      <div className="grid lg:grid-cols-[1fr_300px] gap-3 items-start">
        <div className="panel-3d rounded-xl overflow-auto max-h-[78vh]" aria-label="Quadro do organograma">
          <div className="relative bg-[#F6F3EC]" style={{ width: largura, height: alturaTotal }} onPointerDown={(e) => { if (e.target === e.currentTarget) setSel(null); }}>
            <svg className="absolute inset-0 pointer-events-none" width={largura} height={alturaTotal} aria-hidden>
              <defs><marker id="seta" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#8A6D3B" /></marker></defs>
              {org.ligacoes.map((l) => { const a = porId.get(l.de), z = porId.get(l.para); if (!a || !z) return null;
                return <path key={l.id} d={caminho(a, z)} fill="none" stroke={l.tipo === "governanca" ? "#8A6D3B" : "#1F7A6B"} strokeWidth={2} strokeDasharray={l.tipo === "integracao" ? "6 5" : undefined} markerEnd="url(#seta)" />; })}
            </svg>
            {org.blocos.map((b) => { const s = setorDe(b.setor), ativo = sel === b.id;
              return (
                <div key={b.id} role="button" tabIndex={0} aria-label={`Bloco ${b.titulo}`} data-testid={`bloco-${b.id}`}
                  onPointerDown={(e) => iniciar(e, b)} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}
                  onKeyDown={(e) => { if (e.key === "Enter") setSel(b.id); }}
                  className={`absolute rounded-lg bg-white shadow-md select-none cursor-grab active:cursor-grabbing flex flex-col overflow-hidden ${ativo ? "ring-2 ring-[#B39865]" : "border border-slate-300"}`}
                  style={{ left: b.x, top: b.y, width: b.w, height: altura(b), touchAction: "none", borderTop: `4px solid ${s.cor}` }}>
                  <div className="px-2 pt-1 text-center flex-1 min-h-0">
                    <p className="font-black text-sm leading-tight break-words" style={{ color: "#1B2A41" }}>{b.titulo}</p>
                    <p className="text-[10px] text-slate-500 leading-tight">{b.subtitulo}</p>
                    {b.tipo === "card"
                      ? <ul className="text-[10px] text-slate-700 text-left mt-1 space-y-0.5">{b.vantagens.map((v, i) => <li key={i} className="leading-tight">• {v}</li>)}</ul>
                      : <p className="text-[10px] text-slate-700 mt-1 leading-tight">{b.vantagens.join(" · ")}</p>}
                  </div>
                  <div className="text-[9px] font-black uppercase tracking-widest text-center py-1 text-white" style={{ background: s.cor }}>{s.nome}</div>
                </div>);
            })}
          </div>
        </div>

        <aside className="panel-3d rounded-xl p-3 lg:sticky lg:top-2" aria-label="Edição do bloco">
          {!atual ? (<div className="text-xs space-y-2">
            <p className="font-black uppercase tracking-widest text-[10px]">Nenhum bloco escolhido</p>
            <p className="text-muted-foreground">Clique num bloco para editar título, descrição, três vantagens e setor. Arraste para mudar de lugar.</p>
            <p className="font-black uppercase tracking-widest text-[10px] pt-2">Setores (cor da base de cada bloco)</p>
            {org.setores.map((s) => <p key={s.id} className="flex items-center gap-2"><span className="inline-block w-4 h-4 rounded" style={{ background: s.cor }} />{s.nome} <span className="text-muted-foreground">({org.blocos.filter((b) => b.setor === s.id).length})</span></p>)}
            <p className="font-black uppercase tracking-widest text-[10px] pt-2">Legenda das linhas</p>
            <p><span className="text-[#8A6D3B] font-black">━━▶</span> governança · <span className="text-[#1F7A6B] font-black">╌╌▶</span> integração</p>
          </div>) : (<div>
            <p className="font-black uppercase tracking-widest text-[10px]">Editar bloco</p>
            <label className={rotulo} htmlFor="o-t">Título</label><input id="o-t" className={campo} value={atual.titulo} onChange={(e) => mudar(atual.id, { titulo: e.target.value })} />
            <label className={rotulo} htmlFor="o-s">Descrição curta</label><input id="o-s" className={campo} value={atual.subtitulo} onChange={(e) => mudar(atual.id, { subtitulo: e.target.value })} />
            {atual.vantagens.map((v, i) => <div key={i}><label className={rotulo} htmlFor={`o-v${i}`}>Vantagem {i + 1}</label><input id={`o-v${i}`} className={campo} value={v} onChange={(e) => { const n = [...atual.vantagens] as Bloco["vantagens"]; n[i] = e.target.value; mudar(atual.id, { vantagens: n }); }} /></div>)}
            <label className={rotulo} htmlFor="o-set">Setor a que pertence</label>
            <select id="o-set" className={campo} value={atual.setor} onChange={(e) => mudar(atual.id, { setor: e.target.value })}>{org.setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select>
            <label className={rotulo} htmlFor="o-w">Largura ({atual.w})</label><input id="o-w" type="range" min={160} max={1300} step={10} value={atual.w} onChange={(e) => mudar(atual.id, { w: Number(e.target.value) })} className="w-full" />
            <p className={rotulo}>Ligações deste bloco</p>
            {org.ligacoes.filter((l) => l.de === atual.id || l.para === atual.id).map((l) => <p key={l.id} className="text-[11px] flex items-center justify-between gap-1">
              <span>{porId.get(l.de)?.titulo} → {porId.get(l.para)?.titulo} ({l.tipo === "governanca" ? "governança" : "integração"})</span>
              <button type="button" aria-label="Remover ligação" className="font-black px-2" onClick={() => setOrg((o) => ({ ...o, ligacoes: o.ligacoes.filter((x) => x.id !== l.id) }))}>x</button></p>)}
            <LigarCom atual={atual} blocos={org.blocos} ligar={ligar} />
            <div className="flex gap-2 mt-3"><button type="button" className={btn} onClick={() => duplicar(atual)}>Duplicar</button><button type="button" className={btn} onClick={() => apagar(atual)}>Apagar</button></div>
          </div>)}
        </aside>
      </div>
    </div>
  );
}

function LigarCom({ atual, blocos, ligar }: { atual: Bloco; blocos: Bloco[]; ligar: (de: string, para: string, tipo: Ligacao["tipo"]) => void }) {
  const [alvo, setAlvo] = useState(""); const [tipo, setTipo] = useState<Ligacao["tipo"]>("governanca");
  return (<div className="mt-1 space-y-1">
    <label className={rotulo} htmlFor="o-lig">Ligar este bloco a</label>
    <select id="o-lig" className={campo} value={alvo} onChange={(e) => setAlvo(e.target.value)}><option value="">Escolher bloco</option>{blocos.filter((b) => b.id !== atual.id).map((b) => <option key={b.id} value={b.id}>{b.titulo}</option>)}</select>
    <select aria-label="Tipo da linha" className={campo} value={tipo} onChange={(e) => setTipo(e.target.value as Ligacao["tipo"])}><option value="governanca">Governança (linha cheia)</option><option value="integracao">Integração (linha tracejada)</option></select>
    <button type="button" className="btn-3d-soft min-h-[36px] px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => { ligar(atual.id, alvo, tipo); setAlvo(""); }}>Criar ligação</button>
  </div>);
}
