import { describe, expect, it } from "vitest";
import { readAloudCheck } from "../src/aloud";

describe("readAloudCheck", () => {
  it("ignores speaker labels, case, accents and punctuation; reads digits as words", () => {
    const text = "Ana: ¿Cuándo es tu cumpleaños?\nPablo: Es el veintiocho de agosto.";
    const r = readAloudCheck(text, "cuando es tu cumpleaños es el 28 de agosto");
    expect(r).toEqual({ total: 9, matched: 9, missed: [] });
  });
  it("lists the words that weren't heard", () => {
    const r = readAloudCheck("Me llamo Clara y vivo en Granada.", "me llamo clara y vivo en granja");
    expect(r.matched).toBe(6);
    expect(r.missed).toEqual(["granada"]);
  });
  it("keeps ñ: año is not ano", () => {
    expect(readAloudCheck("Tengo un año.", "tengo un ano").missed).toEqual(["año"]);
  });
});
