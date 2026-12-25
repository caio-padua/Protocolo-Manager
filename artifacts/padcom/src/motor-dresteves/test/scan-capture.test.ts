import { describe, expect, it } from "vitest";
import { Mesh, Object3D } from "three";
import { captureSurfaces, hierarchyVisible } from "@/motor-dresteves/lib/scan-capture";

describe("captura da segmentação", (): void => {
  it("não inclui uma arcada escondida por qualquer grupo pai", (): void => {
    const jaw = new Object3D();
    const mesh = new Object3D();
    jaw.add(mesh);
    expect(hierarchyVisible(mesh)).toBe(true);
    jaw.visible = false;
    expect(hierarchyVisible(mesh)).toBe(false);
  });

  it("aceita a arcada quando toda a hierarquia está visível", (): void => {
    const root = new Object3D();
    const jaw = new Object3D();
    const mesh = new Object3D();
    root.add(jaw);
    jaw.add(mesh);
    expect(hierarchyVisible(mesh)).toBe(true);
  });
});


describe("captura da cor e máscara da mesma cena", (): void => {
  it("fotografa só o STL e devolve as peças visíveis depois da captura", (): void => {
    const scene = new Object3D();
    const gum = new Mesh();
    const tooth = new Mesh();
    const screw = new Mesh();
    const hidden = new Mesh();
    hidden.visible = false;
    scene.add(gum, tooth, screw, hidden);
    const image = captureSurfaces(scene, new Set([gum, tooth]), (): string => {
      expect([gum.visible, tooth.visible, screw.visible, hidden.visible]).toEqual([true, true, false, false]);
      return "imagem";
    });
    expect(image).toBe("imagem");
    expect([screw.visible, hidden.visible]).toEqual([true, false]);
  });
  it("recupera a visibilidade se a câmera falhar", (): void => {
    const scene = new Object3D();
    const screw = new Mesh();
    scene.add(screw);
    expect((): string => captureSurfaces(scene, new Set(), (): never => { throw new Error("câmera"); })).toThrow("câmera");
    expect(screw.visible).toBe(true);
  });
});
