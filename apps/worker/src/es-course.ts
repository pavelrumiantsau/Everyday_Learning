// Spanish from the basics (docs/ES-PLAN.md): the switch, course progress and parking of Spanish cards.
//
// Switch: setting `es_course` = {on, since, prev}. The owner's deployment (no stored setting, not a copy) is switched on at
// its first request (learner, 2026-12-16: "enable it right away"): new words become ES 8 / LT 0 per day, and the previous
// numbers are kept in `prev`, so switching off restores them. A personal copy stays off unless it switches it on.
//
// Parking (learner's decision, ES-PLAN §2): while on, Spanish cards outside the units reached so far get due = ES_PARKED
// (FSRS JSON untouched, «отложено» in «Мои слова»). When their unit is reached they come back due now — a check of a word
// met before the course. Switching off puts every parked card back to its FSRS due date.
import { courseLang, localClock, reachedUnits, unitContentIds, unitProgress, type Course, type CourseLang, type UnitState } from "@el/core";
import { COURSE, ES_COURSE } from "./content";
import type { Db } from "./db";
import { examsPassed } from "./features/exams";
import { getPrefs, updatePrefs } from "./prefs";
import { timezone } from "./profile";

const KEY = "es_course";
/** Start of the owner's course: 2026-12-17 00:00 in Vilnius. */
const DEFAULT_SINCE = Date.UTC(2026, 11, 16, 22);
/** Due date of a parked card: 2101-01-01, above words.ts RETIRED_FROM (2100), never equal to a real due date. */
export const ES_PARKED = Date.UTC(2101, 0, 1);
/** New words per day while the course is on (≈ 20 minutes a day with reviews and one step). */
const COURSE_NEW_PER_DAY = { es: 8, lt: 0 };

interface Saved { on: boolean; since?: number; prev?: { es?: number; lt?: number } }

let since: number | null = null;

/** Loads the switch for this request; the owner's deployment is switched on the first time. */
export async function loadEsCourse(db: Db, copy: boolean): Promise<void> {
  if (!ES_COURSE) {
    since = null;
    return;
  }
  let saved = await db.getSetting<Saved>(KEY);
  if (!saved && !copy) saved = await switchEsCourse(db, true, DEFAULT_SINCE);
  since = saved?.on ? (saved.since ?? DEFAULT_SINCE) : null;
}

/** Turns the course on or off (Mini App ⚙️, smoke). Returns the saved setting. */
export async function switchEsCourse(db: Db, on: boolean, at = Date.now()): Promise<Saved> {
  const old = await db.getSetting<Saved>(KEY);
  if (on && old?.on) return old;
  if (!on && old && !old.on) return old;
  const prefs = await getPrefs(db);
  let saved: Saved;
  if (on) {
    saved = { on: true, since: at, prev: { es: prefs.new_per_day.es, lt: prefs.new_per_day.lt } };
    await updatePrefs(db, { new_per_day: COURSE_NEW_PER_DAY });
  } else {
    saved = { on: false };
    if (old?.prev) await updatePrefs(db, { new_per_day: old.prev });
  }
  await db.setSetting(KEY, saved).run();
  since = on && ES_COURSE ? saved.since! : null;
  return saved;
}

/** The Spanish course is on (and its map exists). */
export const onEsBasics = () => since !== null;
/** When the Spanish course started (epoch ms), or null. */
export const esCourseSince = () => since;

/** The course of a language, if this learner follows it. LT: the foundation course of a copy; ES: the switch above. */
export function courseFor(lang: CourseLang, onFoundation: boolean): Course | null {
  if (lang === "lt") return onFoundation ? COURSE : null;
  return onEsBasics() ? ES_COURSE : null;
}

/**
 * Progress state of a course. Spanish counts a word as learned only when it was answered since the course started, so
 * words met in the old flow (the learner rates their level as ~0) don't complete a unit on their own.
 */
export async function unitState(db: Db, d1: D1Database, course: Course): Promise<UnitState> {
  const es = courseLang(course) === "es" && since !== null;
  const [introduced, learned, lessons, texts, checks, passed] = await Promise.all([
    db.introducedItemIds(),
    es ? learnedSince(d1, since!) : db.learnedItemIds(),
    d1.prepare("SELECT lesson_id FROM grammar_done").all<{ lesson_id: string }>(),
    d1.prepare("SELECT DISTINCT text_id FROM reading_done").all<{ text_id: string }>(),
    d1.prepare("SELECT unit_id, best FROM course_check").all<{ unit_id: string; best: number }>(),
    examsPassed(d1),
  ]);
  return {
    introduced,
    learned,
    lessonsDone: new Set(lessons.results.map((r) => r.lesson_id)),
    textsRead: new Set(texts.results.map((r) => r.text_id)),
    checks: new Map(checks.results.map((r) => [r.unit_id, r.best])),
    examsPassed: passed,
  };
}

/** Spanish items whose meaning card is learned and was answered at or after `from`. */
async function learnedSince(d1: D1Database, from: number): Promise<Set<string>> {
  const { results } = await d1
    .prepare("SELECT item_id FROM card_state WHERE card_id LIKE 'es-%:recog' AND json_extract(fsrs, '$.state') IN (2, 3) AND json_extract(fsrs, '$.last_review') >= ?")
    .bind(new Date(from).toISOString())
    .all<{ item_id: string }>();
  return new Set(results.map((r) => r.item_id));
}

