import type { Smoke } from "./context.ts";

// «Трудные слова» (docs/ES-PLAN.md P4): a word forgotten 3 times after it was learned is marked in «Мои слова» and comes
// in GET /api/words/hard; the practice drill itself sends nothing to FSRS (Mini App only).
export default async function (t: Smoke) {
  const { check, api, me } = t;
  const get = async <T>(path: string) => (await (await api(path, me)).json()) as T;
  type Word = { id: string; due: number | null; lapses: number };
  const words = (await get<{ words: Word[] }>("/words?lang=lt")).words;
  check(words.every((w) => typeof w.lapses === "number"), `«Мои слова» rows carry lapses (${words.length} words)`);
  const word = words.find((w) => w.due !== null && w.lapses === 0);
  if (!word) return check(false, "a Lithuanian word to forget");

  // Learned (Easy), then forgotten and relearned three times: Again on a learned card = one lapse.
  const ratings = [4, 1, 4, 1, 4, 1, 4];
  const start = Date.now() - ratings.length * 60_000;
  const reviews = ratings.map((rating, i) => ({ id: `smoke-hard-${i}-${start}`, cardId: `${word.id}:recog`, rating, reviewedAt: start + i * 60_000 }));
  await api("/reviews", me, { method: "POST", body: JSON.stringify({ reviews }) });

  const after = (await get<{ words: Word[] }>("/words?lang=lt")).words.find((w) => w.id === word.id);
  check((after?.lapses ?? 0) >= 3, `forgotten 3 times → ${after?.lapses ?? "?"} lapses in «Мои слова»`);
  const hard = (await get<{ cards: { cardId: string; kind: string; item: { id: string } }[] }>("/words/hard?lang=lt")).cards;
  check(hard.some((c) => c.item.id === word.id && c.kind === "recog"), `GET /api/words/hard lists it (${hard.length} hard words)`);
  check((await api("/words/hard?lang=xx", me)).status === 400, "unknown language → 400");
}
