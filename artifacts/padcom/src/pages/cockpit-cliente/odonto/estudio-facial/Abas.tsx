// Abas do Estúdio Facial além dos Painéis. Tudo local; nada é enviado, gravado ou simulado como resultado.
import { useRef } from "react";
import { FileUp, X } from "lucide-react";
import type { EspecialidadeFacial } from "@/lib/categoria-contexto";
import { Visualizador3D } from "./Visualizador3D";
import { MidiaVista } from "./Paineis";
import { REGIOES_HOF, rotuloVista, VISTAS, type Vista } from "./tipos";
import type { ChaveFotos, Estudio } from "./estado";
import { useState } from "react";

const Aviso = ({ children, id }: { children: React.ReactNode; id?: string }) => <p className="panel-3d-sub p-2 text-[11px] font-bold" data-testid={id}>{children}</p>;

function SlotFoto({ e, chave, vista }: { e: Estudio; chave: ChaveFotos; vista: Vista }) {
  const ref = useRef<HTMLInputElement>(null);
  const m = e.est[chave][vista];
  return (
    <div className="concave-3d flex flex-col gap-1 p-2" data-testid={`slot-${chave}-${vista}`}>
      <div className="flex items-center gap-1">
        <strong className="mr-auto text-[11px] uppercase">{rotuloVista(vista)}</strong>
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden data-testid={`input-${chave}-${vista}`}
          onChange={(ev) => { void e.importarFoto(chave, vista, ev.target.files?.[0]); ev.target.value = ""; }} />
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-[11px]" onClick={() => ref.current?.click()}><FileUp size={12} />{m ? "Trocar" : "Importar foto"}</button>
        {m && <button type="button" aria-label="Remover" className="btn-3d-soft flex h-6 w-6 items-center justify-center" onClick={() => e.remover(chave, vista)}><X size={12} /></button>}
      </div>
      {m ? (
        <>
          <div className="break-words text-[11px]" data-testid={`slot-nome-${chave}-${vista}`}>{m.nome}</div>
          <label className="flex items-center gap-1 text-[11px]">Data da foto
            <input type="date" value={m.data} onChange={(ev) => e.meta(chave, vista, { data: ev.target.value })} className="rounded border border-border bg-background px-1 text-[11px]" data-testid={`data-${chave}-${vista}`} /></label>
          <label className="flex items-center gap-1 text-[11px]">Origem
            <input type="text" value={m.origem} onChange={(ev) => e.meta(chave, vista, { origem: ev.target.value })} className="min-w-0 flex-1 rounded border border-border bg-background px-1 text-[11px]" /></label>
        </>
      ) : <span className="text-[11px] text-muted-foreground">Vazio. Nada será copiado de outra vista.</span>}
    </div>
  );
}
function GrupoFotos({ e, chave, titulo, nota }: { e: Estudio; chave: ChaveFotos; titulo: string; nota: string }) {
  return (
    <section className="panel-3d-sub space-y-2 p-3" data-testid={`grupo-${chave}`}>
      <div><strong className="text-xs uppercase tracking-wide">{titulo}</strong><div className="text-[11px] text-muted-foreground">{nota}</div></div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">{VISTAS.map((v) => <SlotFoto key={v.id} e={e} chave={chave} vista={v.id} />)}</div>
    </section>
  );
}

