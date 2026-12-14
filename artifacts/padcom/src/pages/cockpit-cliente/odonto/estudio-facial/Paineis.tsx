// Aba "Painéis": seletor Painel 1/2/3 e, sob cada painel, três botões compactos (Conteúdo, Vistas, Opções).
import { useState, type ReactNode } from "react";
import { Maximize2, Minimize2, Upload } from "lucide-react";
import type { EspecialidadeFacial } from "@/lib/categoria-contexto";
import { Visualizador3D } from "./Visualizador3D";
import { conteudosDe, rotuloVista, VISTAS, type Conteudo, type ConfigPainel, type EstadoEstudio, type FotosPorVista, type Midia, type Vista } from "./tipos";
import type { Estudio } from "./estado";

const SELO: Record<Conteudo, { texto: string; cor: string }> = {
  vazio: { texto: "VAZIO", cor: "" },
  antes: { texto: "ANTES REAL", cor: "text-emerald-700 dark:text-emerald-300" },
  depois: { texto: "DEPOIS REAL", cor: "text-sky-700 dark:text-sky-300" },
  cenario: { texto: "SIMULAÇÃO — não é resultado", cor: "text-amber-700 dark:text-amber-300" },
  face3d: { texto: "FACE 3D", cor: "" },
  referencia: { texto: "REFERÊNCIA", cor: "" },
  exame: { texto: "EXAME — referência documental", cor: "" },
  implante: { texto: "CAMADA DE IMPLANTE — sem registro de alinhamento", cor: "text-amber-700 dark:text-amber-300" },
};

const fotosDe = (e: EstadoEstudio, c: Conteudo): FotosPorVista | null =>
  c === "antes" ? e.antes : c === "depois" ? e.depois : c === "cenario" ? e.cenario : c === "exame" ? e.exame : null;

export function MidiaVista({ m, zoom, alt }: { m: Midia; zoom: number; alt: string }) {
  return m.tipo === "video"
    ? <video src={m.url} controls className="max-h-full max-w-full" style={{ transform: `scale(${zoom})` }} data-testid="midia-video" />
    : <img src={m.url} alt={alt} className="max-h-full max-w-full object-contain" style={{ transform: `scale(${zoom})` }} data-testid="midia-imagem" />;
}

function Corpo({ cfg, est, esp, escuro, irAba }: { cfg: ConfigPainel; est: EstadoEstudio; esp: EspecialidadeFacial; escuro: boolean; irAba: (id: string) => void }) {
  const c = cfg.conteudo;
  const vazio = (txt: string, aba = "arquivos") => (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs font-bold" data-testid="painel-vazio">
      <span>{txt}</span>
      <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => irAba(aba)}><Upload size={12} />Importar</button>
    </div>
  );
  if (c === "vazio") return <div className="flex h-full items-center justify-center p-4 text-center text-xs font-bold" data-testid="painel-vazio">Painel sem conteúdo. Use o botão "Conteúdo" abaixo.</div>;
  if (c === "face3d" || c === "implante") {
    const modelo = est.modelo ?? est.demo;
    if (c === "implante" && !est.camadaImplante) return vazio("Nenhuma camada de implante importada.", "implantes");
    if (c === "face3d" && !modelo) return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs font-bold" data-testid="painel-vazio">
        <span>Nenhum modelo facial aberto.</span>
        <button type="button" className="btn-3d-soft px-3 py-1.5 text-xs" onClick={() => irAba("face3d")}>Abrir modelo de demonstração ou importar GLB, OBJ, STL</button>
      </div>);
    return (
      <>
        <Visualizador3D modelo={modelo} camadaImplante={est.camadaImplante} implante={est.implante} soImplante={c === "implante"} vista={cfg.vista} zoom={cfg.zoom} reinicio={cfg.reinicio} escuro={escuro} />
        <span className="absolute bottom-1 left-2 z-20 text-[10px] font-bold" data-testid="painel-origem">
          {c === "implante" ? `Camada: ${est.camadaImplante!.nome}` : modelo!.origem === "demonstracao" ? "MODELO DE DEMONSTRAÇÃO — não é o cliente" : `Arquivo do cliente: ${modelo!.nome}`}
          {c === "face3d" && est.camadaImplante && est.implante.modo !== "face" ? " + camada de implante sem registro de alinhamento" : ""}
        </span>
      </>
    );
  }
  if (c === "referencia") return est.referencia
    ? <div className="flex h-full items-center justify-center overflow-hidden"><MidiaVista m={est.referencia} zoom={cfg.zoom} alt="Referência" /></div>
    : vazio("Nenhuma foto ou vídeo de referência importado.");
  const grupo = fotosDe(est, c)!;
  const m = grupo[cfg.vista];
  if (!m) return vazio(`Falta ${rotuloVista(cfg.vista)} de ${SELO[c].texto.split(" —")[0].toLowerCase()}. Nada foi espelhado nem copiado de outra vista.`);
  return (
    <>
      <div className="flex h-full items-center justify-center overflow-hidden"><MidiaVista m={m} zoom={cfg.zoom} alt={`${SELO[c].texto}, ${rotuloVista(cfg.vista)}`} /></div>
      <span className="absolute bottom-1 left-2 z-20 text-[10px] font-bold" data-testid="painel-origem">
        {VISTAS.find((v) => v.id === cfg.vista)!.lado} · {m.data ? m.data.split("-").reverse().join("/") : "data não informada"} · {m.origem}
      </span>
    </>
  );
}

