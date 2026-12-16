import { describe, expect, it } from "vitest";
import { conjExercise, conjKind, conjTenseOf, CONJ_PERSONS } from "../src/conj";
import { checkAnswer } from "../src/grammar";

const tener = { text: "tener", stress: "tene̲r", conj: { presente: ["tengo", "tienes", "tiene", "tenemos", "tenéis", "tienen"] } };

describe("conjugation drill", () => {
  it("card kinds", () => {
    expect(conjKind("presente")).toBe("conj-presente");
    expect(conjTenseOf("conj-presente")).toBe("presente");
    expect(conjTenseOf("conj-futuro")).toBeNull();
    expect(conjTenseOf("prod")).toBeNull();
  });

  it("asks one person of the table", () => {
    const ex = conjExercise(tener, "presente", 3, "иметь");
    expect(ex.text).toBe("nosotros ___");
    expect(ex.answer).toBe("tenemos");
    expect(ex.hint).toContain("иметь");
    expect(CONJ_PERSONS).toHaveLength(6);
    expect(checkAnswer("tenemos", [ex.answer])).toBe("correct");
    expect(checkAnswer("teneis", [conjExercise(tener, "presente", 4, "иметь").answer])).toBe("almost");
  });

  it("needs a table", () => {
    expect(() => conjExercise({ text: "ser" }, "presente", 0, "быть")).toThrow();
  });
});
