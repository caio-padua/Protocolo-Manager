// Materiais do atlas. ORIGINAL = portado sem mudança de valores de anatomy-materials.ts (DRESTEVES).
// PAX REALISTA = acabamento calibrável; só muda cor/brilho/translucidez, nunca a geometria.
import { BufferAttribute, Color, DoubleSide, MeshPhysicalMaterial, type BufferGeometry } from "three";
import type { Tecido } from "./atlasModelo";

export function original(tecido: Tecido | "camada", nome = ""): MeshPhysicalMaterial {
  if (tecido === "dente") return new MeshPhysicalMaterial({ color: new Color("#f7f3ea"), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06, ior: 1.63, specularIntensity: 0.9, sheen: 0.4, sheenColor: new Color("#ffffff"), sheenRoughness: 0.35, thickness: 0.35, attenuationColor: new Color("#efe0bf"), attenuationDistance: 0.6 });
  if (tecido === "gengiva") return new MeshPhysicalMaterial({ color: new Color("#c9767d"), roughness: 0.3, clearcoat: 0.62, clearcoatRoughness: 0.22, sheen: 1, sheenColor: new Color("#ffc2bd"), sheenRoughness: 0.4, transmission: 0.06, thickness: 0.45, attenuationColor: new Color("#e89aa0"), attenuationDistance: 0.8, side: DoubleSide });
  if (tecido === "osso" || tecido === "seio") return new MeshPhysicalMaterial({ color: new Color("#e9dcc0"), roughness: 0.62, clearcoat: 0.15, clearcoatRoughness: 0.6, sheen: 0.5, sheenColor: new Color("#fff4dc"), sheenRoughness: 0.8, side: DoubleSide });
  // camadas do dente isolado (layer() do original)
  if (nome.startsWith("enamel")) return new MeshPhysicalMaterial({ color: new Color("#f7f3ea"), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06, ior: 1.63, specularIntensity: 0.9, sheen: 0.4, sheenColor: new Color("#ffffff"), sheenRoughness: 0.35, transmission: 0.18, thickness: 0.35, attenuationColor: new Color("#efe0bf"), attenuationDistance: 0.6 });
  if (nome.startsWith("dentin")) return new MeshPhysicalMaterial({ color: new Color("#ecd8a6"), roughness: 0.45, clearcoat: 0.2 });
  if (nome.startsWith("cementum")) return new MeshPhysicalMaterial({ color: new Color("#e9e2d3"), roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.24 });
  if (nome.startsWith("pulp") || nome.startsWith("canal")) return new MeshPhysicalMaterial({ color: new Color("#c23b48"), roughness: 0.4, emissive: new Color("#5a0d14"), emissiveIntensity: 0.4 });
  return new MeshPhysicalMaterial({ color: new Color("#d8d2c4"), roughness: 0.5 }); // pdl
}

const mistura = (a: string, b: string, t: number): Color => new Color(a).lerp(new Color(b), t);
const ruido = (x: number, y: number, z: number): number => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };

/** Cor por vértice (atributo novo "color"; posições e normais intocadas). Esmalte: translucidez incisal e dentina quente no colo. */
export function pintarVertices(geo: BufferGeometry, tecido: Tecido, arcada: "superior" | "inferior"): void {
  if (geo.getAttribute("color")) return;
  const pos = geo.getAttribute("position"); geo.computeBoundingBox(); const bb = geo.boundingBox!;
  const h = Math.max(1e-6, bb.max.y - bb.min.y);
  const cor = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = ruido(Math.round(x * 400), Math.round(y * 400), Math.round(z * 400));
    let c: Color;
    if (tecido === "dente") {
      const u = (y - bb.min.y) / h; const incisal = arcada === "superior" ? 1 - u : u; // 0 = colo, 1 = borda incisal/oclusal (por convenção Y para cima)
      c = mistura("#f0dca8", "#fbf6ea", Math.min(1, Math.max(0, (1 - incisal) * 0.0 + (incisal - 0.1) * 1.4)));
      if (incisal > 0.8) c.lerp(new Color("#dfe7ea"), (incisal - 0.8) * 2.2); // translucidez incisal (leve azulado)
      c.multiplyScalar(0.97 + n * 0.05);
    } else if (tecido === "gengiva") {
      c = mistura("#cf7b84", "#e4a1a3", ((Math.sin(x * 3.1) + Math.cos(z * 2.7) + 2) / 4) * 0.8); c.multiplyScalar(0.94 + n * 0.1);
    } else { c = new Color("#ead9b8").multiplyScalar(0.95 + n * 0.08); }
    cor[i * 3] = c.r; cor[i * 3 + 1] = c.g; cor[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new BufferAttribute(cor, 3));
}

export function pax(tecido: Tecido, calor: number, brilho: number): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ vertexColors: true, side: tecido === "dente" ? 0 : DoubleSide });
  atualizarPax(m, tecido, calor, brilho); return m;
}
/** Calibração: calor (0 = branco frio, 1 = marfim quente) e brilho (0 = fosco, 1 = úmido). */
export function atualizarPax(m: MeshPhysicalMaterial, tecido: Tecido, calor: number, brilho: number): void {
  if (tecido === "dente") {
    m.color = mistura("#ffffff", "#f3e2bb", calor); m.roughness = 0.42 - 0.26 * brilho; m.clearcoat = 0.15 + 0.7 * brilho; m.clearcoatRoughness = 0.28 - 0.2 * brilho;
    m.ior = 1.6; m.specularIntensity = 0.7; m.sheen = 0.25; m.sheenColor = new Color("#fff8e8"); m.sheenRoughness = 0.5;
    m.transmission = 0; m.thickness = 0.4; m.attenuationColor = new Color("#e8d4a4"); m.attenuationDistance = 0.7;
  } else if (tecido === "gengiva") {
    m.color = new Color("#ffffff"); m.roughness = 0.5 - 0.22 * brilho; m.clearcoat = 0.2 + 0.5 * brilho; m.clearcoatRoughness = 0.3;
    m.sheen = 0.8; m.sheenColor = new Color("#ffc9c4"); m.sheenRoughness = 0.55; m.transmission = 0; m.thickness = 0.5; m.attenuationColor = new Color("#e8959b"); m.attenuationDistance = 0.9;
  } else { m.color = new Color("#ffffff"); m.roughness = 0.7; m.clearcoat = 0.08; m.sheen = 0.4; m.sheenColor = new Color("#fff4dc"); }
  m.needsUpdate = true;
}
