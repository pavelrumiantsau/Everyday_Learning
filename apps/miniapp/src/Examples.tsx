// Example sentences of a word (docs/ES-PLAN.md P1): Spanish course words have up to 3–4, translated into Russian.
// Learning a new word shows them all; each review shows one, picked at random, so the word comes in a new sentence.
import type { Item } from "@el/core";
import { Play } from "./Audio";

/** One example with 🔊: the mp3 says only the item's first (original) example; others use the device voice. */
export function ExampleLine({ item, index }: { item: Item; index: number }) {
  const ex = item.examples[index];
  if (!ex) return null;
  const speechOnly = index > 0 || item.ex_audio === false;
  return (
    <span className="example">
      <i>{ex.text} <Play id={item.id} kind="ex" text={ex.text} speechOnly={speechOnly} /></i>
      <span className="hint">{ex.translation}</span>
    </span>
  );
}

const SALT = Math.floor(Math.random() * 1e9); // a new order each time the Mini App opens

/** Spanish words rotate their examples; other languages keep showing the first one, as before. */
const rotates = (item: Item) => item.id.startsWith("es-");

/** How many examples a new word shows when it is learned: up to 3 for Spanish, 1 otherwise. */
export const shownExamples = (item: Item) => Math.min(item.examples.length, rotates(item) ? 3 : 1);

/** The example a review shows: changes from review to review, stable while the same card is on screen (`key`). */
export function exampleIndex(item: Item, key: string): number {
  if (!rotates(item)) return 0;
  let h = SALT;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return item.examples.length ? h % item.examples.length : 0;
}
