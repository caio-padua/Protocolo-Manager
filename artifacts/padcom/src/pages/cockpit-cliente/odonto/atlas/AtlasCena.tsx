// Atlas 4D — arcada anatômica básica (original DRESTEVES) com vista Original, PAX Realista e Comparar.
// Visualizar NUNCA cobra crédito, não exige paciente nem exame. Geometria jamais é deformada.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import { PalcoBase, type VistaAlvo } from "../looper/PalcoBase";
import { PARAMS_PADRAO, normalizarLuz, type LuzParams } from "../looper/looperModelo";
import { PainelProjeto } from "./PainelProjeto";
import { IsoCena } from "./IsoCena";
import { ProjetoPecas, PARTES_TODAS, planoDaJuncao, planoDoCorte, type Partes } from "./ProjetoPecas";
import { aplicarHistorico, exemploImplanteELente, iniciarHistorico, lerProjeto, plataformaDe, quadroDe, type Historico, type ProjetoAtlas } from "./implantes";
import type { LenteMalha } from "./lenteGeometria";
import { Box3, Plane, Vector3, type Mesh, type MeshPhysicalMaterial, type Object3D } from "three";
import { Download, FileUp, RotateCcw } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { lerManifesto, lerModelo } from "./atlasCarga";
import { atualizarPax, original, pax, pintarVertices } from "./atlasMateriais";
import {
  classificarNo, criarModeloPax, espelharFdi, FDI_VALIDOS, lerModeloPax, NOME_DENTE, PARAMETROS_PADRAO, visivelNaParte,
  type EixoCorte, type ModoVista, type NoAtlas, type Parte, type ParametrosAtlas, type Tecido,
} from "./atlasModelo";

type Sync = { ouvintes: Set<(origem: string, p: number[], q: number[]) => void> };
const isMesh = (o: Object3D): o is Mesh => (o as Mesh).isMesh === true;

function SincronizaCamera({ id, sync }: { id: string; sync: Sync }) {
  const { camera, controls } = useThree();
  useEffect(() => {
    const c = controls as unknown as { addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void } | null;
    if (!c) return;
    let aplicando = false;
    const emite = () => { if (!aplicando) for (const f of sync.ouvintes) f(id, camera.position.toArray(), camera.quaternion.toArray()); };
    const ouve = (origem: string, p: number[], q: number[]) => { if (origem === id) return; aplicando = true; camera.position.fromArray(p); camera.quaternion.fromArray(q); aplicando = false; };
    sync.ouvintes.add(ouve); c.addEventListener("change", emite);
    return () => { sync.ouvintes.delete(ouve); c.removeEventListener("change", emite); };
  }, [controls, camera, id, sync]);
  return null;
}

