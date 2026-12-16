import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { ALTURA_CARD, ALTURA_FAIXA, CHAVE, GRADE, ORGANOGRAMA_INICIAL, LEGENDA_INICIAL, type Bloco, type Ligacao, type Organograma, type Setor } from "./pax-organograma-dados";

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
const ocultosDe = (o: Organograma): Set<string> => {
  const fora = new Set<string>();
  for (const raiz of o.blocos.filter((b) => b.recolhido)) {
    const fila = [raiz.id], vistos = new Set<string>([raiz.id]);
    while (fila.length) { const id = fila.shift()!; for (const l of o.ligacoes) if (l.de === id && !vistos.has(l.para)) { vistos.add(l.para); fora.add(l.para); fila.push(l.para); } }
  }
  return fora;
};
const R_CURVA = 12;
// Linha entre dois blocos: reta, "L" (horizontal e depois vertical), "L" invertido (vertical e depois horizontal) ou degrau (horizontal, vertical, horizontal).
const caminho = (a: Bloco, z: Bloco, l: Ligacao) => {
  const ca = [a.x + a.w / 2, a.y + altura(a) / 2], cz = [z.x + z.w / 2, z.y + altura(z) / 2];
  const sx = Math.sign(cz[0] - ca[0]) || 1, sy = Math.sign(cz[1] - ca[1]) || 1;
  const forma = l.forma ?? "reta";
  if (forma === "l-h") {
    const x1 = sx > 0 ? a.x + a.w : a.x, y1 = ca[1], x2 = cz[0], y2 = sy > 0 ? z.y : z.y + altura(z);
    const r = Math.max(0, Math.min(R_CURVA, Math.abs(x2 - x1), Math.abs(y2 - y1)));
    return `M${x1},${y1} H${x2 - sx * r} Q${x2},${y1} ${x2},${y1 + sy * r} V${y2}`;
  }
  if (forma === "l-v") {
    const x1 = ca[0], y1 = sy > 0 ? a.y + altura(a) : a.y, x2 = sx > 0 ? z.x : z.x + z.w, y2 = cz[1];
    const r = Math.max(0, Math.min(R_CURVA, Math.abs(x2 - x1), Math.abs(y2 - y1)));
    return `M${x1},${y1} V${y2 - sy * r} Q${x1},${y2} ${x1 + sx * r},${y2} H${x2}`;
  }
  if (forma === "degrau") {
    const x1 = sx > 0 ? a.x + a.w : a.x, x2 = sx > 0 ? z.x : z.x + z.w, y1 = ca[1], y2 = cz[1];
    const xm = x1 + (x2 - x1) * (l.dobra ?? 0.5);
    const r = Math.max(0, Math.min(R_CURVA, Math.abs(xm - x1), Math.abs(xm - x2), Math.abs(y2 - y1) / 2));
    return `M${x1},${y1} H${xm - sx * r} Q${xm},${y1} ${xm},${y1 + sy * r} V${y2 - sy * r} Q${xm},${y2} ${xm + sx * r},${y2} H${x2}`;
  }
  const dx = cz[0] - ca[0], dy = cz[1] - ca[1];
  const [la, lz]: Array<"t" | "b" | "l" | "r"> = Math.abs(dy) > Math.abs(dx) * 0.35 ? (dy > 0 ? ["b", "t"] : ["t", "b"]) : (dx > 0 ? ["r", "l"] : ["l", "r"]);
  const [x1, y1] = ponto(a, la), [x2, y2] = ponto(z, lz);
  return `M${x1},${y1} L${x2},${y2}`;
};
const corLigacao = (l: Ligacao) => l.cor ?? (l.tipo === "governanca" ? "#8A6D3B" : "#1F7A6B");
const campo = "w-full border border-[#B39865]/50 rounded px-2 py-1 text-xs bg-background";
const rotulo = "block text-[9px] font-black uppercase tracking-widest text-muted-foreground mt-2";

