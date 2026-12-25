import { describe, expect, it } from "vitest";
import { addVotes, classifyPixel, shadeSaturation, TISSUE, votesToMarks } from "@/motor-dresteves/lib/tissue-projection";
import { CREDITS_PER_EXAM, examChargeLabel } from "@/motor-dresteves/lib/exam-credits";
import { GINGIVA } from "@/motor-dresteves/lib/scan-marking";

const bl2 = shadeSaturation("#f2ead8");

describe("projeção das fotos pintadas no 3D", () => {
  it("separa gengiva, esmalte, cervical e fundo", () => {
    expect(classifyPixel(0xe8, 0x8f, 0x9a, bl2)).toBe(TISSUE.gum);
    expect(classifyPixel(0xf2, 0xea, 0xd8, bl2)).toBe(TISSUE.tooth);
    expect(classifyPixel(0xc9, 0xa8, 0x7c, bl2)).toBe(TISSUE.cervical);
    expect(classifyPixel(0x0b, 0x16, 0x30, bl2)).toBe(TISSUE.none);
  });

  it("um dente que o corte automático chamou de gengiva volta a ser dente quando a foto mostra esmalte", () => {
    const auto = Uint8Array.from([11, 0, 0]);
    const centroids = Float32Array.from([0, 0, 0, 0.5, 0, 0, 30, 0, 0]);
    const votes = new Uint16Array(9);
    addVotes(votes, [1, 2, 2, 3], [0xf2, 0xea, 0xd8, 255, 0xf2, 0xea, 0xd8, 255, 0xf2, 0xea, 0xd8, 255, 0xe8, 0x8f, 0x9a, 255], bl2);
    const result = votesToMarks(votes, auto, centroids);
    expect([...result.marks]).toEqual([11, 11, GINGIVA]);
  });

  it("empate entre tecidos mantém o automático", () => {
    const votes = Uint16Array.from([1, 1, 0]);
    expect([...votesToMarks(votes, Uint8Array.from([11]), Float32Array.from([0, 0, 0])).marks]).toEqual([0]);
  });

  it("cada exame consome 10 créditos fixos, identificados pelo conjunto pintado", () => {
    expect(CREDITS_PER_EXAM).toBe(10);
    expect(examChargeLabel("paint3d/a")).toBe(examChargeLabel("paint3d/a"));
  });
});