function Modelo({ cena, modo, p, aoSelecionar, aoCaixa, proj, aoRaiz }: { cena: Object3D; modo: "original" | "pax"; p: ParametrosAtlas; aoSelecionar: (fdi: number | null) => void; aoCaixa: (b: Box3) => void; proj: ProjetoAtlas; aoRaiz: (r: Object3D) => void }) {
  const { invalidate } = useThree();
  const raiz = useMemo(() => cena.clone(true), [cena]);
  const nos = useMemo(() => {
    const lista: Array<{ mesh: Mesh; no: NoAtlas; mat: MeshPhysicalMaterial }> = [];
    raiz.traverse((o) => {
      if (!isMesh(o)) return;
      const no = classificarNo(o.name) ?? classificarNo(o.parent?.name ?? ""); if (!no) return;
      if (!o.geometry.getAttribute("normal")) o.geometry.computeVertexNormals(); // só normais; posições intocadas
      if (modo === "pax") pintarVertices(o.geometry, no.tecido, no.arcada);
      const mat = modo === "pax" ? pax(no.tecido, p.calor, p.brilho) : original(no.tecido);
      o.material = mat; lista.push({ mesh: o, no, mat });
    });
    return lista;
  }, [raiz, modo]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { aoRaiz(raiz); }, [raiz, aoRaiz]);
  const caixa = useMemo(() => { raiz.updateMatrixWorld(true); return new Box3().setFromObject(raiz); }, [raiz]);
  useEffect(() => { aoCaixa(caixa); }, [caixa, aoCaixa]);
  const plano = useMemo(() => new Plane(new Vector3(0, 0, 1), 0), []);
  useEffect(() => {
    const cortando = p.corte.eixo !== "nenhum";
    if (cortando) {
      const eixo = p.corte.eixo === "sagital" ? 0 : p.corte.eixo === "horizontal" ? 1 : 2;
      const n = new Vector3(); n.setComponent(eixo, -1); plano.normal.copy(n);
      const lo = caixa.min.getComponent(eixo), hi = caixa.max.getComponent(eixo); plano.constant = lo + (hi - lo) * p.corte.posicao;
    }
    for (const { mesh, no, mat } of nos) {
      const ehSel = no.fdi !== null && no.fdi === p.dente;
      mesh.visible = visivelNaParte(no, p.parte) && (!p.isolar || ehSel) && p.opacidade[no.tecido] > 0.001;
      let op = p.opacidade[no.tecido];
      if (no.tecido === "osso" && Object.keys(proj.implantes).length && !proj.cortarNoImplante) op = Math.min(op, 0.3); // osso translúcido: não esconde o implante
      mat.transparent = op < 1; mat.opacity = op; mat.depthWrite = op >= 1;
      const planos = cortando ? [plano] : [];
      const comImplante = no.fdi !== null && proj.implantes[no.fdi];
      if (comImplante) { const j = planoDaJuncao(no.fdi!); if (j) planos.push(j); } // raiz substituída pelo implante: some só a raiz
      const cortes = Object.entries(proj.implantes);
      if (proj.cortarNoImplante && cortes.length && !(no.tecido === "dente" && no.fdi !== null && proj.implantes[no.fdi])) { const c = planoDoCorte(Number(cortes[0]![0]), cortes[0]![1]); if (c) planos.push(c); }
      mat.clippingPlanes = planos; if (planos.length) mat.side = 2;
      mat.emissive.set(ehSel ? "#2b6fb3" : "#000000"); mat.emissiveIntensity = ehSel ? 0.35 : 0;
      if (modo === "pax") atualizarPax(mat, no.tecido, p.calor, p.brilho);
      mat.needsUpdate = true;
    }
    invalidate();
  }, [nos, p, caixa, plano, modo, invalidate, proj]);
  const clique = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const alvo = e.intersections.find((i) => { const n = classificarNo(i.object.name); return n?.tecido === "dente" && i.object.visible; });
    aoSelecionar(alvo ? classificarNo(alvo.object.name)!.fdi : null);
  };
  return <primitive object={raiz} onClick={clique} />;
}

interface PalcoProps { id: string; cena: Object3D; modo: "original" | "pax"; p: ParametrosAtlas; sync: Sync; aoSelecionar: (f: number | null) => void; aoCaixa: (b: Box3) => void; rotulo: string; testid: string; proj: ProjetoAtlas; partes: Partes; luz: LuzParams; aoLuz: (l: LuzParams) => void; aoSincronizar: () => void; vista?: VistaAlvo; aoRecentrar: () => void; aoStats: (f: number, s: LenteMalha["estatistica"] | null) => void }
function Palco(q: PalcoProps) {
  const [raiz, setRaiz] = useState<Object3D | null>(null);
  return (
    <PalcoBase id={q.id} rotulo={q.rotulo} testid={q.testid} luz={q.luz} aoLuz={q.aoLuz} aoSincronizar={q.aoSincronizar} vista={q.vista} aoRecentrar={q.aoRecentrar} refitKey={`${q.p.parte}`}
      dentroBounds={<Modelo cena={q.cena} modo={q.modo} p={q.p} aoSelecionar={q.aoSelecionar} aoCaixa={q.aoCaixa} proj={q.proj} aoRaiz={setRaiz} />}
      fora={<><SincronizaCamera id={q.id} sync={q.sync} />{raiz && <ProjetoPecas raiz={raiz} proj={q.proj} partes={q.partes} aoStats={q.aoStats} />}</>} />
  );
}

