// «Слово в предложении» (docs/ES-PLAN.md P2): a review card `es-w-0012:ctx` — one of the word's Russian-translated
// examples with the word blanked out; the learner types it (accents forgiven as «почти»). Spanish course words only.
import type { Exercise } from "./schema";

type CtxItem = { id: string; text: string; type?: string; meaning: { ru?: string; en?: string }; examples: { text: string; translation: string }[]; conj?: Record<string, string[]> };

const CYRILLIC = /[а-яё]/i;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Forms of the word to look for: the word itself and, for verbs with a table, every person of every tense. Longest first. */
function forms(item: CtxItem): string[] {
  const all = new Set([item.text, ...Object.values(item.conj ?? {}).flat()].map((f) => f.trim()).filter(Boolean));
  return [...all].sort((a, b) => b.length - a.length);
}

/** The exercise for example `index`, or null when the word doesn't appear in it (as a whole word) or it isn't in Russian. */
export function ctxExercise(item: CtxItem, index: number): Exercise | null {
  const ex = item.examples[index];
  if (!ex || !CYRILLIC.test(ex.translation)) return null;
  const rx = new RegExp(`(?<![\\p{L}])(${forms(item).map(escape).join("|")})(?![\\p{L}])`, "iu");
  const m = rx.exec(ex.text);
  if (!m) return null;
  const meaning = (item.meaning.ru ?? item.meaning.en ?? "").split(";")[0]!.trim();
  return {
    type: "cloze",
    text: ex.text.slice(0, m.index) + "___" + ex.text.slice(m.index + m[0].length),
    answer: m[0],
    hint: item.conj && m[0].toLowerCase() !== item.text.toLowerCase() ? `${item.text} — ${meaning} (нужная форма)` : meaning,
    translation: ex.translation,
  };
}

/** Indexes of the examples a context card can use. A word gets the card only if there is at least one. */
export function ctxExamples(item: CtxItem): number[] {
  if (item.type === "phrase") return [];
  return item.examples.flatMap((_, i) => (ctxExercise(item, i) ? [i] : []));
}

/**
 * «🎧 Напиши, что слышишь» (docs/ES-PLAN.md, listening): a review card `es-p-6010:dict` — the device voice says a course
 * phrase, the learner types it. Only whole phrases: no templates with «…», no alternatives (/ or brackets), ≤ 8 words.
 */
export const dictable = (item: { id: string; text: string }): boolean =>
  item.id.startsWith("es-p-") && !/[/()…]|\.\.\./.test(item.text) && item.text.trim().split(/\s+/).length <= 8;
