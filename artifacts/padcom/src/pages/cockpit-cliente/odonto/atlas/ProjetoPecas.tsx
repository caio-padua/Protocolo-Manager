// Atlas 4D — peças reais do projeto dentro da cena: implante (corpo, conexão, parafuso, pilar), pino intrarradicular e lente individual.
// Posição proposta no atlas é referência, não medida cirúrgica. O atlas original e o STL do cliente nunca são alterados.
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, DoubleSide, LineSegments, LineBasicMaterial, Matrix4, Plane, Vector3, type Mesh, type Object3D } from "three";
import { colarDeEmergencia, corpoDoImplante, subperiosteo } from "./implanteGeometria";
import { gerarLente, type LenteMalha } from "./lenteGeometria";
import {
  baseDoQuadro, eixoDoImplante, MATERIAIS_IMPLANTE, MATERIAIS_PINO, plataformaDe, PLATAFORMA_ABAIXO_DA_JUNCAO_MM, quadroDe, TIPOS_IMPLANTE, UNIDADE_MM,
  type ImplanteColocado, type LenteParams, type PinoColocado, type ProjetoAtlas, type V3,
} from "./implantes";

export interface Partes { corpo: boolean; conexao: boolean; parafuso: boolean; pilar: boolean; coroa: boolean }
export const PARTES_TODAS: Partes = { corpo: true, conexao: true, parafuso: true, pilar: true, coroa: true };
export const NOMES_PARTES: ReadonlyArray<[keyof Partes, string]> = [["corpo", "Corpo"], ["conexao", "Conexão"], ["parafuso", "Parafuso"], ["pilar", "Pilar"], ["coroa", "Coroa"]];

export interface MalhaDente { pos: Float32Array; idx: Uint32Array }
/** Malha do dente em coordenadas do atlas (aplica a matriz do nó). Só leitura. */
export function malhaDoDente(raiz: Object3D, fdi: number): MalhaDente | null {
  let achada: Mesh | null = null; raiz.updateMatrixWorld(true);
  raiz.traverse((o) => { if (!achada && (o as Mesh).isMesh && o.name === `tooth-${fdi}`) achada = o as Mesh; });
  const m = achada as Mesh | null; if (!m) return null; const g = m.geometry; const a = g.getAttribute("position"); const ix = g.getIndex(); if (!ix) return null;
  const v = new Vector3(), pos = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z; }
  return { pos, idx: Uint32Array.from(ix.array as ArrayLike<number>) };
}
const vec = (a: V3): Vector3 => new Vector3(a[0], a[1], a[2]);
/** Matriz que leva (0,1,0) ao eixo dado, com x o mais próximo do mesial. */
export function matrizDe(origem: V3, y: V3, mesial: V3): Matrix4 {
  const Y = vec(y).normalize(); const X = vec(mesial).sub(Y.clone().multiplyScalar(vec(mesial).dot(Y))).normalize(); const Z = new Vector3().crossVectors(X, Y);
  return new Matrix4().makeBasis(X, Y, Z).setPosition(vec(origem));
}
/** Matriz atlas → local em milímetros (origem e eixos da peça). */
export const paraLocalMm = (origem: V3, y: V3, mesial: V3): Matrix4 => new Matrix4().makeScale(1 / UNIDADE_MM, 1 / UNIDADE_MM, 1 / UNIDADE_MM).multiply(matrizDe(origem, y, mesial).invert());
export function geometriaDe(m: MalhaDente, M?: Matrix4): BufferGeometry {
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(m.pos.slice(), 3)); g.setIndex(new BufferAttribute(m.idx, 1)); if (M) g.applyMatrix4(M); g.computeVertexNormals(); return g;
}
/** Plano que mantém a coroa (lado do eixo) a partir da junção; remove a raiz. */
export const planoDaJuncao = (fdi: number): Plane | null => { const q = quadroDe(fdi); if (!q) return null; const n = vec(q.eixo); return new Plane(n, -n.dot(vec(q.origem))); };
/** Plano do corte vestibular no implante: mantém o lado lingual, abrindo a face do osso em torno da peça. */
export function planoDoCorte(fdi: number, i: ImplanteColocado): Plane | null {
  const q = quadroDe(fdi), p = plataformaDe(fdi, i); if (!q || !p) return null; const n = vec(q.vestibular).multiplyScalar(-1); return new Plane(n, -n.dot(vec(p)));
}

