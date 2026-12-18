import { describe, expect, it } from "vitest";
import { ctxExamples, ctxExercise, dictable } from "../src/ctx";

const casa = {
  id: "es-w-0012",
  text: "casa",
  type: "word",
  meaning: { ru: "дом; домой" },
  examples: [
    { text: "Esta es mi casa.", translation: "Это мой дом." },
    { text: "Casamos hoy.", translation: "Мы женимся сегодня." },
    { text: "My house.", translation: "Мой дом (en)." },
    { text: "Casa grande.", translation: "A big house." },
  ],
};
const tener = {
  id: "es-w-0014",
  text: "tener",
  type: "word",
  meaning: { ru: "иметь; у меня есть = tengo" },
  examples: [{ text: "Tengo un perro.", translation: "У меня есть собака." }],
  conj: { presente: ["tengo", "tienes", "tiene", "tenemos", "tenéis", "tienen"] },
};

describe("context card", () => {
  it("blanks the word as a whole word", () => {
    const ex = ctxExercise(casa, 0)!;
    expect(ex.text).toBe("Esta es mi ___.");
    expect(ex.answer).toBe("casa");
    expect(ex.hint).toBe("дом");
    expect(ex.translation).toBe("Это мой дом.");
  });

  it("skips examples without the word or without a Russian translation", () => {
    expect(ctxExercise(casa, 1)).toBeNull(); // Casamos is another word
    expect(ctxExercise(casa, 3)).toBeNull(); // English translation
    expect(ctxExamples(casa)).toEqual([0, 2].filter((i) => ctxExercise(casa, i)));
    expect(ctxExamples(casa)).toEqual([0]);
  });

  it("finds a conjugated verb form and keeps its spelling", () => {
    const ex = ctxExercise(tener, 0)!;
    expect(ex.text).toBe("___ un perro.");
    expect(ex.answer).toBe("Tengo");
    expect(ex.hint).toBe("tener — иметь (нужная форма)");
  });

  it("phrases get no context card", () => {
    expect(ctxExamples({ ...casa, type: "phrase" })).toEqual([]);
  });
});

describe("dictable («🎧 Напиши, что слышишь»)", () => {
  it("takes whole course phrases only", () => {
    expect(dictable({ id: "es-p-1152", text: "¡Hola!" })).toBe(true);
    expect(dictable({ id: "es-p-6010", text: "¿Cómo te llamas?" })).toBe(true);
    expect(dictable({ id: "es-w-0012", text: "casa" })).toBe(false); // words: not a phrase
    expect(dictable({ id: "es-p-6100", text: "¿Cómo se dice…?" })).toBe(false); // template
    expect(dictable({ id: "es-p-6101", text: "tener que..." })).toBe(false);
    expect(dictable({ id: "es-p-6102", text: "¿Qué tal? / ¿Cómo estás?" })).toBe(false); // alternatives
    expect(dictable({ id: "es-p-6103", text: "uno dos tres cuatro cinco seis siete ocho nueve" })).toBe(false); // > 8 words
  });
});
