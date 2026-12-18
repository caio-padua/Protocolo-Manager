import { describe, expect, it } from "vitest";
import { BoxGeometry } from "three";
import { implantAxisExit } from "@/motor-dresteves/lib/implant-exit";
import { implantSeatFromCervical } from "@/motor-dresteves/lib/implant-placement";

describe("ponto de saída do eixo", () => {
  it("encontra a última interseção com a superfície da coroa", () => {
    const crown = new BoxGeometry(8, 6, 10);
    crown.translate(0, 0, 5);
    const seat = implantSeatFromCervical([0, 0, 0], [0, 0, 1], 3);
    expect(seat).not.toBeNull();
    if (seat === null) { return; }
    const exit = implantAxisExit(crown, seat);
    expect(exit?.[0]).toBeCloseTo(0);
    expect(exit?.[1]).toBeCloseTo(0);
    expect(exit?.[2]).toBeCloseTo(10);
    crown.dispose();
  });
  it("não inventa saída quando o eixo não encontra a coroa", () => {
    const crown = new BoxGeometry(8, 6, 10);
    crown.translate(0, 0, 5);
    const seat = implantSeatFromCervical([10, 0, 0], [0, 0, 1], 3);
    expect(seat).not.toBeNull();
    if (seat === null) { return; }
    expect(implantAxisExit(crown, seat)).toBeNull();
    crown.dispose();
  });
});