function materialMetal(id: string): { color: string; metalness: number; roughness: number } {
  const m = MATERIAIS_IMPLANTE.find((x) => x.id === id) ?? MATERIAIS_IMPLANTE[1]!; return { color: m.cor, metalness: m.metal ? 0.92 : 0, roughness: m.metal ? 0.26 : 0.2 };
}
/** Peças do implante em milímetros, plataforma em Y=0, eixo em +Y. */
export function ImplanteLocal({ fdi, i, partes }: { fdi: number; i: ImplanteColocado; partes: Partes }) {
  const tipo = TIPOS_IMPLANTE.find((t) => t.id === i.tipo) ?? TIPOS_IMPLANTE[0]!;
  const corpo = useMemo(() => (tipo.forma === "subperiosteo" ? subperiosteo() : corpoDoImplante(tipo.forma, i.diametroMm, i.comprimentoMm, 0)), [tipo.forma, i.diametroMm, i.comprimentoMm]);
  const junta = PLATAFORMA_ABAIXO_DA_JUNCAO_MM + i.profundidadeMm + i.ajuste.yMm; const alturaPilar = Math.max(1, junta + i.assentoMm);
  const colar = useMemo(() => colarDeEmergencia(i.diametroMm * 0.46, alturaPilar, [i.diametroMm * 0.74, i.diametroMm * 0.68]), [i.diametroMm, alturaPilar]);
  useEffect(() => () => { corpo.dispose(); colar.dispose(); }, [corpo, colar]);
  const mat = materialMetal(i.material); void fdi;
  return (
    <group name={`implante-${fdi}`}>
      {partes.corpo && <mesh name="implante-corpo" geometry={corpo}><meshPhysicalMaterial {...mat} clearcoat={0.5} /></mesh>}
      {partes.pilar && <mesh name="implante-pilar" geometry={colar}><meshPhysicalMaterial color="#d9c9a8" roughness={0.3} clearcoat={0.9} /></mesh>}
      {partes.conexao && <mesh name="implante-conexao" position={[0, alturaPilar / 2, 0]}><cylinderGeometry args={[i.diametroMm * 0.3, i.diametroMm * 0.4, alturaPilar, 48]} /><meshPhysicalMaterial {...mat} /></mesh>}
      {partes.parafuso && <group name="implante-parafuso"><mesh position={[0, alturaPilar - 0.2, 0]}><cylinderGeometry args={[0.42, 0.42, 1.8, 32]} /><meshPhysicalMaterial {...mat} /></mesh><mesh position={[0, alturaPilar + 0.7, 0]}><cylinderGeometry args={[0.65, 0.65, 0.35, 6]} /><meshPhysicalMaterial {...mat} roughness={0.16} /></mesh></group>}
    </group>
  );
}
/** Implante no atlas: posiciona o conjunto local sobre a plataforma, no eixo ajustado. */
export function ImplanteNoAtlas({ fdi, i, partes }: { fdi: number; i: ImplanteColocado; partes: Partes }) {
  const q = quadroDe(fdi), p = plataformaDe(fdi, i), e = eixoDoImplante(fdi, i); if (!q || !p || !e) return null;
  const m = matrizDe(p, e, q.mesial); const s = UNIDADE_MM;
  return <group matrixAutoUpdate={false} matrix={m.clone().scale(new Vector3(s, s, s))} ref={(g) => { if (g) { g.matrixAutoUpdate = false; g.matrix.copy(m).scale(new Vector3(s, s, s)); g.matrixWorldNeedsUpdate = true; } }}><ImplanteLocal fdi={fdi} i={i} partes={partes} /></group>;
}
export function PinoNoAtlas({ fdi, pino }: { fdi: number; pino: PinoColocado }) {
  const q = quadroDe(fdi); if (!q) return null; const cor = MATERIAIS_PINO.find((m) => m.id === pino.material)?.cor ?? "#e8e2cf";
  const y: V3 = [-q.eixo[0], -q.eixo[1], -q.eixo[2]]; const M = matrizDe(q.origem, y, q.mesial); const s = UNIDADE_MM;
  return <group ref={(g) => { if (g) { g.matrixAutoUpdate = false; g.matrix.copy(M).scale(new Vector3(s, s, s)); g.matrixWorldNeedsUpdate = true; } }}><mesh name={`pino-${fdi}`} position={[0, pino.comprimentoMm / 2, 0]}><cylinderGeometry args={[pino.diametroMm / 2, pino.diametroMm / 2 * 0.8, pino.comprimentoMm, 24]} /><meshPhysicalMaterial color={cor} roughness={0.4} emissive="#222" emissiveIntensity={0.15} /></mesh></group>;
}

