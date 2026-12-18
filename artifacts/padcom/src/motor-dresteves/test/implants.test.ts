import { describe, expect, it } from "vitest";
import { crownSize, fitsMaterial, fitsTooth, recommendedImplant } from "@/motor-dresteves/lib/implants";

describe("implantes por posição", () => {
  it("zigomático e pterigoide só na maxila, nas posições próprias", () => {
    expect(fitsTooth("zigomatico", 16)).toBe(true);
    expect(fitsTooth("zigomatico", 46)).toBe(false);
    expect(fitsTooth("zigomatico", 11)).toBe(false);
    expect(fitsTooth("pterigoide", 27)).toBe(true);
    expect(fitsTooth("pterigoide", 37)).toBe(false);
  });
  it("estreito nos incisivos, largo nos molares", () => {
    expect(recommendedImplant(11)).toBe("estreito");
    expect(recommendedImplant(44)).toBe("conico");
    expect(recommendedImplant(36)).toBe("largo");
    expect(fitsTooth("largo", 11)).toBe(false);
  });
  it("zircônia só em implante de rosca reto", () => {
    expect(fitsMaterial("zirconia", "conico")).toBe(true);
    expect(fitsMaterial("zirconia", "zigomatico")).toBe(false);
    expect(fitsMaterial("zirconia", "subperiosteo")).toBe(false);
    expect(fitsMaterial("ti4", "zigomatico")).toBe(true);
  });
  it("coroa do molar é mais larga que a do incisivo lateral", () => {
    expect(crownSize(16).width).toBeGreaterThan(crownSize(12).width);
  });
});
