import { buccolingual } from "@/motor-dresteves/lib/arch-teeth";
import { closeMoldedCrown } from "@/motor-dresteves/lib/basal-cap";
import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import type { Object3D } from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { enamelCoordinates, paintLocalTooth } from "@/motor-dresteves/lib/enamel-finish";
import {
  distanceIndex,
  robustExtent,
  moldToScan,
  rimDistances,
  seamToRoot,
  surfaceRoughness,
} from "@/motor-dresteves/lib/tooth-fill";
import { smoothAtlasSurface } from "@/motor-dresteves/lib/scan-surface-finish";
import type { MoldWindow } from "@/motor-dresteves/lib/tooth-fill";
import { toothPose } from "./anatomy-assets";
import { isMesh } from "./anatomy-materials";

export { CERVICAL_TONE } from "@/motor-dresteves/lib/enamel-finish";

export type Built = {
  crown: BufferGeometry;
  root: BufferGeometry | null;
  canal: BufferGeometry | null;
};

/** One molded tooth per finished scan surface: later clicks reuse it at once. */
const builtCache = new WeakMap<BufferGeometry, Built | null>();

type Soup = { positions: Array<number>; index: Array<number> };

function append(
  node: Object3D,
  soup: Soup,
  keep: (a: Vector3, b: Vector3, c: Vector3) => boolean,
): void {
  if (!isMesh(node)) {
    return;
  }
  const pos = node.geometry.getAttribute("position");
  const idx = node.geometry.getIndex();
  const tri = idx === null ? pos.count / 3 : idx.count / 3;
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  for (let t = 0; t < tri; t += 1) {
    corners.forEach((corner, k): void => {
      const vertex = idx === null ? t * 3 + k : idx.getX(t * 3 + k);
      corner.fromBufferAttribute(pos, vertex).applyMatrix4(node.matrixWorld);
    });
    const [a, b, c] = corners;
    if (a === undefined || b === undefined || c === undefined || !keep(a, b, c)) {
      continue;
    }
    for (const corner of corners) {
      soup.index.push(soup.positions.length / 3);
      soup.positions.push(corner.x, corner.y, corner.z);
    }
  }
}

function nameOf(node: Object3D): string {
  return node.name === "" ? (node.parent?.name ?? "") : node.name;
}

function adjacency(geometry: BufferGeometry): Array<Set<number>> {
  const count = geometry.getAttribute("position").count;
  const out = Array.from({ length: count }, (): Set<number> => new Set<number>());
  const index = geometry.getIndex();
  if (index === null) {
    return out;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    out[a]?.add(b);
    out[a]?.add(c);
    out[b]?.add(a);
    out[b]?.add(c);
    out[c]?.add(a);
    out[c]?.add(b);
  }
  return out;
}