/** Lente individual: malha derivada do dente. Em COMPARAR, metade da lente é cortada no plano mesial-distal (mesmo ângulo de câmera). */
export function LenteMesh({ dente, fdi, p, M, aoStats }: { dente: MalhaDente; fdi: number; p: LenteParams; M?: Matrix4; aoStats?: (fdi: number, s: LenteMalha["estatistica"] | null) => void }) {
  const q = quadroDe(fdi);
  const chave = JSON.stringify([p.margemMm, p.curvaMargem, p.espCervicalMm, p.espMediaMm, p.espIncisalMm, p.mapa]);
  const lente = useMemo(() => (q ? gerarLente(dente.pos, dente.idx, { origem: q.origem, eixo: q.eixo, mesial: q.mesial, vestibular: q.vestibular }, p) : null), [dente, fdi, chave]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { aoStats?.(fdi, lente?.estatistica ?? null); }, [lente, fdi, aoStats]);
  const geo = useMemo(() => {
    if (!lente) return null; const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(lente.posicoes, 3)); g.setAttribute("color", new BufferAttribute(lente.cores, 3)); g.setIndex(new BufferAttribute(lente.indices, 1)); if (M) g.applyMatrix4(M); g.computeVertexNormals(); return g;
  }, [lente, M]);
  const linhas = useMemo(() => {
    if (!lente || lente.contorno.length === 0) return null; const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(lente.contorno, 3)); if (M) g.applyMatrix4(M);
    return new LineSegments(g, new LineBasicMaterial({ color: "#0b6bcb", depthTest: true })); }, [lente, M]);
  const plano = useMemo(() => { if (!q || p.modo !== "comparar") return null; const n = vec(q.mesial); const pl = new Plane(n, -n.dot(vec(q.origem))); if (M) pl.applyMatrix4(M); return pl; }, [q, p.modo, M]);
  useEffect(() => () => { geo?.dispose(); linhas?.geometry.dispose(); }, [geo, linhas]);
  if (!geo || p.modo === "sem") return null;
  return (
    <group name={`lente-${fdi}`}>
      <mesh geometry={geo} renderOrder={2}><meshPhysicalMaterial vertexColors transparent opacity={1 - 0.5 * p.translucidez} roughness={0.12} clearcoat={1} clearcoatRoughness={0.05} side={DoubleSide} clippingPlanes={plano ? [plano] : []} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} /></mesh>
      {p.contorno && linhas && <primitive object={linhas} />}
    </group>
  );
}

/** Tudo que o projeto põe na cena do atlas. */
export function ProjetoPecas({ raiz, proj, partes, aoStats }: { raiz: Object3D; proj: ProjetoAtlas; partes: Partes; aoStats?: (fdi: number, s: LenteMalha["estatistica"] | null) => void }) {
  const lentes = Object.entries(proj.lentes).filter(([, l]) => l.modo !== "sem");
  const dentes = useMemo(() => { const m: Record<number, MalhaDente> = {}; for (const [k] of lentes) { const d = malhaDoDente(raiz, Number(k)); if (d) m[Number(k)] = d; } return m; }, [raiz, lentes.map(([k]) => k).join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group name="projeto-pecas">
      {Object.entries(proj.implantes).map(([k, i]) => <ImplanteNoAtlas key={`i${k}`} fdi={Number(k)} i={i} partes={partes} />)}
      {Object.entries(proj.pinos).map(([k, p]) => <PinoNoAtlas key={`p${k}`} fdi={Number(k)} pino={p} />)}
      {lentes.map(([k, l]) => (dentes[Number(k)] ? <LenteMesh key={`l${k}`} dente={dentes[Number(k)]!} fdi={Number(k)} p={l} aoStats={aoStats} /> : null))}
    </group>
  );
}
export { baseDoQuadro };
