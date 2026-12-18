import { buildQuiz, CONJ_TENSE_IDS, CONJ_TENSES, conjKind, courseItemIds, ctxExamples, dictable, exerciseCardId, formatNewItem, isWholeSentence, inWindow, langOf, localClock, newCard, pickNewItems, type CardJson, type ConjKind, type Item } from "@el/core";
import { ES_COURSE, ITEM_BY_ID, LESSON_BY_ID } from "./content";
import { getPrefs } from "./prefs";
import type { Db } from "./db";
import type { BotContext } from "./feature";
import type { Telegram } from "./telegram";
import { learnerItems, timezone } from "./profile";
import { onEsBasics, syncEsParking } from "./es-course";

const MORNING_WINDOW_MIN = 180; // if the morning cron is missed, still send until 3 h later
const EVENING_WINDOW_MIN = 120;

export type CardKind = "recog" | "forms" | "prod" | "ctx" | "dict" | ConjKind;
export const cardIdFor = (itemId: string, kind: CardKind = "recog") => `${itemId}:${kind}`;

/** Cards to create when an item is introduced: meaning, plus principal forms for verbs that have them. */
export function cardsForItem(item: Item): CardKind[] {
  return item.forms ? ["recog", "forms"] : ["recog"];
}

/** Creates the cards of new items (due now) and counts them as today's new cards. Used by the morning lesson and /more. */
export async function introduceItems(db: Db, items: readonly Item[], now: Date): Promise<void> {
  if (!items.length) return;
  const { day } = localClock(now, timezone());
  const at = now.getTime();
  await db.batch([
    ...items.flatMap((item) => cardsForItem(item).map((k) => db.insertCard(cardIdFor(item.id, k), item.id, langOf(item), newCard(now), at))),
    db.bumpDay(day, "new_cards", items.length),
  ]);
}

/** A meaning card is "known" once it has been answered correctly at least twice and is in review (FSRS state 2). */
const REVERSE_AFTER_REPS = 2;

/**
 * Adds cards that should exist but don't: forms cards for verbs learned before forms were added, and
 * reverse (meaning → word) cards once the meaning card is known, for languages where reverse cards are on.
 */
export async function ensureCards(db: Db, now = new Date()): Promise<number> {
  const [introduced, existing, recog, prefs] = await Promise.all([db.introducedItemIds(), db.cardIds(), db.recogStates(), getPrefs(db)]);
  const states = recog.map((r) => ({ id: r.item_id, c: JSON.parse(r.fsrs) as { reps?: number; state?: number } }));
  const knownMeaning = new Set(states.filter(({ c }) => (c.reps ?? 0) >= REVERSE_AFTER_REPS && c.state === 2).map(({ id }) => id));
  // Spanish course verbs: the conjugation drill starts once the meaning card is past the learning steps (placement
  // «Я это знаю» included — knowing the meaning doesn't mean knowing the forms). Tenses taught by a later unit: not yet.
  const pastSteps = new Set(states.filter(({ c }) => c.state === 2 || c.state === 3).map(({ id }) => id));
  // «Слово в предложении» (ctx): Spanish course words with a usable example, once the meaning is known (like «Обратная»).
  const ctxWords = onEsBasics() && ES_COURSE ? new Set(courseItemIds(ES_COURSE)) : new Set<string>();
  const conjKinds = onEsBasics() ? CONJ_TENSE_IDS.filter((t) => CONJ_TENSES[t].unit === null).map(conjKind) : [];
  const missing = [...introduced].flatMap((id) => {
    const item = ITEM_BY_ID.get(id);
    if (!item) return [];
    const kinds: CardKind[] = [...cardsForItem(item)];
    if (prefs.reverse[langOf(item)] && knownMeaning.has(id)) kinds.push("prod");
    if (ctxWords.has(id) && knownMeaning.has(id) && ctxExamples(item).length) kinds.push("ctx");
    // «🎧 Напиши, что слышишь»: course phrases, once their meaning is known.
    if (ctxWords.has(id) && knownMeaning.has(id) && dictable(item)) kinds.push("dict");
    if (item.conj && pastSteps.has(id)) kinds.push(...conjKinds.filter((k) => item.conj![k.slice(5)]));
    return kinds.filter((k) => !existing.has(cardIdFor(id, k))).map((k) => ({ item, k }));
  });
  // Sentence-building exercises («Переведи», text "___") appended to a lesson already done: their cards, like the others'.
  // A lesson "done with cards" has at least one exercise card; one marked known without cards ({cards: false}) has none.
  const withCards = new Set([...existing].filter((id) => /-g-\d+:cloze\d+$/.test(id)).map((id) => id.slice(0, id.indexOf(":"))));
  const sentences = [...withCards].flatMap((lessonId) => {
    const lesson = LESSON_BY_ID.get(lessonId);
    return (lesson?.exercises ?? []).flatMap((ex, i) => {
      const cardId = exerciseCardId(lessonId, i);
      return isWholeSentence(ex) && !existing.has(cardId) ? [{ cardId, lessonId, lang: lessonId.slice(0, 2) }] : [];
    });
  });
  if (missing.length || sentences.length) {
    await db.batch([
      ...missing.map(({ item, k }) => db.insertCard(cardIdFor(item.id, k), item.id, langOf(item), newCard(now), now.getTime())),
      ...sentences.map((s) => db.insertCard(s.cardId, s.lessonId, s.lang, newCard(now), now.getTime())),
    ]);
  }
  return missing.length + sentences.length;
}