type Aba = "conteudo" | "vistas" | "opcoes";
export function Paineis({ e, esp, escuro, irAba }: { e: Estudio; esp: EspecialidadeFacial; escuro: boolean; irAba: (id: string) => void }) {
  const { est, setEst } = e;
  const [aberta, setAberta] = useState<{ i: number; aba: Aba } | null>(null);
  const defs = conteudosDe(esp);
  const muda = (i: number, p: Partial<ConfigPainel>) => setEst((s) => ({ ...s, paineis: s.paineis.map((c, k) => (k === i ? { ...c, ...p } : c)) }));
  const alterna = (i: number) => setEst((s) => {
    if (s.paineis[i]!.ativo && s.paineis.filter((p) => p.ativo).length === 1) return s; // sempre ao menos um painel
    return { ...s, expandido: s.expandido === i ? null : s.expandido, paineis: s.paineis.map((c, k) => (k === i ? { ...c, ativo: !c.ativo } : c)) };
  });
  const escolher = (i: number, conteudo: Conteudo) => setEst((s) => ({ // um conteúdo vive em UM painel só: nunca duplica
    ...s, paineis: s.paineis.map((c, k) => (k === i ? { ...c, conteudo } : conteudo !== "vazio" && c.conteudo === conteudo ? { ...c, conteudo: "vazio" } : c)) }));
  const vista = (i: number, v: Vista) => setEst((s) => ({ ...s, paineis: s.paineis.map((c, k) => (s.vincular || k === i ? { ...c, vista: v } : c)) }));
  const zoom = (i: number, f: (z: number) => number) => setEst((s) => ({ ...s, paineis: s.paineis.map((c, k) => (s.vincular || k === i ? { ...c, zoom: Math.min(4, Math.max(0.5, f(c.zoom))) } : c)) }));
  const recentrar = (i: number) => setEst((s) => ({ ...s, paineis: s.paineis.map((c, k) => (s.vincular || k === i ? { ...c, zoom: 1, reinicio: c.reinicio + 1 } : c)) }));
  const trocar = (de: number, para: number) => setEst((s) => ({ ...s, paineis: s.paineis.map((c, k) => k === de ? { ...c, conteudo: s.paineis[para]!.conteudo } : k === para ? { ...c, ativo: true, conteudo: s.paineis[de]!.conteudo } : c) }));
  const mover = (de: number, para: number) => setEst((s) => ({ ...s, paineis: s.paineis.map((c, k) => k === de ? { ...c, conteudo: "vazio" } : k === para ? { ...c, ativo: true, conteudo: s.paineis[de]!.conteudo } : c) }));

  const larguras = est.paineis.map((p, i) => (est.expandido !== null ? (est.expandido === i ? "1fr" : "56px") : p.ativo ? "1fr" : "minmax(70px,0.3fr)")).join(" ");
  const linha = (cls: string, f: (p: ConfigPainel, i: number) => ReactNode) => (
    <div className={`grid gap-2 ${cls}`} style={{ gridTemplateColumns: larguras }}>{est.paineis.map((p, i) => f(p, i))}</div>
  );
  const recolhido = (i: number) => est.expandido !== null && est.expandido !== i;
  const outros = (i: number) => [0, 1, 2].filter((k) => k !== i);

  return (
    <div className="space-y-2" data-testid="estudio-paineis">
      {linha("", (p, i) => (
        <button key={i} type="button" data-testid={`estudio-painel-${i + 1}`} aria-pressed={p.ativo} onClick={() => alterna(i)}
          className={`truncate px-1 py-2 text-xs uppercase tracking-wide ${p.ativo ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>Painel {i + 1}</button>
      ))}
      {linha("h-[50vh] min-h-[300px]", (p, i) => (
        <div key={i} data-testid={`estudio-area-${i + 1}`} data-ativo={p.ativo} data-conteudo={p.conteudo} data-vista={p.vista}
          className={`panel-3d-sub relative isolate min-w-0 overflow-hidden ${escuro ? "dark" : ""}`}>
          <div className="leva-fabric" aria-hidden="true" />
          {!p.ativo || recolhido(i) ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-1 text-center text-[10px] font-bold uppercase">{recolhido(i) && p.ativo ? `P${i + 1}` : `Painel ${i + 1} desligado`}</div>
          ) : (
            <>
              <div className="absolute left-2 right-2 top-1 z-20 flex items-center gap-1">
                <span className={`mr-auto truncate text-[10px] font-black uppercase tracking-wide ${SELO[p.conteudo].cor}`} data-testid={`estudio-selo-${i + 1}`}>{SELO[p.conteudo].texto}</span>
                <span className="text-[10px] font-bold">{rotuloVista(p.vista)}</span>
                <button type="button" aria-label={est.expandido === i ? "Recolher painel" : "Expandir painel"} data-testid={`estudio-expandir-${i + 1}`}
                  className="btn-3d-soft flex h-6 w-6 items-center justify-center" onClick={() => setEst((s) => ({ ...s, expandido: s.expandido === i ? null : i }))}>
                  {est.expandido === i ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
              </div>
              <div className="absolute inset-x-0 bottom-5 top-8 z-10"><div className="relative h-full"><Corpo cfg={p} est={est} esp={esp} escuro={escuro} irAba={irAba} /></div></div>
            </>
          )}
        </div>
      ))}
      {linha("", (p, i) => (
        <div key={i} className="relative" data-testid={`estudio-coluna-${i + 1}`}>
          <div className="grid grid-cols-3 gap-1">
            {([["conteudo", "Conteúdo"], ["vistas", "Vistas"], ["opcoes", "Opções"]] as const).map(([aba, rot]) => (
              <button key={aba} type="button" disabled={!p.ativo || recolhido(i)} data-testid={`estudio-${aba}-${i + 1}`} aria-expanded={aberta?.i === i && aberta.aba === aba}
                onClick={() => setAberta((a) => (a?.i === i && a.aba === aba ? null : { i, aba }))}
                className={`truncate px-1 py-1 text-[10px] font-bold uppercase disabled:opacity-40 ${aberta?.i === i && aberta.aba === aba ? "bvl-active btn-3d" : "btn-3d-soft"}`}>{rot}</button>
            ))}
          </div>
          {aberta?.i === i && p.ativo && !recolhido(i) && (
            <div className="panel-3d-sub absolute bottom-full left-0 z-30 mb-1 flex min-w-full max-w-[22rem] flex-col gap-1 p-2 shadow-xl" data-testid={`estudio-lingueta-${i + 1}`}>
              {aberta.aba === "conteudo" && defs.map((o) => (
                <button key={o.id} type="button" data-testid={`estudio-c${i + 1}-${o.id}`} aria-pressed={p.conteudo === o.id} onClick={() => escolher(i, o.id)}
                  className={`px-2 py-1 text-left text-[11px] ${p.conteudo === o.id ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{o.rotulo}</button>
              ))}
              {aberta.aba === "vistas" && (
                <>
                  {VISTAS.map((v) => (
                    <button key={v.id} type="button" data-testid={`estudio-v${i + 1}-${v.id}`} aria-pressed={p.vista === v.id} onClick={() => vista(i, v.id)}
                      className={`px-2 py-1 text-left text-[11px] ${p.vista === v.id ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{v.rotulo}</button>
                  ))}
                  <span className="text-[10px] text-muted-foreground">Em fotos, a vista só aparece se a foto foi importada; nada é espelhado.</span>
                </>
              )}
              {aberta.aba === "opcoes" && (
                <>
                  <div className="flex gap-1">
                    <button type="button" className="btn-3d-soft flex-1 px-2 py-1 text-[11px]" data-testid={`estudio-zoom-mais-${i + 1}`} onClick={() => zoom(i, (z) => z * 1.25)}>Aproximar</button>
                    <button type="button" className="btn-3d-soft flex-1 px-2 py-1 text-[11px]" data-testid={`estudio-zoom-menos-${i + 1}`} onClick={() => zoom(i, (z) => z / 1.25)}>Afastar</button>
                    <button type="button" className="btn-3d-soft flex-1 px-2 py-1 text-[11px]" data-testid={`estudio-recentrar-${i + 1}`} onClick={() => recentrar(i)}>Recentrar</button>
                  </div>
                  <span className="text-[10px] font-bold" data-testid={`estudio-zoom-valor-${i + 1}`}>Aproximação: {Math.round(p.zoom * 100)}%</span>
                  <button type="button" aria-pressed={est.vincular} data-testid="estudio-vincular" onClick={() => setEst((s) => ({ ...s, vincular: !s.vincular }))}
                    className={`px-2 py-1 text-left text-[11px] ${est.vincular ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>Vincular câmeras entre painéis: {est.vincular ? "ligado" : "desligado"}</button>
                  {outros(i).map((k) => (
                    <div key={k} className="flex gap-1">
                      <button type="button" className="btn-3d-soft flex-1 px-2 py-1 text-[11px]" data-testid={`estudio-trocar-${i + 1}-${k + 1}`} onClick={() => trocar(i, k)}>Trocar com Painel {k + 1}</button>
                      <button type="button" className="btn-3d-soft flex-1 px-2 py-1 text-[11px]" data-testid={`estudio-mover-${i + 1}-${k + 1}`} onClick={() => mover(i, k)}>Mover para Painel {k + 1}</button>
                    </div>
                  ))}
                  <span className="text-[10px] text-muted-foreground">Trocar e mover só mudam onde o conteúdo aparece; o arquivo original não é alterado nem duplicado.</span>
                </>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