export function Arquivos({ e, esp }: { e: Estudio; esp: EspecialidadeFacial }) {
  const refRef = useRef<HTMLInputElement>(null);
  const ref3d = useRef<HTMLInputElement>(null);
  const { est } = e;
  return (
    <div className="space-y-3" data-testid="estudio-arquivos">
      <Aviso id="estudio-local">Cada arquivo válido é guardado em armazenamento privado, só desta clínica e deste cliente; o original é preservado. Se a gravação falhar, o arquivo continua apenas na prévia e a tela avisa. O modelo de demonstração nunca é gravado.</Aviso>
      <GrupoFotos e={e} chave="antes" titulo="Antes real" nota="Três fotos padronizadas. Cada vista é importada separadamente." />
      <GrupoFotos e={e} chave="depois" titulo="Depois real" nota="Não aceita a foto do antes: cada slot é independente." />
      <GrupoFotos e={e} chave="cenario" titulo={esp === "hof" ? "Cenário visual (simulação)" : "Cenário visual"} nota="Imagem de simulação importada. Fica sempre identificada como simulação." />
      {esp === "bucomaxilo" && <GrupoFotos e={e} chave="exame" titulo="Exame importado (imagem)" nota="Referência documental. DICOM: leitor autorizado ainda não conectado (pendente)." />}
      <section className="panel-3d-sub space-y-2 p-3">
        <strong className="text-xs uppercase tracking-wide">Foto ou vídeo MP4 de referência</strong>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={refRef} type="file" accept="image/*,video/mp4" hidden data-testid="input-referencia" onChange={(ev) => { void e.importarReferencia(ev.target.files?.[0]); ev.target.value = ""; }} />
          <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refRef.current?.click()}><FileUp size={14} />Importar referência</button>
          {est.referencia && <span className="text-[11px]" data-testid="referencia-nome">{est.referencia.nome} ({est.referencia.tipo === "video" ? "vídeo MP4" : "foto"})</span>}
          {est.referencia && <button type="button" aria-label="Remover referência" className="btn-3d-soft flex h-6 w-6 items-center justify-center" onClick={() => e.remover("referencia", null)}><X size={12} /></button>}
        </div>
      </section>
      <section className="panel-3d-sub space-y-2 p-3">
        <strong className="text-xs uppercase tracking-wide">Arquivo 3D da face (GLB, OBJ ou STL)</strong>
        <div className="text-[11px] text-muted-foreground">Arquivos exportados por apps de captura (por exemplo MagiScan) entram por aqui, como arquivo.</div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={ref3d} type="file" accept=".glb,.obj,.stl" hidden data-testid="input-modelo" onChange={(ev) => { void e.importarModelo(ev.target.files?.[0], "modelo"); ev.target.value = ""; }} />
          <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => ref3d.current?.click()}><FileUp size={14} />Importar face 3D</button>
          {est.modelo && <span className="text-[11px]" data-testid="modelo-nome">{est.modelo.nome} — {est.modelo.formato}, {est.modelo.triangulos.toLocaleString("pt-BR")} triângulos</span>}
        </div>
      </section>
      <section className="panel-3d-sub p-3 text-[11px]">
        <strong className="text-xs uppercase tracking-wide">Captura pelo PaxCare</strong>
        <div className="text-muted-foreground">Etapa posterior. Não conectado nesta rodada.</div>
      </section>
      <section className="panel-3d-sub overflow-x-auto p-0" data-testid="estudio-fornecedores">
        <table className="w-full text-left text-[11px]">
          <thead><tr><th className="p-2">Fornecedor</th><th className="p-2">Função</th><th className="p-2">Situação</th></tr></thead>
          <tbody>
            {[["Perfect / YouCam", "Edição 2D"], ["KeenFace", "Reconstrução 3D"], ["Crisalix", "Solução HOF"]].map(([n, f]) => (
              <tr key={n} className="border-t border-border/50"><td className="p-2 font-bold">{n}</td><td className="p-2">{f}</td><td className="p-2 font-black">NÃO CONECTADO — sem credencial autorizada nem teste real</td></tr>
            ))}
            <tr className="border-t border-border/50"><td className="p-2 font-bold">MagiScan</td><td className="p-2">Captura 3D</td><td className="p-2 font-black">Somente por arquivo exportado (sem API)</td></tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}

