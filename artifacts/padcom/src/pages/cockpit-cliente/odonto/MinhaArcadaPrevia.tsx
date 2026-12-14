// Prévia privada do Odontograma 3D em "Minha Arcada". Roda 100% no navegador do Dr. Caio:
// o STL escolhido NÃO é enviado, copiado nem gravado. Fundo = risca de giz oficial do Paxter.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Bounds, OrbitControls } from "@react-three/drei";
import { Box3, type BufferGeometry, type Object3D, Vector3 } from "three";
import { Download, FileUp, RotateCcw } from "lucide-react";
import {
  lerGlb, lerStl, provarIdaEVolta, type Arcada, type StlLido,
} from "./arcadaPrevia";
import { baixarSalvo, gravarImportacao, listarSalvos, type ExameSalvo } from "./odontoApi";
import { importarArquivos, type ResultadoImportacao } from "./importacaoArcada";

type Selo = "verificado" | "nao_verificado";
interface Prova { rotulo: string; selo: Selo; detalhe: string }

const fmt = (n: number): string => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const lerArquivo = (f: File): Promise<ArrayBuffer> => f.arrayBuffer();

function Malha({ geometria, cor }: { geometria: BufferGeometry; cor: string }) {
  return <mesh geometry={geometria}><meshStandardMaterial color={cor} roughness={0.55} metalness={0.05} /></mesh>;
}
function CenaGlb({ cena }: { cena: Object3D }) { return <primitive object={cena} />; }

