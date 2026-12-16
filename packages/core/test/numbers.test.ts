import { describe, expect, it } from "vitest";
import { esNumber } from "../src/numbers";

describe("esNumber", () => {
  it("writes Spanish numbers as taught in the course", () => {
    const cases: [number, string][] = [
      [0, "cero"], [1, "uno"], [15, "quince"], [16, "dieciséis"], [21, "veintiuno"], [22, "veintidós"], [23, "veintitrés"],
      [26, "veintiséis"], [30, "treinta"], [31, "treinta y uno"], [45, "cuarenta y cinco"], [99, "noventa y nueve"], [100, "cien"],
      [101, "ciento uno"], [150, "ciento cincuenta"], [200, "doscientos"], [555, "quinientos cincuenta y cinco"], [700, "setecientos"],
      [999, "novecientos noventa y nueve"], [1000, "mil"], [1991, "mil novecientos noventa y uno"], [2000, "dos mil"], [2026, "dos mil veintiséis"],
    ];
    for (const [n, w] of cases) expect(esNumber(n)).toBe(w);
  });
  it("rejects numbers outside 0–2099", () => {
    expect(() => esNumber(-1)).toThrow();
    expect(() => esNumber(2100)).toThrow();
  });
});