/** Called by the 15-minute cron: morning lesson, evening reminder, then each feature's onTick. */
export async function tick(ctx: BotContext): Promise<string> {
  const core = await coreTick(ctx.db, ctx.tg, ctx.ownerId, ctx.webAppUrl, ctx.now);
  if (core === "paused") return core; // holiday: no feature sends anything either
  const done = [core];
  const { FEATURES } = await import("./features");
  for (const f of FEATURES) {
    try {
      const r = await f.onTick?.(ctx);
      if (r) done.push(`${f.id}:${r}`);
    } catch (err) {
      console.error(`tick ${f.id} failed`, err); // one feature's failure must not stop the others
    }
  }
  return done.join(" ");
}

async function coreTick(db: Db, tg: Telegram, chatId: string, webAppUrl: string, now: Date): Promise<string> {
  const { day, hhmm } = localClock(now, timezone());
  const [prefs, today] = await Promise.all([getPrefs(db), db.getDay(day)]);
  if (today.paused) return "paused";

  if (inWindow(hhmm, prefs.morning, MORNING_WINDOW_MIN) && (await db.claimDayFlag(day, "morning_sent"))) {
    await sendMorning(db, tg, chatId, webAppUrl, now);
    return "morning";
  }

  if (inWindow(hhmm, prefs.evening, EVENING_WINDOW_MIN)) {
    const left = prefs.min_day_answers - today.reviews;
    if (left > 0 && !today.evening_sent && (await db.claimDayFlag(day, "evening_sent"))) {
      const text =
        today.reviews === 0
          ? "🔥 Ещё не занимался сегодня. 5 минут в карточках — и день засчитан."
          : `🔥 До зачёта дня осталось ${left} ответов — пара минут в карточках.`;
      await tg.sendMessage(chatId, text, learnButton(webAppUrl));
      return "evening";
    }
  }
  return "idle";
}

export const learnButton = (url: string) => ({ text: "▶ Карточки", url });
/** Opens «Учить новые слова» in the Mini App (Mini App deep link ?screen=learn). */
export const newWordsButton = (url: string) => ({ text: "🆕 Учить новые слова", url: `${url}?screen=learn` });

export async function sendMorning(db: Db, tg: Telegram, chatId: string, webAppUrl: string, now = new Date()): Promise<void> {
  const [introduced, prefs] = await Promise.all([db.introducedItemIds(), getPrefs(db)]);
  const fresh = pickNewItems(learnerItems(), introduced, prefs.new_per_day);
  await ensureCards(db, now);
  await syncEsParking(db, db.raw, now.getTime());
  const due = await db.dueCards(now.getTime(), prefs.max_review_polls, "recog"); // polls test meanings only
  const dueTotal = await db.countDue(now.getTime());

  const lines = [`☀️ <b>Labas rytas!</b> Сегодня: ${fresh.length} новых, ${dueTotal} на повторение.`];
  if (fresh.length) lines.push("", ...fresh.map(formatNewItem));
  else lines.push("", "Новых слов пока нет — нужна следующая партия контента.");
  if (fresh.length > prefs.max_new_polls) lines.push("", `Квизы ниже — по первым ${prefs.max_new_polls} словам, остальные — в карточках ▶`);
  await tg.sendMessage(chatId, lines.join("\n"), fresh.length ? newWordsButton(webAppUrl) : learnButton(webAppUrl));

  // Introduce the new items as cards (due now, so their quiz below counts as the first review).
  await introduceItems(db, fresh, now);

  const quizCards = [...fresh.slice(0, prefs.max_new_polls).map((i) => cardIdFor(i.id)), ...due.map((c) => c.card_id)];
  for (const cardId of new Set(quizCards)) {
    const item = ITEM_BY_ID.get(cardId.split(":")[0]!);
    if (!item) continue; // item removed from content
    const quiz = buildQuiz(item, learnerItems());
    if (quiz.options.length < 2) continue;
    const sent = await tg.sendQuiz(chatId, quiz);
    await db.mapPoll(sent.poll.id, cardId, quiz.correctIndex, Date.now()).run();
  }
}

export type { CardJson };
