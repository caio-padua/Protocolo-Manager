// Preenchimento dos dentes da arcada: a casca do escâner é aberta por baixo; o motor DRESTEVES molda a coroa do Atlas sobre ela
// e a fecha (loadAnatomicalCrown -> coroa FECHADA). Só entram coroas da PRÓPRIA pessoa (source "own"); espelhada ou de referência
// do Atlas nunca é passada como se fosse o dente real. Nada é gravado, enviado ou cobrado.
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useThree } from "@react-three/fiber";
import type { ThreeEvent } from "@react-three/fiber";
import { BufferAttribute, Color, DoubleSide, type BufferGeometry } from "three";
import { loadAnatomicalCrown } from "@/motor-dresteves/components/odontogram/anatomical-proposal";
import { crownArchMatrix } from "@/motor-dresteves/components/odontogram/anatomical-export";
import type { JawScan } from "@/motor-dresteves/components/odontogram/real-tooth";
import { enamelColor, enamelCoordinates, pearlMaterial, toothTip } from "@/motor-dresteves/lib/enamel-finish";

export type Preenchido = { geo: BufferGeometry };
export type EstadoPreenchimento = { feitos: Map<number, Preenchido>; total: number; processados: number; recusados: number; pronto: boolean };

/** Calcula, um dente por vez (sem travar a tela), a coroa fechada de cada dente separado. Cancela ao desligar. */
export function usePreenchimento(scans: ReadonlyArray<JawScan | null>, fdis: ReadonlyArray<number>, ligado: boolean): EstadoPreenchimento {
  const [feitos, setFeitos] = useState<Map<number, Preenchido>>(new Map());
  const [processados, setProcessados] = useState(0);
  const [recusados, setRecusados] = useState(0);
  const chave = ligado ? fdis.join(",") : "";
  useEffect(() => {
    if (chave === "") { setFeitos(new Map()); setProcessados(0); setRecusados(0); return; }
    let vivo = true;
    const lista = chave.split(",").map(Number);
    const criados: BufferGeometry[] = [];
    (async () => {
      let ok = 0, nao = 0;
      for (const fdi of lista) {
        if (!vivo) return;
        const scan = scans.find((s) => s !== null && s.bodies.has(fdi)) ?? null;
        let g: BufferGeometry | null = null;
        if (scan) {
          try {
            const p = await loadAnatomicalCrown(scan, fdi);
            const m = p?.source === "own" ? crownArchMatrix(scan, fdi) : null;
            if (p && m) { g = p.geometry.clone(); g.applyMatrix4(m); if (!g.getAttribute("normal")) g.computeVertexNormals(); criados.push(g); }
          } catch { g = null; }
        }
        if (!vivo) return;
        if (g) { ok++; const geo = g; setFeitos((a) => new Map(a).set(fdi, { geo })); } else nao++;
        setProcessados(ok + nao); setRecusados(nao);
        await new Promise((r) => window.setTimeout(r, 0));
      }
    })();
    return () => { vivo = false; criados.forEach((g) => g.dispose()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave resume a lista de dentes
  }, [chave, scans[0], scans[1]]);
  const total = chave === "" ? 0 : chave.split(",").length;
  return { feitos, total, processados, recusados, pronto: total > 0 && processados >= total };
}

/** Coroa fechada com o MESMO acabamento do esmalte da casca (degradê, estrias, verniz). */
export function CoroaPreenchida({ geo, jaw, corDente, ativo, opacidade, fdi, selecionar }: { geo: BufferGeometry; jaw: "upper" | "lower"; corDente: string; ativo: boolean; opacidade: number; fdi: number; selecionar: (fdi: number) => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const cores = useMemo(() => new BufferAttribute(new Float32Array(geo.getAttribute("position").count * 3), 3), [geo]);
  useLayoutEffect(() => {
    const pos = geo.getAttribute("position").array;
    const sombra = new Color(corDente), mistura = new Color(), sinal = jaw === "upper" ? -1 : 1, pico = toothTip(pos, sinal);
    for (let i = 0; i < cores.array.length; i += 3) { enamelColor(mistura, sombra, pico - sinal * (pos[i + 2] ?? 0), 0, 0, 0, false); mistura.toArray(cores.array, i); }
    cores.needsUpdate = true; geo.setAttribute("color", cores); enamelCoordinates(geo, sinal); invalidate();
  }, [geo, cores, corDente, jaw, invalidate]);
  const translucido = opacidade < 1;
  const clique = (e: ThreeEvent<MouseEvent>) => { if (e.delta < 4) { e.stopPropagation(); selecionar(fdi); } };
  return <mesh geometry={geo} name={`matrix-preenchido-${String(fdi)}`} onClick={clique}>
    <meshPhysicalMaterial key={ativo ? "ativo" : "dente"} side={DoubleSide} color={ativo ? "#bff2ea" : "#ffffff"} vertexColors roughness={0.27} {...pearlMaterial}
      transmission={translucido ? 0 : pearlMaterial.transmission} transparent={translucido} opacity={opacidade} depthWrite={!translucido} />
  </mesh>;
}