const TECIDOS: Array<[Tecido, string]> = [["dente", "Dentes"], ["gengiva", "Gengiva"], ["osso", "Osso"], ["seio", "Seios"]];
const Faixa = ({ rotulo, valor, onValor, testid }: { rotulo: string; valor: number; onValor: (n: number) => void; testid: string }) => (
  <label className="flex items-center gap-2 text-[11px] font-bold"><span className="w-20 shrink-0 uppercase">{rotulo}</span>
    <input type="range" min={0} max={1} step={0.05} value={valor} data-testid={testid} onChange={(e) => onValor(Number(e.target.value))} className="min-w-0 flex-1" /><span className="w-9 text-right tabular-nums">{Math.round(valor * 100)}%</span></label>
);
const Op = ({ ativo, onClick, children, testid }: { ativo: boolean; onClick: () => void; children: ReactNode; testid?: string }) => (
  <button type="button" data-testid={testid} aria-pressed={ativo} onClick={onClick} className={`px-2 py-1 text-[11px] uppercase ${ativo ? "bvl-active btn-3d font-black" : "btn-3d-soft"}`}>{children}</button>
);
const CHAVE = "pax-atlas-4d-v1";
const BASE_API = import.meta.env.BASE_URL.replace(/\/$/, "");
const jsonHeaders = (): Record<string, string> => ({ ...collabAuthHeaders(), "Content-Type": "application/json" });

