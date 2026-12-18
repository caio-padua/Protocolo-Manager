import { Color, DoubleSide, MeshPhysicalMaterial } from "three";
import type { Mesh, Object3D } from "three";

export function isMesh(node: Object3D): node is Mesh {
  return "isMesh" in node && node.isMesh === true;
}

// Esmalte com acabamento de faceta cerâmica: verniz, brilho e leve translucidez.
export function enamel(translucent: boolean): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: new Color("#f7f3ea"), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.06, ior: 1.63, specularIntensity: 0.9,
    sheen: 0.4, sheenColor: new Color("#ffffff"), sheenRoughness: 0.35,
    transmission: translucent ? 0.18 : 0, thickness: 0.35, attenuationColor: new Color("#efe0bf"), attenuationDistance: 0.6,
  });
}

export function bone(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ color: new Color("#e9dcc0"), roughness: 0.62, clearcoat: 0.15, clearcoatRoughness: 0.6, sheen: 0.5, sheenColor: new Color("#fff4dc"), sheenRoughness: 0.8, side: DoubleSide });
}

export function gingiva(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ color: new Color("#c9767d"), roughness: 0.3, clearcoat: 0.62, clearcoatRoughness: 0.22, sheen: 1, sheenColor: new Color("#ffc2bd"), sheenRoughness: 0.4, transmission: 0.06, thickness: 0.45, attenuationColor: new Color("#e89aa0"), attenuationDistance: 0.8, side: DoubleSide });
}

export function nerve(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ color: new Color("#e7b45a"), roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2, emissive: new Color("#5b350c"), emissiveIntensity: 0.24, sheen: 0.5, sheenColor: new Color("#ffe0a0") });
}

export function layer(name: string): MeshPhysicalMaterial | null {
  if (name.startsWith("enamel")) { return enamel(true); }
  if (name.startsWith("dentin")) { return new MeshPhysicalMaterial({ color: new Color("#ecd8a6"), roughness: 0.45, clearcoat: 0.2 }); }
  if (name.startsWith("cementum")) { return new MeshPhysicalMaterial({ color: new Color("#e9e2d3"), roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.24 }); }
  if (name.startsWith("pulp") || name.startsWith("canal")) { return new MeshPhysicalMaterial({ color: new Color("#c23b48"), roughness: 0.4, emissive: new Color("#5a0d14"), emissiveIntensity: 0.4 }); }
  return null;
}

export function makeSeeThrough(material: MeshPhysicalMaterial, on: boolean, opacity: number): void {
  material.transparent = on;
  material.opacity = on ? opacity : 1;
  material.depthWrite = !on;
  material.needsUpdate = true;
}