function welded(soup: Soup, map: (p: Vector3) => void): BufferGeometry | null {
  if (soup.positions.length < 9) {
    return null;
  }
  const raw = new BufferGeometry();
  const p = new Vector3();
  const out = new Float32Array(soup.positions.length);
  for (let i = 0; i < soup.positions.length; i += 3) {
    p.set(soup.positions[i] ?? 0, soup.positions[i + 1] ?? 0, soup.positions[i + 2] ?? 0);
    map(p);
    out[i] = p.x;
    out[i + 1] = p.y;
    out[i + 2] = p.z;
  }
  raw.setAttribute("position", new BufferAttribute(out, 3));
  raw.setIndex(soup.index);
  const geometry = mergeVertices(raw, 1e-4);
  raw.dispose();
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Builds the whole tooth from the same-FDI atlas: crown outer enamel molded onto the patient's
 * scanned crown, root and canals continuing from the same cemento-enamel junction (no seam).
 * Tooth frame: x mesiodistal, y buccal, z towards the biting surface, margin at z = 0.
 * @param scene - Atlas tooth scene.
 * @param tooth - FDI number.
 * @param scanGeometry - Finished scan crown surface, or null to keep the catalog morphology.
 * @param crownHeight - Scanned crown height in mm.
 * @param window - Mesiodistal window of scan points that may shape the crown.
 * @returns Crown, root and canal geometries, or null when the atlas has no enamel.
 */
export function buildAtlasTooth(
  scene: Object3D,
  tooth: number,
  scanGeometry: BufferGeometry | null,
  crownHeight: number,
  window: MoldWindow,
): Built | null {
  const object = scene.clone(true);
  object.applyMatrix4(toothPose(tooth));
  object.updateMatrixWorld(true);
  let hasRadicular = false;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  const v = new Vector3();
  object.traverse((node): void => {
    if (!isMesh(node)) {
      return;
    }
    const name = nameOf(node);
    if (name.startsWith("dentin-radicular")) {
      hasRadicular = true;
    }
    if (!name.startsWith("enamel")) {
      return;
    }
    const pos = node.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minZ = Math.min(minZ, v.z);
      maxZ = Math.max(maxZ, v.z);
    }
  });
  if (!Number.isFinite(minY) || maxY - minY < 1e-6) {
    return null;
  }
  const cej = minY;
  const atlasHeight = maxY - minY;
  const acx = (minX + maxX) / 2;
  const acz = (minZ + maxZ) / 2;
  // Ponto interno da coroa: separa a superfície externa do esmalte da interna (lado da dentina).
  const inner = new Vector3(acx, cej + atlasHeight * 0.3, acz);

  const scanPos = scanGeometry?.getAttribute("position").array ?? [];
  const [x0, x1] = scanGeometry === null ? [window.minX, window.maxX] : robustExtent(scanPos, 0);
  // Vestíbulo-lingual pelo terço médio da coroa: restos de gengiva no colo não deslocam o dente.
  const middle: Array<number> = [];
  for (let i = 0; i < scanPos.length; i += 3) {
    const z = scanPos[i + 2] ?? 0;
    if (z > crownHeight * 0.25 && z < crownHeight * 0.75) {
      middle.push(scanPos[i] ?? 0, scanPos[i + 1] ?? 0, z);
    }
  }
  const [y0, y1] = scanGeometry === null
    ? [-buccolingual(tooth) / 2, buccolingual(tooth) / 2]
    : robustExtent(middle.length >= 30 ? middle : Array.from(scanPos), 1, 0.04, 0.96);
  const sx = (Math.min(x1, window.maxX) - Math.max(x0, window.minX)) / Math.max(maxX - minX, 1e-6);
  const sy = (y1 - y0) / Math.max(maxZ - minZ, 1e-6);
  const sz = crownHeight / atlasHeight;
  const cx = (Math.min(x1, window.maxX) + Math.max(x0, window.minX)) / 2;
  const cy = (y0 + y1) / 2;
  // Atlas: coroa em +Y, vestibular em +Z, x = coroa × vestibular; referencial do dente: x = vestibular × coroa.
  const toFrame = (p: Vector3): void => {
    p.set(cx - (p.x - acx) * sx, cy + (p.z - acz) * sy, (p.y - cej) * sz);
  };

  const crownSoup: Soup = { positions: [], index: [] };
  const rootSoup: Soup = { positions: [], index: [] };
  const canalSoup: Soup = { positions: [], index: [] };
  const edgeA = new Vector3();
  const edgeB = new Vector3();
  // A raiz sobe por dentro da coroa: nos anteriores a junção é curva e mais alta nas faces proximais.
  const rootTop = cej + atlasHeight * 0.45;
  // Face interna do esmalte assenta sobre a dentina coronária; a externa fica afastada dela.
  const dentin: Array<number> = [];
  object.traverse((node): void => {
    if (!isMesh(node) || !nameOf(node).startsWith("dentin-coronal")) {
      return;
    }
    const pos = node.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      dentin.push(v.x, v.y, v.z);
    }
  });
  const nearDentin = distanceIndex(dentin, atlasHeight * 0.1);
  const outerThreshold = atlasHeight * 0.05;
  object.traverse((node): void => {
    const name = nameOf(node);
    if (name.startsWith("enamel")) {
      append(node, crownSoup, (a, b, c): boolean => {
        const normal = edgeA.subVectors(b, a).cross(edgeB.subVectors(c, a));
        const mid = new Vector3().add(a).add(b).add(c).divideScalar(3);
        if (dentin.length > 0 && nearDentin([mid.x, mid.y, mid.z]) > outerThreshold) {
          return true;
        }
        return normal.dot(mid.sub(inner)) > 0;
      });
    } else if (scanGeometry !== null && (hasRadicular ? name.startsWith("dentin-radicular") : name.startsWith("cementum"))) {
      append(node, rootSoup, (a, b, c): boolean => Math.min(a.y, b.y, c.y) < rootTop);
    } else if (scanGeometry !== null && (name.startsWith("pulp") || name.startsWith("canal"))) {
      append(node, canalSoup, (): true => true);
    }
  });

  const crown = welded(crownSoup, toFrame);
  if (crown === null) {
    return null;
  }
  if (scanGeometry === null) {
    // A standalone proposal has no root seam to fit. Keep the GLB enamel
    // intact, including the delicate proximal walls of the lower incisors.
    paintLocalTooth(crown, crownHeight);
    const reference = closeMoldedCrown(crown, tooth, crownHeight);
    crown.dispose();
    return reference === null ? null : { crown: reference, root: null, canal: null };
  }
  const normals = crown.getAttribute("normal").array;
  const neighbours = adjacency(crown);
  const positions = Float32Array.from(crown.getAttribute("position").array);
  const count = positions.length / 3;
  // moldToScan pins the cervical <= 0.15 mm and palatal ny < -0.25 throughout
  // smoothing/relaxation; seamToRoot below remains the explicit anatomical seal.
  moldToScan(positions, normals, neighbours, new Uint8Array(count).fill(1), scanPos, {
    full: 0.35,
    reach: 1.6,
    neckFade: 0.6,
    baseZ: 0,
    centre: [cx, cy, crownHeight * 0.35],
    window,
  });
  let rootTopZ = Number.NEGATIVE_INFINITY;
  for (let i = 1; i < rootSoup.positions.length; i += 3) {
    rootTopZ = Math.max(rootTopZ, ((rootSoup.positions[i] ?? 0) - cej) * sz);
  }
  // A raiz entra um pouco na coroa: o colo preserva a continuidade da união.
  const lift = Number.isFinite(rootTopZ) ? Math.max(0, 0.45 - rootTopZ) : 0;
  const weldedRoot = welded(rootSoup, (p): void => {
    toFrame(p);
    p.z += lift;
  });
  const root = weldedRoot === null ? null : smoothAtlasSurface(weldedRoot);
  weldedRoot?.dispose();
  let rimHeights: Float32Array | null = null;
  if (root !== null) {
    // Colo fechado: a borda da coroa encosta na superfície da própria raiz, sem degrau nem faixa aberta.
    const rootPos = root.getAttribute("position").array;
    const index = crown.getIndex();
    const rim = rimDistances(positions, index === null ? [] : index.array, crownHeight * 0.55);
    let rimTop = 0;
    rim.forEach((distance, vertex): void => {
      if (distance === 0) {
        rimTop = Math.max(rimTop, positions[vertex * 3 + 2] ?? 0);
      }
    });
    const neck: Array<number> = [];
    for (let i = 0; i < rootPos.length; i += 3) {
      const z = rootPos[i + 2] ?? 0;
      if (z > -0.5 && z < rimTop + 0.5) {
        neck.push(rootPos[i] ?? 0, rootPos[i + 1] ?? 0, z);
      }
    }
    seamToRoot(positions, normals, neck, [cx, cy, 0], 0.9, rim);
    // A faixa cervical acompanha a junção curva, não um plano reto.
    rimHeights = rim.map((distance): number =>
      Number.isFinite(distance) ? distance : crownHeight,
    );
    paintLocalTooth(root, crownHeight, null, null, true);
  }
  crown.setAttribute("position", new BufferAttribute(positions, 3));
  crown.computeVertexNormals();
  paintLocalTooth(
    crown,
    crownHeight,
    surfaceRoughness(crown.getAttribute("normal").array, neighbours),
    rimHeights,
  );
  const sealed = closeMoldedCrown(crown, tooth, crownHeight);
  crown.dispose();
  if (sealed === null) {
    root?.dispose();
    return null;
  }
  const canal = welded(canalSoup, toFrame);
  return { crown: sealed, root, canal };
}

