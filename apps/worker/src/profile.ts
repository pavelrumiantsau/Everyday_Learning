// The learner's profile (docs/EXTENSION-PLAN.md §5), loaded once at the start of every webhook, API request and cron run.
// One deployment = one learner, so keeping it in module state is safe: every request of this Worker sees the same learner.
// No stored profile (the owner's deployment) = null = today's plan, with the time zone from config/schedule.yaml.
import { courseItemOrder, courseLessonOrder, courseOnlyItems, newItemsFor, newPerDayFor, Profile, visibleTo, type SetupAnswers } from "@el/core";
import { learnerProfileFor, type LearnerProfile, type TargetLang } from "@el/llm";
import { COURSE, ES_COURSE, ITEMS, LESSONS, SCHEDULE } from "./content";
import type { Db } from "./db";
import { loadEsCourse, onEsBasics } from "./es-course";
import { isCopy } from "./owner";
import { updatePrefs } from "./prefs";

const KEY = "profile";
let current: Profile | null = null;
let tz = SCHEDULE.timezone;

/** The learner's time zone (IANA name). */
export const timezone = () => tz;
/** The learner's profile, or null for the original plan. */
export const currentProfile = () => current;

/** Loads the profile; with `env` also the Spanish course switch (es-course.ts), which every entry point passes. */
export async function loadProfile(db: Db, env?: Env): Promise<Profile | null> {
  const saved = Profile.safeParse(await db.getSetting<unknown>(KEY));
  current = saved.success ? saved.data : null;
  tz = current?.timezone ?? SCHEDULE.timezone;
  if (env) await loadEsCourse(db, isCopy(env));
  return current;
}

/** On the Lithuanian foundation course (the course map exists). */
export const onFoundation = () => !!COURSE && current?.languages.lt?.course === "foundation";

/**
 * Vocabulary this learner can get as new cards, in the order they come: course units first on the foundation course;
 * no Lithuanian A1–A2 past A2 (`newItemsFor`).
 */
export const learnerItems = () => {
  const items = onFoundation() ? courseItemOrder(visibleTo(ITEMS, current), COURSE!) : newItemsFor(visibleTo(ITEMS, current), current);
  // Spanish from the basics: new Spanish words only from the course, in unit order (docs/ES-PLAN.md).
  return onEsBasics() ? courseOnlyItems(items, ES_COURSE!) : items;
};

/** Grammar lessons this learner can get; on the foundation course Lithuanian lessons follow the units. */
export const learnerLessons = () => {
  const lessons = onFoundation() ? courseLessonOrder(visibleTo(LESSONS, current), COURSE!) : visibleTo(LESSONS, current);
  return onEsBasics() ? courseLessonOrder(lessons, ES_COURSE!) : lessons;
};

/** The AI tutor's picture of the learner for a language: the original one without a profile, else by the chosen level. */
export const aiProfile = (lang: TargetLang): LearnerProfile => learnerProfileFor(lang, current?.languages[lang]?.level ?? (current ? "A1" : null));

/** A copy whose owner hasn't answered the setup wizard yet: no lessons until then. */
export const needsSetup = (env: Env) => isCopy(env) && current === null;

/** Saves the wizard's answers: the profile, plus the daily rhythm and new words per day in the existing prefs. */
export async function saveSetup(db: Db, answers: SetupAnswers): Promise<{ ok: true } | { ok: false; error: string }> {
  const prefs = await updatePrefs(db, {
    morning: answers.morning,
    evening: answers.evening,
    min_day_answers: answers.min_day_answers,
    new_per_day: newPerDayFor(answers.profile),
  });
  if (!prefs.ok) return prefs;
  await db.setSetting(KEY, answers.profile).run();
  await loadProfile(db);
  return { ok: true };
}