async function reachedEsUnits(db: Db, d1: D1Database) {
  const course = ES_COURSE!;
  const state = await unitState(db, d1, course);
  const progress = course.units.map((u) => unitProgress(u, state));
  const { results } = await d1
    .prepare("SELECT DISTINCT item_id FROM card_state WHERE lang = 'es' AND introduced_at >= ?")
    .bind(since)
    .all<{ item_id: string }>();
  return reachedUnits(course, progress, new Set(results.map((r) => r.item_id)));
}

/** Ids of the Spanish units reached so far (course on). */
export async function reachedEsUnitIds(db: Db, d1: D1Database): Promise<Set<string>> {
  return new Set((await reachedEsUnits(db, d1)).map((u) => u.id));
}

/** Words, phrases and lessons of the Spanish units reached so far (course on). */
export async function reachedContent(db: Db, d1: D1Database): Promise<string[]> {
  return unitContentIds(await reachedEsUnits(db, d1));
}

/**
 * Spanish course texts (the `texts` of units in basics.yaml) not to offer in «Чтение» / «Текст дня» yet: those of units
 * the learner hasn't reached, or all of them while the course is off. They still open from their unit page.
 */
export async function hiddenEsTexts(db: Db, d1: D1Database): Promise<Set<string>> {
  const all = ES_COURSE?.units.flatMap((u) => u.texts) ?? [];
  if (!all.length) return new Set();
  const reached = onEsBasics() ? new Set((await reachedEsUnits(db, d1)).flatMap((u) => u.texts)) : new Set<string>();
  return new Set(all.filter((id) => !reached.has(id)));
}

/**
 * Spanish lessons a rule may come from while the course is on: only those of the units reached so far, so rules keep
 * pace with the words and never run into the old (English, B1) lessons. Null when the course is off (no limit).
 */
export async function esRuleLessonIds(db: Db, d1: D1Database): Promise<Set<string> | null> {
  if (!onEsBasics()) return null;
  return new Set((await reachedContent(db, d1)).filter((id) => id.startsWith("es-g-")));
}

/** Spanish course content: words, phrases and lessons (their cloze cards). Mistake cards and own words are never parked. */
const PARKABLE = "(item_id LIKE 'es-w-%' OR item_id LIKE 'es-p-%' OR item_id LIKE 'es-g-%')";

/** «Уже знаю» / placement words checked per day (docs/ES-PLAN.md P5). */
export const SPOT_CHECKS = 3;
const SPOT_KEY = "es_spot_check_day";
/** A meaning card whose only answer was «Уже знаю» / placement «знаю» (Easy on a new card): in Review after one answer. */
export const SKIPPED_SQL = "card_id LIKE '%:recog' AND json_extract(fsrs, '$.state') = 2 AND json_extract(fsrs, '$.reps') = 1";

/**
 * Spot-check of known words (ES-PLAN P5): once a local day (the first time there is one to check), while the course is on, up to SPOT_CHECKS Spanish words the
 * learner skipped as known (and not parked) are made due now, so they come in «Повторить» marked «🎯 Проверка». FSRS JSON
 * is untouched: a "Помню" is an ordinary early review; a miss is Again, and the word is learned like any other.
 */
export async function spotCheckKnown(db: Db, d1: D1Database, now = Date.now()): Promise<void> {
  if (!onEsBasics()) return;
  const { day } = localClock(new Date(now), timezone());
  if ((await db.getSetting<string>(SPOT_KEY)) === day) return;
  const picked = await d1
    .prepare(
      `UPDATE card_state SET due = ? WHERE card_id IN (SELECT card_id FROM card_state WHERE lang = 'es' AND ${SKIPPED_SQL}
       AND due > ? AND due < ? ORDER BY RANDOM() LIMIT ?)`,
    )
    .bind(now, now, ES_PARKED, SPOT_CHECKS)
    .run();
  if (picked.meta.changes > 0) await db.setSetting(SPOT_KEY, day).run();
}

/**
 * Brings card due dates in line with the switch: on → cards outside the reached units parked, cards of reached units that
 * were parked due now; off → every parked card back to its FSRS due date. Run before reading due cards.
 */
export async function syncEsParking(db: Db, d1: D1Database, now = Date.now()): Promise<void> {
  if (!onEsBasics()) {
    await d1
      .prepare("UPDATE card_state SET due = CAST(strftime('%s', json_extract(fsrs, '$.due')) AS INTEGER) * 1000 WHERE due = ?")
      .bind(ES_PARKED)
      .run();
    return;
  }
  const active = JSON.stringify(await reachedContent(db, d1));
  await d1.batch([
    d1.prepare(`UPDATE card_state SET due = ? WHERE lang = 'es' AND due < ? AND ${PARKABLE} AND item_id NOT IN (SELECT value FROM json_each(?))`).bind(ES_PARKED, ES_PARKED, active),
    d1.prepare("UPDATE card_state SET due = ? WHERE due = ? AND item_id IN (SELECT value FROM json_each(?))").bind(now, ES_PARKED, active),
  ]);
}
