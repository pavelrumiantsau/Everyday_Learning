// Spanish conjugation drill (docs/ES-PLAN.md P3): one review card per course verb and tense, `es-w-0014:conj-presente`.
// Each review asks one person (typed, like a grammar exercise) and then shows the whole table. Tables: content/es/conjugations.yaml.
import type { Exercise } from "./schema";

/** Tenses with tables, in course order. `unit`: the course unit that teaches it (null = with the verb itself). */
export const CONJ_TENSES = {
  presente: { label: "настоящее время", unit: null },
} as const satisfies Record<string, { label: string; unit: string | null }>;
export type ConjTense = keyof typeof CONJ_TENSES;
export const CONJ_TENSE_IDS = Object.keys(CONJ_TENSES) as ConjTense[];

/** Persons in table order (as in dictionaries): yo, tú, él, nosotros, vosotros, ellos. */
export const CONJ_PERSONS = ["yo", "tú", "él / ella / usted", "nosotros", "vosotros", "ellos / ellas / ustedes"] as const;

export const conjKind = (tense: ConjTense) => `conj-${tense}` as const;
export type ConjKind = ReturnType<typeof conjKind>;

/** "conj-presente" → "presente"; null for other card kinds or unknown tenses. */
export function conjTenseOf(kind: string): ConjTense | null {
  const t = kind.startsWith("conj-") ? kind.slice(5) : "";
  return t in CONJ_TENSES ? (t as ConjTense) : null;
}

/**
 * The question of one review: "nosotros ___" → tenemos. `person` 0–5 (random per review in the Mini App).
 * The hint names the verb, its meaning and the tense; the table is shown after the answer.
 */
export function conjExercise(item: { text: string; stress?: string; conj?: Partial<Record<ConjTense, string[]>> }, tense: ConjTense, person: number, meaning: string): Exercise {
  const forms = item.conj?.[tense];
  if (!forms || forms.length !== 6) throw new Error(`no ${tense} table for ${item.text}`);
  return {
    type: "cloze",
    text: `${CONJ_PERSONS[person]} ___`,
    answer: forms[person]!,
    hint: `${item.stress ?? item.text} — ${meaning} · ${CONJ_TENSES[tense].label}`,
    translation: "Вся таблица — ниже",
  };
}