function baixarBytes(bytes: ArrayBuffer, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function MinhaArcadaPrevia({ escuro, clienteNome = "", clienteId }: { escuro: boolean; clienteNome?: string; clienteId?: number }) {
  const [salvos, setSalvos] = useState<ExameSalvo[] | null>(null);
  const [gravacao, setGravacao] = useState<string | null>(null);
  const recarregar = () => { if (clienteId) listarSalvos(clienteId).then(setSalvos).catch((e: Error) => setErro(`Não consegui ler os exames gravados: ${e.message}`)); };
  useEffect(recarregar, [clienteId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function gravar() {
    if (!clienteId || !importado) return;
    setErro(null); setGravacao("Gravando 0 de ...");
    try {
      const r = await gravarImportacao(clienteId, importado.zipOriginal, importado.itens, (f, t) => setGravacao(`Gravando ${f} de ${t}`));
      setGravacao(`Gravado: ${r.gravados} novo(s), ${r.jaExistiam} já existia(m).`);
      recarregar();
    } catch (e) { setGravacao(null); setErro(`Gravação interrompida: ${(e as Error).message}. O que já foi gravado continua salvo.`); }
  }
  async function baixarGravado(x: ExameSalvo) {
    try { baixarBytes(await baixarSalvo(x.id), x.file_name ?? x.title, "application/octet-stream"); } catch (e) { setErro((e as Error).message); }
  }
  const [importado, setImportado] = useState<ResultadoImportacao | null>(null);
  const refImp = useRef<HTMLInputElement>(null);

  async function importar(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    setErro(null);
    try {
      const r = await importarArquivos([...lista], clienteNome || "CLIENTE");
      setImportado(r);
      for (const arc of ["superior", "inferior"] as Arcada[]) {
        const papel = arc === "superior" ? "ARCADA SUPERIOR" : "ARCADA INFERIOR";
        const it = r.itens.find((i) => i.papel === papel && i.extensao === "stl");
        if (!it) continue;
        try {
          const lido = lerStl(it.bytes.slice(0));
          setStl((atual) => { atual[arc]?.geometria.dispose(); return { ...atual, [arc]: { ...lido, nome: it.nomeNovo } }; });
          setModo("stl");
        } catch (e) { setErro(`${it.nomeOriginal}: ${(e as Error).message}`); }
      }
    } catch (e) { setErro((e as Error).message); }
  }

  const [stl, setStl] = useState<Partial<Record<Arcada, StlLido & { nome: string }>>>({});
  const [glb, setGlb] = useState<{ nome: string; cena: Object3D; temCor: boolean; triangulos: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ida, setIda] = useState<Awaited<ReturnType<typeof provarIdaEVolta>> | null>(null);
  const [modo, setModo] = useState<"stl" | "glb">("stl");
  const [reinicio, setReinicio] = useState(0);
  const refSup = useRef<HTMLInputElement>(null);
  const refInf = useRef<HTMLInputElement>(null);
  const refGlb = useRef<HTMLInputElement>(null);

  const geometrias = useMemo(() => (["superior", "inferior"] as Arcada[]).flatMap((a) => stl[a] ? [stl[a]!.geometria] : []), [stl]);

  useEffect(() => () => { Object.values(stl).forEach((s) => s?.geometria.dispose()); }, [stl]);

  // Prova de exportação real: roda sempre que há STL, sem enviar nada ao servidor.
  useEffect(() => {
    let vivo = true;
    setIda(null);
    if (geometrias.length === 0) return;
    provarIdaEVolta(geometrias).then((r) => { if (vivo) setIda(r); }).catch((e: unknown) => { if (vivo) setErro(`Exportação GLB falhou: ${(e as Error).message}`); });
    return () => { vivo = false; };
  }, [geometrias]);

  async function abrirStl(arcada: Arcada, f: File | undefined) {
    if (!f) return;
    setErro(null);
    try {
      const lido = lerStl(await lerArquivo(f));
      setStl((atual) => { atual[arcada]?.geometria.dispose(); return { ...atual, [arcada]: { ...lido, nome: f.name } }; });
      setModo("stl");
    } catch (e) { setErro(`${f.name}: ${(e as Error).message}`); }
  }
  async function abrirGlb(f: File | undefined) {
    if (!f) return;
    setErro(null);
    try {
      const { cena, info } = await lerGlb(await lerArquivo(f));
      setGlb({ nome: f.name, cena, temCor: info.temCor, triangulos: info.estatistica.triangulos });
      setModo("glb");
    } catch (e) { setErro(`${f.name}: ${(e as Error).message}`); }
  }
  function baixarGlb() {
    if (!ida) return;
    const url = URL.createObjectURL(new Blob([ida.glb], { type: "model/gltf-binary" }));
    const a = document.createElement("a");
    a.href = url; a.download = "arcada-sem-acabamento.glb"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const provas: Prova[] = [];
  for (const a of ["superior", "inferior"] as Arcada[]) {
    const s = stl[a];
    provas.push(s
      ? { rotulo: `STL ${a}`, selo: "verificado", detalhe: `${s.nome}: ${fmt(s.estatistica.triangulos)} triângulos, ${s.formato}, ${fmt(s.bytes / 1024)} KB, caixa ${fmt(s.estatistica.largura)} x ${fmt(s.estatistica.profundidade)} x ${fmt(s.estatistica.altura)} (${s.estatistica.unidade})` }
      : { rotulo: `STL ${a}`, selo: "nao_verificado", detalhe: "Nenhum arquivo aberto." });
  }
  provas.push(ida
    ? { rotulo: "Exportação GLB (código portado)", selo: ida.ok ? "verificado" : "nao_verificado", detalhe: ida.ok ? `GLB gerado (${fmt(ida.glb.byteLength / 1024)} KB), reaberto e com os mesmos ${fmt(ida.obtido)} triângulos. Sem cor: o STL não traz cor.` : `Divergência: esperado ${ida.esperado}, reaberto ${ida.obtido}.` }
    : { rotulo: "Exportação GLB (código portado)", selo: "nao_verificado", detalhe: "Abra um STL para provar." });
  provas.push(glb
    ? { rotulo: "GLB aberto", selo: "verificado", detalhe: `${glb.nome}: ${fmt(glb.triangulos)} triângulos. ${glb.temCor ? "Traz cor ou textura no arquivo." : "Sem cor nem textura no arquivo: não é GLB colorido."}` }
    : { rotulo: "GLB aberto", selo: "nao_verificado", detalhe: "Nenhum GLB aberto." });
  provas.push({ rotulo: "Acabamento colorido, lentes, gengiva, implantes, IA", selo: "nao_verificado", detalhe: "Ainda não portados: dependem do restante da integração e, no caso da IA, de decisão e créditos." });

  const temModelo = modo === "glb" ? glb !== null : geometrias.length > 0;

  return (
    <div className="space-y-3" data-testid="arcada-previa">
      <div className="panel-3d-sub flex flex-wrap items-center gap-2 p-3">
        <strong className="mr-auto text-xs uppercase tracking-wide">Prévia privada — roda só neste navegador, nada é enviado</strong>
        <input ref={refSup} type="file" accept=".stl" hidden data-testid="arcada-input-superior" onChange={(e) => { void abrirStl("superior", e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={refInf} type="file" accept=".stl" hidden data-testid="arcada-input-inferior" onChange={(e) => { void abrirStl("inferior", e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={refGlb} type="file" accept=".glb" hidden data-testid="arcada-input-glb" onChange={(e) => { void abrirGlb(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={refImp} type="file" accept=".zip,.stl,.pdf" multiple hidden data-testid="arcada-input-importar" onChange={(e) => { void importar(e.target.files); e.target.value = ""; }} />
        <button type="button" data-testid="arcada-importar" className="btn-3d flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refImp.current?.click()}><FileUp size={14} />Importar ZIP ou STL</button>
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refSup.current?.click()}><FileUp size={14} />Abrir STL superior</button>
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refInf.current?.click()}><FileUp size={14} />Abrir STL inferior</button>
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refGlb.current?.click()}><FileUp size={14} />Abrir GLB</button>
        <button type="button" disabled={!ida?.ok} className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-50" onClick={baixarGlb}><Download size={14} />Baixar GLB sem acabamento</button>
      </div>

      {erro && <div role="alert" data-testid="arcada-erro" className="panel-3d-sub p-3 text-xs font-bold text-red-600">{erro}</div>}

      {importado && (
        <div className="panel-3d-sub space-y-2 p-3" data-testid="arcada-importados">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="mr-auto text-xs uppercase tracking-wide">Arquivos importados ({importado.itens.length}) — renomeados no padrão AA.MM.DD</strong>
            {importado.zipOriginal && (
              <button type="button" data-testid="arcada-baixar-zip" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs"
                onClick={() => baixarBytes(importado.zipOriginal!.bytes, importado.zipOriginal!.nome, "application/zip")}>
                <Download size={14} />Baixar o ZIP original inteiro
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {importado.itens.map((it) => (
              <li key={it.id} data-testid="arcada-item" className="concave-3d flex flex-wrap items-center gap-2 p-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-xs font-black" data-testid="arcada-nome-novo">{it.nomeNovo}</div>
                  <div className="text-[11px] text-muted-foreground" data-testid="arcada-origem">
                    Origem: {it.nomeOriginal} — dentro de {it.origem} — data do exame: {it.dataExame} ({it.fonteData})
                  </div>
                </div>
                <button type="button" className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-xs"
                  onClick={() => baixarBytes(it.bytes, it.nomeNovo, it.extensao === "pdf" ? "application/pdf" : "model/stl")}>
                  <Download size={12} />Baixar
                </button>
              </li>
            ))}
          </ul>
          {importado.ignorados.length > 0 && (
            <p className="text-[11px] text-muted-foreground">Não renomeados: {importado.ignorados.join("; ")}.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" data-testid="arcada-gravar" disabled={!clienteId || (gravacao?.startsWith("Gravando") ?? false)} className="btn-3d flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-50" onClick={() => void gravar()}>
              <Download size={14} />Gravar no prontuário deste cliente
            </button>
            {gravacao && <span className="text-xs font-bold" data-testid="arcada-gravacao">{gravacao}</span>}
          </div>
        </div>
      )}

      {salvos && salvos.length > 0 && (
        <div className="panel-3d-sub space-y-2 p-3" data-testid="arcada-salvos">
          <strong className="text-xs uppercase tracking-wide">Já gravados no prontuário ({salvos.length})</strong>
          <ul className="space-y-2">
            {salvos.map((x) => (
              <li key={x.id} data-testid="arcada-salvo" className="concave-3d flex flex-wrap items-center gap-2 p-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-xs font-black">{x.file_name ?? x.title}</div>
                  <div className="text-[11px] text-muted-foreground">{x.nome_origem ? `Origem: ${x.nome_origem}` : "Origem: envio direto"}{x.data_exame ? ` — data do exame: ${x.data_exame}` : ""}</div>
                </div>
                <button type="button" className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-xs" onClick={() => void baixarGravado(x)}><Download size={12} />Baixar</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(geometrias.length > 0 && glb) && (
        <div className="flex gap-2 text-xs" role="tablist">
          {(["stl", "glb"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={modo === m} onClick={() => setModo(m)}
              className={`btn-3d-soft px-3 py-1 ${modo === m ? "font-black" : ""}`}>{m === "stl" ? "Ver STL" : "Ver GLB aberto"}</button>
          ))}
        </div>
      )}

      <div className={`panel-3d-sub relative isolate h-[46vh] min-h-[280px] overflow-hidden ${escuro ? "dark" : ""}`} data-testid="arcada-visualizador">
        <div className="leva-fabric" aria-hidden="true" />
        {temModelo ? (
          <Canvas className="!absolute inset-0 z-10" key={`${modo}-${reinicio}`} camera={{ position: [0, 0, 120], fov: 40 }} gl={{ alpha: true, preserveDrawingBuffer: true }} style={{ background: "transparent" }}>
            <ambientLight intensity={0.9} />
            <directionalLight position={[40, 60, 80]} intensity={1.6} />
            <directionalLight position={[-40, -20, -60]} intensity={0.6} />
            <Bounds fit clip observe margin={1.3}>
              {modo === "glb" && glb ? <CenaGlb cena={glb.cena} /> : (
                <group>
                  {stl.superior && <Malha geometria={stl.superior.geometria} cor="#e7e1d2" />}
                  {stl.inferior && <Malha geometria={stl.inferior.geometria} cor="#d6d0c0" />}
                </group>
              )}
            </Bounds>
            <OrbitControls makeDefault enablePan enableZoom enableRotate />
          </Canvas>
        ) : (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center text-sm font-bold" data-testid="arcada-vazio">
            Nenhum exame aberto. Use "Abrir STL superior" ou "Abrir STL inferior" para escolher a sua própria cópia. Nenhuma arcada genérica é exibida.
          </div>
        )}
        {temModelo && (
          <button type="button" className="btn-3d-soft absolute right-2 top-2 z-20 flex items-center gap-1 px-2 py-1 text-xs" onClick={() => setReinicio((n) => n + 1)}><RotateCcw size={12} />Recentrar</button>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">Arraste para girar. Role ou pince para aproximar.</p>

      <div className="panel-3d-sub overflow-x-auto p-0" data-testid="arcada-provas">
        <table className="w-full text-left text-xs">
          <thead><tr><th className="p-2">Item</th><th className="p-2">Situação</th><th className="p-2">O que foi visto</th></tr></thead>
          <tbody>
            {provas.map((p) => (
              <tr key={p.rotulo} data-selo={p.selo} className="border-t border-border/50 align-top">
                <td className="p-2 font-bold">{p.rotulo}</td>
                <td className="p-2 font-black">{p.selo === "verificado" ? "VERIFICADO" : "NÃO VERIFICADO"}</td>
                <td className="p-2">{p.detalhe}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