/**
 * Builds the molded tooth once per finished scan surface; later calls (panel or STL export) reuse it.
 * @param scene - Atlas tooth scene.
 * @param tooth - FDI number.
 * @param scanGeometry - Finished scan crown surface.
 * @param crownHeight - Scanned crown height in mm.
 * @param window - Mesiodistal window of scan points that may shape the crown.
 * @returns Crown, root and canal geometries, or null.
 */
export function cachedAtlasTooth(
  scene: Object3D,
  tooth: number,
  scanGeometry: BufferGeometry,
  crownHeight: number,
  window: MoldWindow,
): Built | null {
  const cached = builtCache.get(scanGeometry);
  if (cached !== undefined) {
    return cached;
  }
  const result = buildAtlasTooth(scene, tooth, scanGeometry, crownHeight, window);
  builtCache.set(scanGeometry, result);
  return result;
}

export function rememberBuilt(surface: BufferGeometry, built: Built | null): Built | null {
  if (!builtCache.has(surface)) {
    if (built !== null) {
      enamelCoordinates(built.crown, 1);
    }
    builtCache.set(surface, built);
  }
  return builtCache.get(surface) ?? null;
}

export function readBuilt(surface: BufferGeometry): Built | null {
  return builtCache.get(surface) ?? null;
}
