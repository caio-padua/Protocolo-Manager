import { describe, expect, it } from "vitest";
import { heightAboveOwnCervix } from "@/motor-dresteves/lib/enamel-finish";

describe("heightAboveOwnCervix", () => {
  it("measures from the gum-side end of the displayed crown, not its centre", () => {
    // Upper tooth: gum side is higher z, incisal edge is lower z.
    const positions = [0.5, 0, 10, 0.5, 0, 5, 0.5, 0, 0];
    const above = heightAboveOwnCervix(positions, -1, [0, 0], 0);
    expect(Array.from(above)).toEqual([0, 5, 10]);
  });
});