export function AtlasCena({ altura = "56vh", controles = true, modoInicial = "pax", rotulo = "ATLAS DE REFERÊNCIA (DRESTEVES) — não é a arcada do cliente" }: { altura?: string; controles?: boolean; modoInicial?: ModoVista; rotulo?: string }) {
  const [p, setP] = useState<ParametrosAtlas>({ ...PARAMETROS_PADRAO, modo: modoInicial });
  const [cena, setCena] = useState<Object3D | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const sync = useRef<Sync>({ ouvintes: new Set() }).current;
  const caixa = useRef<Box3 | null>(null);
  const refArq = useRef<HTMLInputElement>(null);
  const muda = (x: Partial<ParametrosAtlas>) => setP((a) => ({ ...a, ...x }));
  const [hist, setHist] = useState<Historico>(() => iniciarHistorico());
  const [partes, setPartes] = useState<Partes>(PARTES_TODAS);
  const [iso, setIso] = useState(false);
  const [vista, setVista] = useState<VistaAlvo | undefined>(undefined);
  const [stats, setStats] = useState<Record<number, LenteMalha["estatistica"] | null>>({});
  const [luzA, setLuzA] = useState<LuzParams>(PARAMS_PADRAO);
  const [luzB, setLuzB] = useState<LuzParams>(PARAMS_PADRAO);
  const [msgProj, setMsgProj] = useState<string | null>(null);
  const aoStats = useMemo(() => (f: number, st: LenteMalha["estatistica"] | null) => setStats((a) => (a[f] === st ? a : { ...a, [f]: st })), []);
  const verImplanteELente = () => {
    setHist((h) => aplicarHistorico(h, exemploImplanteELente()));
    const q = quadroDe(16)!; const o = plataformaDe(16, exemploImplanteELente().implantes[16]!)!;
    muda({ dente: 16, parte: "superior" });
    setVista({ alvo: [o[0] + q.eixo[0] * 0.6, o[1] + q.eixo[1] * 0.6, o[2] + q.eixo[2] * 0.6], direcao: q.vestibular, distancia: 4.2, chave: Date.now() });
  };
  const salvarProjeto = async () => {
    try {
      const r = await fetch(`${BASE_API}/api/odonto/atlas/projetos`, { method: "POST", headers: jsonHeaders(), body: JSON.stringify({ nome: "Projeto do atlas", projeto: hist.atual, luz: luzA }) });
      if (!r.ok) throw new Error(`erro ${r.status}`); const j = (await r.json()) as { versao: number }; setMsgProj(`Projeto salvo (versão ${j.versao}).`);
    } catch (e) { setMsgProj(`Não foi possível salvar: ${(e as Error).message}`); }
  };
  const abrirProjeto = async () => {
    try {
      const r = await fetch(`${BASE_API}/api/odonto/atlas/projetos`, { headers: collabAuthHeaders() }); if (!r.ok) throw new Error(`erro ${r.status}`);
      const j = (await r.json()) as { projetos: Array<{ versao: number; payload: { projeto?: unknown; luz?: unknown } }> }; const u = j.projetos[0];
      if (!u) { setMsgProj("Nenhum projeto salvo para esta clínica e profissional."); return; }
      setHist(iniciarHistorico(lerProjeto(u.payload.projeto))); if (u.payload.luz) setLuzA(normalizarLuz(u.payload.luz)); setMsgProj(`Projeto reaberto (versão ${u.versao}).`);
    } catch (e) { setMsgProj(`Não foi possível reabrir: ${(e as Error).message}`); }
  };
  const proj = hist.atual;
  const comum = (id: "a" | "b") => ({ proj, partes, aoStats, vista, aoRecentrar: () => setVista(undefined), luz: id === "a" ? luzA : luzB, aoLuz: id === "a" ? setLuzA : setLuzB, aoSincronizar: () => (id === "a" ? setLuzB(luzA) : setLuzA(luzB)) });
  useEffect(() => {
    let vivo = true;
    lerModelo("dental-core-v2.glb").then((c) => { if (vivo) setCena(c); }).catch((e: Error) => { if (vivo) setErro(e.message); });
    lerManifesto().then((m) => { const a = m.arquivos.find((x) => x.arquivo === "dental-core-v2.glb"); if (vivo && a) setSha(a.sha256); }).catch(() => undefined);
    return () => { vivo = false; };
  }, []);
  function salvar() {
    const m = criarModeloPax(p, "PAX Atlas 4D v1", `pax-atlas-${Date.now().toString(36)}`, new Date().toISOString(), null, sha);
    const txt = JSON.stringify(m, null, 1); localStorage.setItem(CHAVE, txt);
    const url = URL.createObjectURL(new Blob([txt], { type: "application/json" })); const a = document.createElement("a");
    a.href = url; a.download = "PAX-Atlas-4D-v1.pax.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); setAviso("Modelo PAX salvo (neste navegador e em arquivo).");
  }
  function aplicarTexto(t: string) { try { setP(lerModeloPax(t).parametros); setAviso("Modelo PAX reaberto."); setErro(null); } catch (e) { setErro((e as Error).message); } }
  const comparar = p.modo === "comparar";
  const selecionar = (f: number | null) => muda({ dente: f, isolar: f === null ? false : p.isolar });
  return (
    <div className="space-y-2" data-testid="atlas-4d">
      {erro && <div role="alert" data-testid="atlas-erro" className="panel-3d-sub p-3 text-xs font-bold text-red-600">{erro}</div>}
      <div style={{ height: altura, minHeight: 260 }} className="panel-3d-sub flex gap-1 p-0" data-testid="atlas-palco">
        {!cena && !erro && <div className="flex flex-1 items-center justify-center text-xs font-bold" data-testid="atlas-carregando">Carregando o atlas anatômico…</div>}
        {cena && iso && <IsoCena cena={cena} proj={proj} fdi={p.dente} partes={partes} luz={luzA} aoLuz={setLuzA} />}
        {cena && !iso && (comparar ? (
          <>
            <div className="min-w-0 flex-1"><Palco id="a" cena={cena} modo="original" p={p} sync={sync} aoSelecionar={selecionar} aoCaixa={(b) => { caixa.current = b; }} rotulo="Original DRESTEVES" testid="atlas-vista-original" {...comum("a")} /></div>
            <div className="min-w-0 flex-1"><Palco id="b" cena={cena} modo="pax" p={p} sync={sync} aoSelecionar={selecionar} aoCaixa={() => undefined} rotulo="PAX Realista" testid="atlas-vista-pax" {...comum("b")} /></div>
          </>
        ) : <Palco id="a" cena={cena} modo={p.modo === "original" ? "original" : "pax"} p={p} sync={sync} aoSelecionar={selecionar} aoCaixa={(b) => { caixa.current = b; }} rotulo={p.modo === "original" ? "Original DRESTEVES" : "PAX Realista"} testid={p.modo === "original" ? "atlas-vista-original" : "atlas-vista-pax"} {...comum("a")} />)}
      </div>
      <p className="text-[11px] font-bold" data-testid="atlas-rotulo">{rotulo}. {p.dente ? `Dente selecionado: ${NOME_DENTE(p.dente)}.` : "Toque num dente para selecioná-lo."} Visualizar não consome créditos.</p>
      {controles && (
        <div className="panel-3d-sub space-y-2 p-3" data-testid="atlas-controles">
          <div className="flex flex-wrap items-center gap-1">
            <strong className="mr-1 text-[10px] uppercase">Vista</strong>
            {([["original", "Original"], ["pax", "PAX Realista"], ["comparar", "Comparar"]] as Array<[ModoVista, string]>).map(([m, r]) => <Op key={m} testid={`atlas-modo-${m}`} ativo={p.modo === m} onClick={() => muda({ modo: m })}>{r}</Op>)}
            <strong className="ml-3 mr-1 text-[10px] uppercase">Arcada</strong>
            {([["ambas", "Ambas"], ["superior", "Superior"], ["inferior", "Inferior"]] as Array<[Parte, string]>).map(([m, r]) => <Op key={m} testid={`atlas-parte-${m}`} ativo={p.parte === m} onClick={() => muda({ parte: m })}>{r}</Op>)}
          </div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-1 md:grid-cols-2">
            {TECIDOS.map(([t, r]) => <Faixa key={t} rotulo={r} testid={`atlas-op-${t}`} valor={p.opacidade[t]} onValor={(n) => muda({ opacidade: { ...p.opacidade, [t]: n } })} />)}
            <Faixa rotulo="Calor da cor" testid="atlas-calor" valor={p.calor} onValor={(n) => muda({ calor: n })} />
            <Faixa rotulo="Brilho" testid="atlas-brilho" valor={p.brilho} onValor={(n) => muda({ brilho: n })} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <label className="flex items-center gap-1 uppercase">Dente
              <select data-testid="atlas-dente" className="field-engraved px-1 py-1 text-xs" value={p.dente ?? ""} onChange={(e) => muda({ dente: e.target.value ? Number(e.target.value) : null, isolar: e.target.value ? p.isolar : false })}>
                <option value="">Nenhum</option>{FDI_VALIDOS.map((f) => <option key={f} value={f}>{NOME_DENTE(f)}</option>)}</select></label>
            <Op testid="atlas-espelhar" ativo={false} onClick={() => { if (p.dente) muda({ dente: espelharFdi(p.dente) }); }}>Inverter direita/esquerda</Op>
            <Op testid="atlas-isolar" ativo={p.isolar} onClick={() => muda({ isolar: p.dente !== null && !p.isolar })}>Isolar dente</Op>
            <label className="flex items-center gap-1 uppercase">Corte
              <select data-testid="atlas-corte-eixo" className="field-engraved px-1 py-1 text-xs" value={p.corte.eixo} onChange={(e) => muda({ corte: { ...p.corte, eixo: e.target.value as EixoCorte } })}>
                <option value="nenhum">Sem corte</option><option value="sagital">Sagital</option><option value="coronal">Coronal</option><option value="horizontal">Horizontal</option></select></label>
            {p.corte.eixo !== "nenhum" && <input type="range" min={0} max={1} step={0.01} value={p.corte.posicao} data-testid="atlas-corte-pos" onChange={(e) => muda({ corte: { ...p.corte, posicao: Number(e.target.value) } })} />}
          </div>
          <PainelProjeto h={hist} aoHistorico={setHist} dente={p.dente} aoDente={(f) => muda({ dente: f })} partes={partes} aoPartes={setPartes} iso={iso} aoIso={setIso} aoVer={verImplanteELente} stats={stats} bloqueio={null} persistencia={{ salvar: () => { void salvarProjeto(); }, abrir: () => { void abrirProjeto(); }, msg: msgProj }} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" data-testid="atlas-salvar" className="btn-3d flex items-center gap-1 px-3 py-1.5 text-xs" onClick={salvar}><Download size={14} />Salvar PAX Atlas 4D v1</button>
            <button type="button" data-testid="atlas-reabrir" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => { const t = localStorage.getItem(CHAVE); if (t) aplicarTexto(t); else setErro("Nenhum modelo PAX salvo neste navegador."); }}><FileUp size={14} />Reabrir último</button>
            <input ref={refArq} type="file" accept=".json,.pax.json" hidden data-testid="atlas-arquivo" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(aplicarTexto); e.target.value = ""; }} />
            <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refArq.current?.click()}><FileUp size={14} />Abrir arquivo PAX</button>
            <button type="button" data-testid="atlas-padrao" className="btn-3d-soft px-3 py-1.5 text-xs" onClick={() => setP({ ...PARAMETROS_PADRAO })}>Voltar ao padrão</button>
            <span className="text-xs font-bold" data-testid="atlas-aviso">{aviso ?? ""}</span>
          </div>
        </div>
      )}
    </div>
  );
}
