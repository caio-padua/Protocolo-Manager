import { describe, expect, it } from "vitest";
import { formatCpf, isValidCpf } from "../lib/odonto/cpf";

describe("cpf", () => {
  it("accepts a valid CPF", () => { expect(isValidCpf("529.982.247-25")).toBe(true); });
  it("rejects wrong check digits", () => { expect(isValidCpf("529.982.247-24")).toBe(false); });
  it("rejects repeated digits", () => { expect(isValidCpf("111.111.111-11")).toBe(false); });
  it("formats digits", () => { expect(formatCpf("52998224725")).toBe("529.982.247-25"); });
});
