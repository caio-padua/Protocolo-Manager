import { chooseVeneerSource } from "../lib/veneer-margin-fit";
import type { ScanPart } from "../lib/arch-compiler";
import type { ToothSegmentation } from "../lib/scan-simulation";
import { describe, expect, it } from "vitest";
import { BufferGeometry, Float32BufferAttribute, Matrix4 } from "three";
import { compileScan } from "../lib/arch-compiler";
import { cleanFaceIndices, inspectParts, surfaceSignals } from "../lib/scan-inspection";
import { parseClinicalVoice, parseTranscriptionResponse } from "../lib/voice-commander";
import { measureMargin } from "../lib/veneer-coverage";

const makePart = (label: number, values: Array<number>): ScanPart => ({
  label,
  positions: Float32Array.from(values),
  normals: new Float32Array(values.length),
  faces: Uint32Array.of(0),
});

describe("inspeção da arcada", (): void => {
  it("preserva a numeração após remover ilha microscópica e mantém um fragmento amplo", (): void => {
    const a = Float32Array.from([
      0, 0, 0, 1, 0, 0, 0, 1, 0, 9, 9, 9, 9.1, 9, 9, 9, 9.1, 9, 0, 1, 0, 1, 0, 0, 1, 1, 0, 5, 5, 5,
      7, 5, 5, 5, 7, 5,
    ]);
    expect([...cleanFaceIndices(a)]).toEqual([0, 2, 3]);
    const r = compileScan({
      positions: a,
      normals: new Float32Array(a.length),
      jaw: "lower",
      gumLine: 0.45,
    });
    expect(r.discarded).toBe(1);
    expect(r.seg.labels.length).toBe(4);
    expect(
      r.parts
        .flatMap((part): Array<number> => Array.from(part.faces))
        .toSorted((first, second): number => first - second),
    ).toEqual([0, 2, 3]);
  });
  it("mede a depressão e exige um entorno com superfície observada", (): void => {
    const points: Array<[number, number, number]> = [];
    for (let x = 0; x < 7; x++) {
      for (let y = 0; y < 7; y++) {
        points.push([x / 2, y / 2, x === 3 && y === 3 ? 0 : 1]);
      }
    }
    expect(surfaceSignals(points).some((s): boolean => s.includes("1.00 mm"))).toBe(true);
    expect(
      surfaceSignals(points.filter((p): boolean => p[2] > 0)).some((s): boolean =>
        s.includes("Depressão"),
      ),
    ).toBe(false);
    expect(
      surfaceSignals(points.map(([x, y]): [number, number, number] => [x, y, 1])).some(
        (s): boolean => s.includes("plana"),
      ),
    ).toBe(true);
    expect(
      surfaceSignals(points.map(([x, y, h]): [number, number, number] => [h, x, y])).some(
        (s): boolean => s.includes("proximal"),
      ),
    ).toBe(true);
  });
  it("ancora a margem e o contato em vértices compartilhados, e omite margem sem apoio", (): void => {
    const crown = makePart(11, [1, 0, 2, 1, 1, 2, 2, 0, -4]);
    const gum = makePart(1, [1, 0, 2, 1, 1, 2, 2, 1, 3]);
    const next = makePart(12, [2, 0, -4, 3, 0, -3, 3, 1, -4]);
    const seg: ToothSegmentation = {
      sites: [{ tooth: 11, position: [0, 0, 0], theta: 0, width: 5, volume: 1 }],
      labels: new Uint8Array(),
      faceTooth: new Uint8Array(),
      missing: [],
      stages: [],
      audit: { approved: false, score: 0, issues: [] },
    };

    const r = inspectParts([crown, gum, next], seg, "upper").get(11);
    expect(r?.margin.length).toBe(2);
    expect(r?.markers.some((m): boolean => m.name.includes("12"))).toBe(true);
    expect(inspectParts([crown], seg, "upper").get(11)?.margin).toEqual([]);
  });
  it("prefere o suporte observado quando ele recupera a margem vestibular com largura e altura comparáveis", (): void => {
    const filled = Float32Array.from([0, 2, 1, 0, 2, 5, 4, 2, 1, 4, 2, 1, 0, 2, 5, 4, 2, 5]);
    const observed = Float32Array.from([0, 2, 0, 0, 2, 5, 4, 2, 0, 4, 2, 0, 0, 2, 5, 4, 2, 5]);
    expect(
      chooseVeneerSource({
        filled,
        observed,
        margin: [
          [0, 2, 0],
          [4, 2, 0],
        ],
      }),
    ).toBe(observed);
    expect(chooseVeneerSource({ filled, observed, margin: [] })).toBe(filled);
  });
  it("recusa uma lente com duas folhas sem paredes de fechamento", (): void => {
    const g = new BufferGeometry();
    g.setAttribute(
      "position",
      new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0.4, 1, 0, 0.4, 0, 1, 0.4], 3),
    );
    g.setIndex([0, 1, 2, 3, 4, 5]);
    const m = measureMargin(
      [
        [2.2, 3.2, 4],
        [2.2, 3.2, 5],
      ],
      g,
      new Matrix4().makeTranslation(2, 3, 4),
    );
    expect(m).toBeNull();
    g.dispose();
  });
});
describe("comandos do ouvinte", (): void => {
  it("preserva ordem, FDI falado, face, achado, anotação e material", (): void => {
    expect(
      parseClinicalVoice(
        "Dente vinte e três, face vestibular, cárie, anotar infiltração, lente de porcelana, vista apical.",
      ).actions.map((a): string => a.kind),
    ).toEqual(["tooth", "face", "finding", "note", "veneer", "face"]);
  });
  it("interpreta uma transcrição contínua sem vírgulas", (): void => {
    expect(
      parseClinicalVoice(
        "dente 23 face vestibular cárie anotar infiltração lente de porcelana vista apical",
      ).actions.map((a): string => a.kind),
    ).toEqual(["tooth", "face", "finding", "note", "veneer", "face"]);
  });
  it("aceita comandos explícitos de inclusão e remoção", (): void => {
    expect(
      parseClinicalVoice("dente 11 colocar implante mostrar acidentes ocultar canal").actions,
    ).toEqual([
      { kind: "tooth", id: 11 },
      { kind: "implant", on: true },
      { kind: "landmarks", on: true },
      { kind: "canal", on: false },
    ]);
  });
  it("rejeita toda a frase com negação, entrada desconhecida ou FDI inválido", (): void => {
    for (const text of [
      "dente 49, colocar implante",
      "dente 23, não colocar implante",
      "achado inventado",
    ]) {
      expect(parseClinicalVoice(text).actions).toEqual([]);
    }
    expect(parseTranscriptionResponse(JSON.stringify({ transcript: "Dente 48" })).actions).toEqual([
      { kind: "tooth", id: 48 },
    ]);
    expect(parseTranscriptionResponse("{}").error).not.toBe("");
  });
});