export default function PaxOrganogramaMontadorPage() {
  const [org, setOrg] = useState<Organograma>(carregar);
  const [sel, setSel] = useState<string | null>(null);
  const [salvoEm, setSalvoEm] = useState("");
  const [livre, setLivre] = useState(false);
  const [versoes, setVersoes] = useState<Array<{ id: number; criado_em: string; blocos: number }> | null>(null);
  const [painelVersoes, setPainelVersoes] = useState(false);
  const [antiga, setAntiga] = useState<{ versao: number; org: Organograma; salvoEm: string } | null>(null);
  const [msgVersao, setMsgVersao] = useState("");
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
    const passo = livre ? 1 : GRADE;
    const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const x = Math.max(0, Math.round((e.clientX - r.left - a.dx) / passo) * passo), y = Math.max(0, Math.round((e.clientY - r.top - a.dy) / passo) * passo);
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
  const ligar = (de: string, para: string, tipo: Ligacao["tipo"], rotulo?: string) => { if (!para || de === para) return; setOrg((o) => ({ ...o, ligacoes: [...o.ligacoes, { id: `l${Date.now()}`, de, para, tipo, ...(rotulo ? { rotulo } : {}) }] })); };
  const novoSetor = () => { const nome = window.prompt("Nome do novo setor:"); if (!nome?.trim()) return; const cor = window.prompt("Cor em formato #RRGGBB (exemplo: #1F4E79):", "#1F4E79") ?? "#1F4E79"; setOrg((o) => ({ ...o, setores: [...o.setores, { id: `s${Date.now()}`, nome: nome.trim(), cor: /^#[0-9a-fA-F]{6}$/.test(cor) ? cor : "#1F4E79" }] })); };
  const exportar = useCallback(() => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(org, null, 2)], { type: "application/json" })); a.download = "pax-organograma.json"; a.click(); }, [org]);
  const importar = async (f?: File) => { if (!f) return; try { const o = JSON.parse(await f.text()) as Organograma; if (!Array.isArray(o.blocos) || !Array.isArray(o.setores) || !Array.isArray(o.ligacoes)) throw new Error(); setOrg(o); setSel(null); } catch { window.alert("Arquivo inválido. Nada foi alterado."); } };
  const restaurar = () => { if (window.confirm("Voltar ao desenho inicial (o que foi definido em 16/12/2026)? O desenho atual será substituído. Exporte antes se quiser guardar.")) { setOrg(clonar(ORGANOGRAMA_INICIAL)); setSel(null); } };

  const abrirVersoes = () => {
    setPainelVersoes((v) => !v); setMsgVersao("Lendo versões...");
    fetch(`${import.meta.env.BASE_URL}api/ceo/pax-organograma/versoes`, { headers: collabAuthHeaders(), cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json() as Promise<{ versoes: Array<{ id: number; criado_em: string; blocos: number }> }>; })
      .then((d) => { setVersoes(d.versoes); setMsgVersao(d.versoes.length ? "" : "Ainda não há versões salvas."); })
      .catch(() => setMsgVersao("ERRO ao ler as versões."));
  };
  const verAntiga = (id: number) => {
    setMsgVersao("Lendo a versão...");
    fetch(`${import.meta.env.BASE_URL}api/ceo/pax-organograma/versoes/${id}`, { headers: collabAuthHeaders(), cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json() as Promise<{ organograma: Organograma; versao: number; salvoEm: string }>; })
      .then((d) => { setAntiga({ versao: d.versao, org: d.organograma, salvoEm: d.salvoEm }); setMsgVersao(""); })
      .catch(() => setMsgVersao("ERRO ao ler a versão."));
  };
  const restaurarAntiga = () => { if (antiga && window.confirm(`Trocar o desenho atual pela versão ${antiga.versao}? O atual continua guardado como versão anterior.`)) { setOrg(clonar(antiga.org)); setAntiga(null); setSel(null); } };
  const diff = useMemo(() => {
    if (!antiga) return null;
    const ant = new Map(antiga.org.blocos.map((b) => [b.id, b]));
    let movidos = 0, editados = 0, novos = 0;
    for (const b of org.blocos) { const o = ant.get(b.id); if (!o) { novos++; continue; } if (o.x !== b.x || o.y !== b.y || o.w !== b.w) movidos++; if (o.titulo !== b.titulo || o.subtitulo !== b.subtitulo || o.vantagens.join("|") !== b.vantagens.join("|") || o.setor !== b.setor) editados++; }
    const atuaisIds = new Set(org.blocos.map((b) => b.id));
    return { movidos, editados, novos, removidos: antiga.org.blocos.filter((b) => !atuaisIds.has(b.id)).length };
  }, [antiga, org.blocos]);
  const filho = (p: Bloco, lateral: boolean) => {
    const id = `b${Date.now()}`;
    const bloco: Bloco = { id, tipo: "card", x: lateral ? p.x + p.w + 60 : p.x + 40, y: lateral ? p.y : p.y + altura(p) + 50, w: 230, titulo: "NOVO RAMO", subtitulo: "Descrição curta", vantagens: ["Vantagem 1", "Vantagem 2", "Vantagem 3"], setor: p.setor };
    setOrg((o) => ({ ...o, blocos: [...o.blocos, bloco], ligacoes: [...o.ligacoes, { id: `l${Date.now()}`, de: p.id, para: id, tipo: "governanca", forma: lateral ? "reta" : "l-v" }] })); setSel(id);
  };
  const legenda = org.legenda ?? LEGENDA_INICIAL;
  const setLegenda = (l: NonNullable<Organograma["legenda"]>) => setOrg((o) => ({ ...o, legenda: l }));
  const [ladoALado, setLadoALado] = useState(false);
  const desenhar = (o: Organograma, vivo: boolean, fantasma: typeof antiga) => {
    const fora = ocultosDe(o), vis = o.blocos.filter((b) => !fora.has(b.id)), mapa = new Map(vis.map((b) => [b.id, b]));
    const larg = Math.max(1300, ...vis.map((b) => b.x + b.w + 40)), alt = Math.max(900, ...vis.map((b) => b.y + altura(b) + 60));
    const sufixo = vivo ? "v" : "a";
    return (
      <div className="panel-3d rounded-xl overflow-auto max-h-[78vh]" aria-label={vivo ? "Quadro do organograma" : "Quadro da versão antiga"}>
        <div className="relative bg-white" style={{ width: larg, height: alt, backgroundImage: "radial-gradient(#cbd5e1 1px, transparent 1px)", backgroundSize: "20px 20px" }} onPointerDown={(e) => { if (vivo && e.target === e.currentTarget) setSel(null); }}>
          <svg className="absolute inset-0 pointer-events-none" width={larg} height={alt} aria-hidden>
            {fantasma && vis.map((b) => { const g = fantasma.org.blocos.find((x) => x.id === b.id); if (!g || (g.x === b.x && g.y === b.y)) return null;
              return <line key={`m${b.id}`} x1={g.x + g.w / 2} y1={g.y + altura(g) / 2} x2={b.x + b.w / 2} y2={b.y + altura(b) / 2} stroke="#94A3B8" strokeWidth={1.5} strokeDasharray="3 4" />; })}
            {o.ligacoes.map((l) => { const a = mapa.get(l.de), z = mapa.get(l.para); if (!a || !z) return null;
              return (<g key={l.id} style={{ color: corLigacao(l) }}>
                <defs><marker id={`seta-${sufixo}-${l.id}`} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="currentColor" /></marker></defs>
                <path d={caminho(a, z, l)} fill="none" stroke="currentColor" strokeWidth={l.espessura ?? 2} strokeDasharray={l.tipo === "integracao" ? "6 5" : undefined} markerEnd={`url(#seta-${sufixo}-${l.id})`} />
              </g>); })}
            {o.ligacoes.map((l) => { if (!l.rotulo) return null; const a = mapa.get(l.de), z = mapa.get(l.para); if (!a || !z) return null; return <text key={`t${l.id}`} x={(a.x + a.w / 2 + z.x + z.w / 2) / 2} y={(a.y + altura(a) / 2 + z.y + altura(z) / 2) / 2 - 4} fontSize="11" textAnchor="middle" fill="#334155" stroke="#fff" strokeWidth="3" paintOrder="stroke">{l.rotulo}</text>; })}
          </svg>
          {fantasma && fantasma.org.blocos.map((g) => <div key={`g${g.id}`} className="absolute rounded-lg border-2 border-dashed border-slate-400 bg-slate-100/60 pointer-events-none text-center" style={{ left: g.x, top: g.y, width: g.w, height: altura(g) }}><p className="text-[10px] font-black text-slate-500 px-1 pt-1 leading-tight">{g.titulo}</p><p className="text-[9px] text-slate-400">versão {fantasma.versao}</p></div>)}
          {vis.map((b) => { const s = setorDe(b.setor), ativo = vivo && sel === b.id, tem = o.ligacoes.some((l) => l.de === b.id);
            return (
              <div key={b.id} role={vivo ? "button" : undefined} tabIndex={vivo ? 0 : -1} aria-label={`Bloco ${b.titulo}`} data-testid={`bloco-${sufixo}-${b.id}`}
                {...(vivo ? { onPointerDown: (e: React.PointerEvent) => iniciar(e, b), onPointerMove: mover, onPointerUp: soltar, onPointerCancel: soltar, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") setSel(b.id); } } : {})}
                className={`absolute rounded-lg bg-white shadow-md select-none flex flex-col overflow-hidden ${vivo ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"} ${ativo ? "ring-2 ring-[#B39865]" : "border border-slate-300"}`}
                style={{ left: b.x, top: b.y, width: b.w, height: altura(b), touchAction: "none", borderTop: `4px solid ${s.cor}` }}>
                <div className="px-2 pt-1 text-center flex-1 min-h-0">
                  <p className="font-black text-sm leading-tight break-words" style={{ color: "#1B2A41" }}>{b.titulo}{b.recolhido && tem ? " [+]" : ""}</p>
                  <p className="text-[10px] text-slate-500 leading-tight">{b.subtitulo}</p>
                  {b.tipo === "card"
                    ? <ul className="text-[10px] text-slate-700 text-left mt-1 space-y-0.5">{b.vantagens.map((v, i) => <li key={i} className="leading-tight">• {v}</li>)}</ul>
                    : <p className="text-[10px] text-slate-700 mt-1 leading-tight">{b.vantagens.join(" · ")}</p>}
                </div>
                <div className="text-[9px] font-black uppercase tracking-widest text-center py-1 text-white" style={{ background: s.cor }}>{s.nome}</div>
              </div>);
          })}
        </div>
      </div>);
  };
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
          <button type="button" className={btn} onClick={() => setLivre((v) => !v)}>{livre ? "Posição: livre" : "Posição: grade"}</button>
          <button type="button" className={btn} onClick={abrirVersoes}>Versões (antiga x atual)</button>
          <button type="button" className={btn} onClick={restaurar}>Desfazer tudo</button>
          <input ref={arquivo} type="file" accept="application/json" className="hidden" onChange={(e) => { void importar(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </div></header>

      {painelVersoes && (
        <div className="panel-3d rounded-xl p-3 text-xs space-y-2" aria-label="Versões do organograma">
          <p className="font-black uppercase tracking-widest text-[10px]">Versões salvas no servidor (a atual é a que você está editando)</p>
          {msgVersao && <p className="text-muted-foreground">{msgVersao}</p>}
          <div className="flex flex-wrap gap-2">
            {versoes?.map((v) => <button key={v.id} type="button" className={btn} onClick={() => verAntiga(v.id)}>Versão {v.id} · {new Date(v.criado_em).toLocaleString("pt-BR")} · {v.blocos} blocos</button>)}
          </div>
          {antiga && diff && (<div className="border border-[#B39865]/50 rounded p-2 space-y-1">
            <p><b>Comparando:</b> versão antiga {antiga.versao} (cinza tracejado) contra a atual (colorida). Blocos movidos: {diff.movidos} · editados: {diff.editados} · novos na atual: {diff.novos} · removidos da atual: {diff.removidos}.</p>
            <p className="text-muted-foreground">Uma linha cinza tracejada mostra de onde cada bloco saiu.</p>
            <div className="flex gap-2"><button type="button" className={btn} onClick={restaurarAntiga}>Usar esta versão antiga como atual</button><button type="button" className={btn} onClick={() => setLadoALado((v) => !v)}>{ladoALado ? "Ver sobreposto" : "Ver lado a lado"}</button><button type="button" className={btn} onClick={() => setAntiga(null)}>Fechar comparação</button></div>
          </div>)}
        </div>)}

      <div className="panel-3d rounded-xl px-3 py-2 text-xs flex flex-wrap items-center gap-4" aria-label="Legenda">
        <span className="font-black uppercase tracking-widest text-[10px]">Legenda</span>
        {legenda.map((l) => <span key={l.id} className="flex items-center gap-1"><svg width="34" height="8" aria-hidden><line x1="0" y1="4" x2="34" y2="4" stroke={l.tipo === "governanca" ? "#8A6D3B" : "#1F7A6B"} strokeWidth="2" strokeDasharray={l.tipo === "integracao" ? "6 5" : undefined} /></svg>{l.texto}</span>)}
      </div>

      <div className="grid lg:grid-cols-[1fr_300px] gap-3 items-start">
        {antiga && ladoALado
          ? <div className="grid md:grid-cols-2 gap-3"><div><p className="text-[10px] font-black uppercase tracking-widest mb-1">Antiga: versão {antiga.versao}</p>{desenhar(antiga.org, false, null)}</div><div><p className="text-[10px] font-black uppercase tracking-widest mb-1">Atual (editável)</p>{desenhar(org, true, null)}</div></div>
          : desenhar(org, true, antiga)}
        <aside className="panel-3d rounded-xl p-3 lg:sticky lg:top-2" aria-label="Edição do bloco">
          {!atual ? (<div className="text-xs space-y-2">
            <p className="font-black uppercase tracking-widest text-[10px]">Nenhum bloco escolhido</p>
            <p className="text-muted-foreground">Clique num bloco para editar título, descrição, três vantagens e setor. Arraste para mudar de lugar.</p>
            <p className="font-black uppercase tracking-widest text-[10px] pt-2">Setores (cor da base de cada bloco)</p>
            {org.setores.map((s) => <p key={s.id} className="flex items-center gap-2"><span className="inline-block w-4 h-4 rounded" style={{ background: s.cor }} />{s.nome} <span className="text-muted-foreground">({org.blocos.filter((b) => b.setor === s.id).length})</span></p>)}
            <p className="font-black uppercase tracking-widest text-[10px] pt-2">Legenda das linhas (editável)</p>
            {legenda.map((l) => <div key={l.id} className="flex gap-1 items-center">
              <select aria-label="Tipo da linha da legenda" className={campo + " !w-24"} value={l.tipo} onChange={(e) => setLegenda(legenda.map((x) => x.id === l.id ? { ...x, tipo: e.target.value as Ligacao["tipo"] } : x))}><option value="governanca">cheia</option><option value="integracao">tracejada</option></select>
              <input aria-label="Texto da legenda" className={campo} value={l.texto} onChange={(e) => setLegenda(legenda.map((x) => x.id === l.id ? { ...x, texto: e.target.value } : x))} />
              <button type="button" aria-label="Remover item da legenda" className="font-black px-2" onClick={() => setLegenda(legenda.filter((x) => x.id !== l.id))}>x</button></div>)}
            <button type="button" className={btn} onClick={() => setLegenda([...legenda, { id: `lg${Date.now()}`, tipo: "governanca", texto: "Novo item" }])}>+ Item da legenda</button>
          </div>) : (<div>
            <p className="font-black uppercase tracking-widest text-[10px]">Editar bloco</p>
            <label className={rotulo} htmlFor="o-t">Título</label><input id="o-t" className={campo} value={atual.titulo} onChange={(e) => mudar(atual.id, { titulo: e.target.value })} />
            <label className={rotulo} htmlFor="o-s">Descrição curta</label><input id="o-s" className={campo} value={atual.subtitulo} onChange={(e) => mudar(atual.id, { subtitulo: e.target.value })} />
            {atual.vantagens.map((v, i) => <div key={i}><label className={rotulo} htmlFor={`o-v${i}`}>Vantagem {i + 1}</label><input id={`o-v${i}`} className={campo} value={v} onChange={(e) => { const n = [...atual.vantagens] as Bloco["vantagens"]; n[i] = e.target.value; mudar(atual.id, { vantagens: n }); }} /></div>)}
            <label className={rotulo} htmlFor="o-set">Setor a que pertence</label>
            <select id="o-set" className={campo} value={atual.setor} onChange={(e) => mudar(atual.id, { setor: e.target.value })}>{org.setores.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select>
            <label className={rotulo} htmlFor="o-w">Largura ({atual.w})</label><input id="o-w" type="range" min={160} max={1300} step={10} value={atual.w} onChange={(e) => mudar(atual.id, { w: Number(e.target.value) })} className="w-full" />
            <p className={rotulo}>Ligações deste bloco</p>
            {org.ligacoes.filter((l) => l.de === atual.id || l.para === atual.id).map((l) => { const edita = (p: Partial<Ligacao>) => setOrg((o) => ({ ...o, ligacoes: o.ligacoes.map((x) => (x.id === l.id ? { ...x, ...p } : x)) }));
              return (<div key={l.id} className="text-[11px] border border-[#B39865]/40 rounded p-1 mt-1 space-y-1">
                <p className="flex items-center justify-between gap-1"><span>{porId.get(l.de)?.titulo} → {porId.get(l.para)?.titulo}</span>
                  <button type="button" aria-label="Remover ligação" className="font-black px-2" onClick={() => setOrg((o) => ({ ...o, ligacoes: o.ligacoes.filter((x) => x.id !== l.id) }))}>x</button></p>
                <div className="flex gap-1">
                  <select aria-label="Tipo da linha" className={campo} value={l.tipo} onChange={(e) => edita({ tipo: e.target.value as Ligacao["tipo"] })}><option value="governanca">cheia</option><option value="integracao">tracejada</option></select>
                  <select aria-label="Forma da linha" className={campo} value={l.forma ?? "reta"} onChange={(e) => edita({ forma: e.target.value as NonNullable<Ligacao["forma"]> })}><option value="reta">reta</option><option value="l-h">L: horizontal e desce</option><option value="l-v">L: desce e horizontal</option><option value="degrau">degrau</option></select>
                </div>
                <div className="flex gap-1 items-center"><input aria-label="Cor da linha" type="color" value={corLigacao(l)} onChange={(e) => edita({ cor: e.target.value })} className="h-7 w-10" />
                  <input aria-label="Espessura da linha" type="range" min={1} max={8} value={l.espessura ?? 2} onChange={(e) => edita({ espessura: Number(e.target.value) })} className="flex-1" />
                  <input aria-label="Texto sobre a linha" placeholder="texto" className={campo} value={l.rotulo ?? ""} onChange={(e) => edita({ rotulo: e.target.value || undefined })} /></div>
                {(l.forma ?? "reta") === "degrau" && <label className="block">Onde dobra<input type="range" min={10} max={90} value={Math.round((l.dobra ?? 0.5) * 100)} onChange={(e) => edita({ dobra: Number(e.target.value) / 100 })} className="w-full" /></label>}
              </div>); })}
            <LigarCom atual={atual} blocos={org.blocos} ligar={ligar} />
            <div className="flex flex-wrap gap-2 mt-3"><button type="button" className={btn} onClick={() => filho(atual, false)}>+ Filho (abaixo)</button><button type="button" className={btn} onClick={() => filho(atual, true)}>+ Ramo lateral</button><button type="button" className={btn} onClick={() => mudar(atual.id, { recolhido: !atual.recolhido })}>{atual.recolhido ? "Expandir ramo" : "Recolher ramo"}</button><button type="button" className={btn} onClick={() => duplicar(atual)}>Duplicar</button><button type="button" className={btn} onClick={() => apagar(atual)}>Apagar</button></div>
          </div>)}
        </aside>
      </div>
    </div>
  );
}

function LigarCom({ atual, blocos, ligar }: { atual: Bloco; blocos: Bloco[]; ligar: (de: string, para: string, tipo: Ligacao["tipo"], rotulo?: string) => void }) {
  const [alvo, setAlvo] = useState(""); const [tipo, setTipo] = useState<Ligacao["tipo"]>("governanca"); const [rotulo, setRotulo] = useState("");
  return (<div className="mt-1 space-y-1">
    <label className={rotulo} htmlFor="o-lig">Ligar este bloco a</label>
    <select id="o-lig" className={campo} value={alvo} onChange={(e) => setAlvo(e.target.value)}><option value="">Escolher bloco</option>{blocos.filter((b) => b.id !== atual.id).map((b) => <option key={b.id} value={b.id}>{b.titulo}</option>)}</select>
    <select aria-label="Tipo da linha" className={campo} value={tipo} onChange={(e) => setTipo(e.target.value as Ligacao["tipo"])}><option value="governanca">Governança (linha cheia)</option><option value="integracao">Integração (linha tracejada)</option></select>
    <input aria-label="Texto sobre a linha (opcional)" placeholder="Texto sobre a linha (opcional)" className={campo} value={rotulo} onChange={(e) => setRotulo(e.target.value)} />
    <button type="button" className="btn-3d-soft min-h-[36px] px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => { ligar(atual.id, alvo, tipo, rotulo.trim() || undefined); setAlvo(""); setRotulo(""); }}>Criar ligação</button>
  </div>);
}
