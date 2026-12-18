import { describe, expect, it } from "vitest";
import { esStressed, STRESS_MARK } from "../src/es-stress";

/** "ca_sa" notation → the underlined form. */
const u = (s: string) => s.replace(/_/g, STRESS_MARK);

describe("esStressed", () => {
  it.each([
    ["casa", "ca_sa"],
    ["hermanos", "herma_nos"],
    ["joven", "jo_ven"],
    ["señor", "seño_r"],
    ["usted", "uste_d"],
    ["ciudad", "ciuda_d"],
    ["lituano", "litua_no"],
    ["Lituania", "Litua_nia"],
    ["idioma", "idio_ma"],
    ["familia", "fami_lia"],
    ["europeo", "europe_o"],
    ["idea", "ide_a"],
    ["estoy", "esto_y"],
    ["ahora", "aho_ra"],
    ["pingüino", "pingüi_no"],
    ["cuidado", "cuida_do"],
    ["Madrid", "Madri_d"],
    ["hotel", "hote_l"],
    ["examen", "exa_men"],
    ["llamo", "lla_mo"],
    ["quiero", "quie_ro"],
    ["guitarra", "guita_rra"],
    ["ayer", "aye_r"],
    ["trabajas", "traba_jas"],
  ])("%s → %s", (word, want) => expect(esStressed(word)).toBe(u(want)));

  it("leaves written accents and one-syllable words alone", () => {
    for (const w of ["café", "teléfono", "inglés", "día", "policía", "sí", "yo", "muy", "hay", "bien", "tres", "que"]) expect(esStressed(w)).toBe(w);
  });

  it("marks every word of a phrase", () => {
    expect(esStressed("Hasta mañana.")).toBe(u("Ha_sta maña_na."));
    expect(esStressed("¿Cómo se dice…?")).toBe(u("¿Cómo se di_ce…?"));
    expect(esStressed("Estoy bien, ¿y tú?")).toBe(u("Esto_y bien, ¿y tú?"));
  });
});