export function Face3D({ e, escuro }: { e: Estudio; escuro: boolean }) {
  const { est, setEst } = e;
  const [vista, setVista] = useState<Vista>("frente");
  const [zoom, setZoom] = useState(1);
  const [reinicio, setReinicio] = useState(0);
  const modelo = est.modelo ?? est.demo;
  const aplicar = (v: Vista) => { setVista(v); if (est.vincular) setEst((s) => ({ ...s, paineis: s.paineis.map((p) => ({ ...p, vista: v })) })); };
  return (
    <div className="space-y-2" data-testid="estudio-face3d">
      <div className="panel-3d-sub flex flex-wrap items-center gap-2 p-2">
        {VISTAS.map((v) => <button key={v.id} type="button" data-testid={`face-vista-${v.id}`} aria-pressed={vista === v.id} onClick={() => aplicar(v.id)}
          className={`px-2 py-1 text-[11px] ${vista === v.id ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{v.rotulo}</button>)}
        <button type="button" className="btn-3d-soft px-2 py-1 text-[11px]" onClick={() => setZoom((z) => Math.min(4, z * 1.25))}>Aproximar</button>
        <button type="button" className="btn-3d-soft px-2 py-1 text-[11px]" onClick={() => setZoom((z) => Math.max(0.5, z / 1.25))}>Afastar</button>
        <button type="button" className="btn-3d-soft px-2 py-1 text-[11px]" onClick={() => { setZoom(1); setReinicio((n) => n + 1); }}>Recentrar</button>
        <button type="button" aria-pressed={est.vincular} data-testid="face-vincular" onClick={() => setEst((s) => ({ ...s, vincular: !s.vincular }))}
          className={`px-2 py-1 text-[11px] ${est.vincular ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>Sincronizar câmera com os painéis: {est.vincular ? "ligado" : "desligado"}</button>
        <button type="button" className="btn-3d px-2 py-1 text-[11px]" data-testid="abrir-demo" onClick={() => void e.abrirDemo()}>Abrir modelo de demonstração</button>
      </div>
      <div className={`panel-3d-sub relative isolate h-[52vh] min-h-[320px] overflow-hidden ${escuro ? "dark" : ""}`} data-testid="face-visualizador">
        <div className="leva-fabric" aria-hidden="true" />
        {modelo ? <Visualizador3D modelo={modelo} camadaImplante={est.camadaImplante} implante={est.implante} vista={vista} zoom={zoom} reinicio={reinicio} escuro={escuro} /> : (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 text-center text-xs font-bold" data-testid="face-vazio">Nenhum modelo facial aberto. Abra o modelo de demonstração ou importe um GLB, OBJ ou STL em Arquivos.</div>
        )}
        {modelo && <span className="absolute bottom-1 left-2 z-20 text-[10px] font-bold" data-testid="face-origem">{modelo.origem === "demonstracao" ? "MODELO DE DEMONSTRAÇÃO — malha pública genérica, não é anatomia do cliente" : `Arquivo do cliente: ${modelo.nome}`} · {rotuloVista(vista)}</span>}
      </div>
      {est.demo && !est.modelo && <Aviso id="face-demo-info">{est.demo.detalhe} {est.demo.triangulos} triângulos. Amostra mantida fora dos exames clínicos e não gravada.</Aviso>}
    </div>
  );
}

export function Comparacao({ e }: { e: Estudio }) {
  const [a, setA] = useState<"antes" | "cenario" | "depois">("antes");
  const [b, setB] = useState<"antes" | "cenario" | "depois">("depois");
  const [v, setV] = useState<Vista>("frente");
  const nome = { antes: "Antes real", cenario: "Cenário (simulação)", depois: "Depois real" } as const;
  const lado = (k: "antes" | "cenario" | "depois", t: string) => {
    const m = e.est[k][v];
    return (
      <div className="panel-3d-sub flex min-h-[220px] flex-col gap-1 p-2" data-testid={`comparacao-${t}`}>
        <strong className="text-[11px] uppercase">{nome[k]} · {rotuloVista(v)}</strong>
        <div className="concave-3d flex min-h-0 flex-1 items-center justify-center overflow-hidden p-1 text-center text-[11px] font-bold">
          {m ? <div className="flex h-full max-h-[40vh] w-full items-center justify-center"><MidiaVista m={m} zoom={1} alt={nome[k]} /></div> : `Sem ${nome[k].toLowerCase()} nesta vista. Importe em Arquivos.`}
        </div>
      </div>
    );
  };
  const sel = (val: string, set: (x: "antes" | "cenario" | "depois") => void, t: string) => (
    <select value={val} onChange={(ev) => set(ev.target.value as "antes")} data-testid={`comparacao-sel-${t}`} className="rounded border border-border bg-background px-1 py-1 text-[11px]">
      {(["antes", "cenario", "depois"] as const).map((k) => <option key={k} value={k}>{nome[k]}</option>)}
    </select>
  );
  return (
    <section className="space-y-2" data-testid="estudio-comparacao">
      <div className="panel-3d-sub flex flex-wrap items-center gap-2 p-2">
        <strong className="mr-auto text-xs uppercase tracking-wide">Comparação de cenários</strong>
        {sel(a, setA, "a")}<span className="text-[11px]">contra</span>{sel(b, setB, "b")}
        {VISTAS.map((x) => <button key={x.id} type="button" aria-pressed={v === x.id} onClick={() => setV(x.id)} className={`px-2 py-1 text-[11px] ${v === x.id ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{x.rotulo}</button>)}
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">{lado(a, "a")}{lado(b, "b")}</div>
    </section>
  );
}

export function SimulacaoHof({ e }: { e: Estudio }) {
  const { est, setEst } = e;
  return (
    <div className="space-y-3" data-testid="estudio-simulacao">
      <Aviso>Regiões para simulação visual. Sem dose e sem promessa de resultado. A marcação é local e não é gravada.</Aviso>
      <div className="panel-3d-sub flex flex-wrap gap-2 p-3">
        {REGIOES_HOF.map((r) => {
          const on = est.regioes.includes(r);
          return <button key={r} type="button" aria-pressed={on} data-testid={`regiao-${r}`} onClick={() => setEst((s) => ({ ...s, regioes: on ? s.regioes.filter((x) => x !== r) : [...s.regioes, r] }))}
            className={`px-3 py-1.5 text-xs ${on ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{r}</button>;
        })}
      </div>
      <p className="text-[11px] text-muted-foreground" data-testid="regioes-marcadas">{est.regioes.length ? `Regiões marcadas: ${est.regioes.join(", ")}.` : "Nenhuma região marcada."}</p>
      <Comparacao e={e} />
    </div>
  );
}

export function Implantes({ e, escuro }: { e: Estudio; escuro: boolean }) {
  const { est, setEst } = e;
  const ref = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<Vista>("frente");
  const modelo = est.modelo ?? est.demo;
  const set = (p: Partial<typeof est.implante>) => setEst((s) => ({ ...s, implante: { ...s.implante, ...p } }));
  return (
    <div className="space-y-3" data-testid="estudio-implantes">
      <Aviso>Revisão visual de camada já importada. Sem planejamento cirúrgico, sem dimensionamento e sem exportação clínica. Nenhuma posição interna é inferida de foto, vídeo ou superfície.</Aviso>
      <div className="panel-3d-sub flex flex-wrap items-center gap-2 p-2">
        <input ref={ref} type="file" accept=".glb,.obj,.stl" hidden data-testid="input-implante" onChange={(ev) => { void e.importarModelo(ev.target.files?.[0], "camadaImplante"); ev.target.value = ""; }} />
        <button type="button" className="btn-3d flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => ref.current?.click()}><FileUp size={14} />Importar malha de implante</button>
        {est.camadaImplante && <span className="text-[11px]" data-testid="implante-nome">{est.camadaImplante.nome} — {est.camadaImplante.formato}, {est.camadaImplante.triangulos.toLocaleString("pt-BR")} triângulos</span>}
        {(["ambos", "face", "implante"] as const).map((m) => <button key={m} type="button" aria-pressed={est.implante.modo === m} data-testid={`implante-modo-${m}`} onClick={() => set({ modo: m })}
          className={`px-2 py-1 text-[11px] ${est.implante.modo === m ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{m === "ambos" ? "Face e implante" : m === "face" ? "Só face" : "Só implante"}</button>)}
        <label className="flex items-center gap-1 text-[11px]">Opacidade
          <input type="range" min={10} max={100} value={Math.round(est.implante.opacidade * 100)} onChange={(ev) => set({ opacidade: Number(ev.target.value) / 100 })} data-testid="implante-opacidade" /></label>
        <label className="flex items-center gap-1 text-[11px]">Lateralidade informada
          <select value={est.implante.lateralidade} onChange={(ev) => set({ lateralidade: ev.target.value as never })} className="rounded border border-border bg-background px-1 text-[11px]">
            <option value="nao_informada">Não informada</option><option value="direita">Direita</option><option value="esquerda">Esquerda</option><option value="bilateral">Bilateral</option></select></label>
        {VISTAS.map((x) => <button key={x.id} type="button" aria-pressed={vista === x.id} onClick={() => setVista(x.id)} className={`px-2 py-1 text-[11px] ${vista === x.id ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{x.rotulo}</button>)}
      </div>
      <div className={`panel-3d-sub relative isolate h-[44vh] min-h-[280px] overflow-hidden ${escuro ? "dark" : ""}`} data-testid="implante-visualizador">
        <div className="leva-fabric" aria-hidden="true" />
        {modelo || est.camadaImplante ? <Visualizador3D modelo={modelo} camadaImplante={est.camadaImplante} implante={est.implante} vista={vista} zoom={1} reinicio={0} escuro={escuro} /> : (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 text-center text-xs font-bold">Nada para revisar. Abra uma face (aba Face 3D) e importe a malha do implante.</div>)}
        {est.camadaImplante && <span className="absolute bottom-1 left-2 z-20 text-[10px] font-black text-amber-700 dark:text-amber-300" data-testid="implante-registro">SEM REGISTRO DE ALINHAMENTO — sobreposição apenas visual, não indica posição anatômica</span>}
      </div>
      <section className="panel-3d-sub overflow-x-auto p-0">
        <table className="w-full text-left text-[11px]" data-testid="implante-camadas">
          <thead><tr><th className="p-2">Camada</th><th className="p-2">Situação</th></tr></thead>
          <tbody>
            <tr className="border-t border-border/50"><td className="p-2 font-bold">Referência documental</td><td className="p-2">{Object.keys(est.exame).length ? `${Object.keys(est.exame).length} imagem(ns) de exame importada(s)` : "Nada importado"}</td></tr>
            <tr className="border-t border-border/50"><td className="p-2 font-bold">Superfície externa</td><td className="p-2">{modelo ? `${modelo.origem === "demonstracao" ? "Modelo de demonstração" : modelo.nome}` : "Nada aberto"}</td></tr>
            <tr className="border-t border-border/50"><td className="p-2 font-bold">Dados DICOM</td><td className="p-2 font-black">PENDENTE — nenhum leitor DICOM autorizado e funcional foi reutilizado</td></tr>
            <tr className="border-t border-border/50"><td className="p-2 font-bold">Implante</td><td className="p-2">{est.camadaImplante ? `${est.camadaImplante.nome} — lateralidade ${est.implante.lateralidade.replace("_", " ")}; alinhamento: não registrado` : "Nada importado"}</td></tr>
          </tbody>
        </table>
      </section>
      <Comparacao e={e} />
    </div>
  );
}

export function Historico() {
  return (
    <div className="space-y-2" data-testid="estudio-historico">
      <Aviso>Os arquivos guardados aparecem em Painéis e Arquivos. O histórico por data e a linha do tempo clínica ainda não estão conectados.</Aviso>
    </div>
  );
}
