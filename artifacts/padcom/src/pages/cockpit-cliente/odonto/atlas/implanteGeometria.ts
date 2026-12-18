// Geometria das peças do implante, em milímetros, plataforma em Y=0 (corpo em Y<0).
// PROCEDÊNCIA: implantFixtureGeometry e implantCollarGeometry PORTADAS do projeto DRESTEVES (src/lib/implant-geometry.ts),
// autoria Dr. Caio Pádua / DRESTEVES; só a nomenclatura mudou para português.
import { BufferGeometry, CylinderGeometry, LatheGeometry, TorusGeometry, Vector2 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const PASSO = 0.6;
export function corpoDoImplante(forma: string, diametro: number, comprimento: number, inclinacaoRad: number): BufferGeometry {
  const raio = diametro / 2;
  const pts: Vector2[] = [new Vector2(0, -comprimento), new Vector2(raio * 0.42, -comprimento)];
  if (forma === "basal") {
    for (let y = -comprimento; y < 0; y += 0.2) { const disco = Math.abs(y + comprimento * 0.8) < 0.35 || Math.abs(y + comprimento * 0.55) < 0.35; pts.push(new Vector2(disco ? raio : raio * 0.42, y)); }
  } else {
    for (let y = -comprimento + 0.4; y < -0.3; y += PASSO / 2) {
      const prog = (y + comprimento) / comprimento; const nucleo = forma === "conico" ? raio * (0.58 + 0.28 * prog) : raio * 0.8; const rosca = forma === "conico" ? raio * (0.7 + 0.3 * prog) : raio;
      pts.push(new Vector2(nucleo, y), new Vector2(nucleo + (rosca - nucleo) * 0.7, y + PASSO * 0.15), new Vector2(rosca, y + PASSO * 0.25), new Vector2(nucleo + (rosca - nucleo) * 0.7, y + PASSO * 0.35));
    }
  }
  pts.push(new Vector2(raio * 0.9, -0.3), new Vector2(raio * 0.96, -0.12), new Vector2(raio * 0.92, 0), new Vector2(0, 0));
  const g = new LatheGeometry(pts, 96).rotateZ(inclinacaoRad); const p = g.getAttribute("position");
  for (let v = 0; v < p.count; v++) p.setY(v, Math.min(0, p.getY(v)));
  g.computeVertexNormals(); return g;
}
/** Subperiosteal: base, barra e ganchos (peça diferente do corpo rosqueado). */
export function subperiosteo(): BufferGeometry {
  const base = new CylinderGeometry(1.2, 1.5, 3, 48).translate(0, -1.5, 0);
  const barra = new CylinderGeometry(0.4, 0.4, 5.8, 24).rotateZ(Math.PI / 2).translate(0, -0.2, 0);
  const ganchos = [-2.5, 2.5].map((x) => new TorusGeometry(4, 0.4, 16, 48, Math.PI).rotateZ(Math.PI).rotateY(Math.PI / 2).translate(x, 0, 0));
  return mergeGeometries([base, barra, ...ganchos].map((g) => g.index ? g.toNonIndexed() : g))!;
}
/** Colar de emergência: circular na plataforma, elíptico na coroa. */
export function colarDeEmergencia(raioPlataforma: number, altura: number, raios: readonly [number, number]): BufferGeometry {
  const media = Math.sqrt(raios[0] * raios[1]); const pts: Vector2[] = [new Vector2(0, 0)];
  const flare = (t: number): number => t * t * (3 - 2 * t) * 0.35 + t * t * 0.65;
  for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push(new Vector2(raioPlataforma + (media - raioPlataforma) * flare(t), t * altura)); }
  pts.push(new Vector2(0, altura));
  const g = new LatheGeometry(pts, 64); const p = g.getAttribute("position");
  for (let v = 0; v < p.count; v++) {
    const t = altura > 0 ? p.getY(v) / altura : 0; const f = flare(t); const r = raioPlataforma + (media - raioPlataforma) * f;
    p.setX(v, (p.getX(v) * (raioPlataforma + (raios[0] - raioPlataforma) * f)) / r); p.setZ(v, (p.getZ(v) * (raioPlataforma + (raios[1] - raioPlataforma) * f)) / r);
  }
  g.computeVertexNormals(); return g;
}
