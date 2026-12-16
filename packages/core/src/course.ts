// Course maps: units in order, each pointing to existing content ids (words, phrases, lessons, texts) plus a can-do list.
// - Lithuanian foundation course (docs/EXTENSION-PLAN.md §6.3–§6.7): content/lt/course/foundation.yaml. Only learners with
//   `lt.course: foundation` follow it; the original plan never sees it.
// - Spanish from the basics (docs/ES-PLAN.md): content/es/course/basics.yaml, unit ids prefixed `es-` (s01 → es-s01) so
//   that unit checks never collide with the Lithuanian ones. On when the `es_course` setting is on.
// Validated by scripts/build-content.ts.
import { z } from "zod";

export const COURSE_STAGES = ["sounds", "A1", "A2", "exam"] as const;
export type CourseStage = (typeof COURSE_STAGES)[number];

export const COURSE_IDS = ["lt-foundation", "es-basics"] as const;
export type CourseId = (typeof COURSE_IDS)[number];
export type CourseLang = "lt" | "es";

export const CourseUnit = z.object({
  /** s01… sounds, u01–u24 units, e01… exam stage (Spanish: es-s01, es-u01). Stable: progress and checks are stored by it. */
  id: z.string().regex(/^(es-)?(s|u|e)\d{2}$/, "unit id must look like u01 (Spanish: es-u01)"),
  stage: z.enum(COURSE_STAGES),
  /** Russian, shown in the Mini App. */
  title: z.string().trim().min(1).max(80),
  /** Number of the official A2 topic (1 identity … 12 services), if the unit has one. */
  topic: z.number().int().min(1).max(12).optional(),
  words: z.array(z.string().regex(/^(lt|es)-w-\d{4}$/)).default([]),
  phrases: z.array(z.string().regex(/^(lt|es)-p-\d{4}$/)).default([]),
  lessons: z.array(z.string().regex(/^(lt|es)-g-\d{4}$/)).default([]),
  texts: z.array(z.string().regex(/^(lt|es)-r-\d{4}$/)).default([]),
  /** Writing tasks (lt-t-…) and speaking situations (lt-s-…), content/lt/tasks. Optional for completing the unit. */
  tasks: z.array(z.string().regex(/^lt-(t|s)-\d{4}$/)).default([]),
  /** Listening dialogues and announcements (lt-l-…), content/lt/listening. Optional for completing the unit. */
  listening: z.array(z.string().regex(/^lt-l-\d{4}$/)).default([]),
  /** Mock exams (lt-x-…), content/lt/exams. Passing one at its level completes the unit. */
  exams: z.array(z.string().regex(/^lt-x-\d{4}$/)).default([]),
  /** «Я могу…» statements in Russian. */
  can_do: z.array(z.string().trim().min(3).max(120)).max(8).default([]),
});
export type CourseUnit = z.infer<typeof CourseUnit>;

/** The course's language: "lt" for lt-foundation, "es" for es-basics. */
export const courseLang = (c: { id: CourseId }): CourseLang => c.id.slice(0, 2) as CourseLang;

export const Course = z
  .object({
    id: z.enum(COURSE_IDS),
    units: z.array(CourseUnit).min(1),
  })
  .superRefine((c, ctx) => {
    const lang = courseLang(c);
    const ids = new Set<string>();
    const where = new Map<string, string>();
    c.units.forEach((u, i) => {
      if (ids.has(u.id)) ctx.addIssue({ code: "custom", path: ["units", i, "id"], message: `duplicate unit ${u.id}` });
      ids.add(u.id);
      if (u.id.startsWith("es-") !== (lang === "es")) ctx.addIssue({ code: "custom", path: ["units", i, "id"], message: `unit ids of ${c.id} ${lang === "es" ? "start" : "don't start"} with es-` });
      for (const id of [...u.words, ...u.phrases, ...u.lessons, ...u.texts, ...u.tasks, ...u.listening, ...u.exams]) {
        if (!id.startsWith(`${lang}-`)) ctx.addIssue({ code: "custom", path: ["units", i], message: `${id} is not ${lang} content` });
        const other = where.get(id);
        if (other) ctx.addIssue({ code: "custom", path: ["units", i], message: `${id} is in ${other} and ${u.id}` });
        where.set(id, u.id);
      }
    });
  });
export type Course = z.infer<typeof Course>;

/** Words and phrases of the course in unit order. */
export const courseItemIds = (c: Course): string[] => c.units.flatMap((u) => [...u.phrases, ...u.words]);

/** Items reordered for a foundation learner: course words and phrases in unit order first, then everything else as before. */
export function courseItemOrder<T extends { id: string }>(items: readonly T[], c: Course): T[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const first = courseItemIds(c).flatMap((id) => byId.get(id) ?? []);
  const inCourse = new Set(first.map((i) => i.id));
  return [...first, ...items.filter((i) => !inCourse.has(i.id))];
}

/**
 * New items while a course replaces a language's plan (Spanish from the basics): that language's items are only the
 * course's, in unit order, first; other languages keep their items and order. Words outside the course wait (parked).
 */
export function courseOnlyItems<T extends { id: string }>(items: readonly T[], c: Course): T[] {
  const prefix = `${courseLang(c)}-`;
  const byId = new Map(items.map((i) => [i.id, i]));
  return [...courseItemIds(c).flatMap((id) => byId.get(id) ?? []), ...items.filter((i) => !i.id.startsWith(prefix))];
}

/**
 * Lessons with the `order` a course learner follows: the course's lessons in unit order (1, 2, …), then the other lessons
 * of the course's language in their own order after them. Lessons of other languages keep theirs.
 */
export function courseLessonOrder<L extends { id: string; order: number }>(lessons: readonly L[], c: Course): L[] {
  const prefix = `${courseLang(c)}-`;
  const pos = new Map(c.units.flatMap((u) => u.lessons).map((id, i) => [id, i + 1]));
  return lessons.map((l) => {
    if (!l.id.startsWith(prefix)) return l;
    const p = pos.get(l.id);
    return { ...l, order: p ?? 10_000 + l.order };
  });
}

export interface UnitState {
  /** Words and phrases with a card (being learned or learned). */
  introduced: ReadonlySet<string>;
  /** Words and phrases whose meaning card is past the learning steps (FSRS Review state). */
  learned: ReadonlySet<string>;
  lessonsDone: ReadonlySet<string>;
  textsRead: ReadonlySet<string>;
  /** Best unit-check score in % by unit id. */
  checks: ReadonlyMap<string, number>;
  /** Mock exams passed at their level (A1 exam with A1, A2 exam with A2). */
  examsPassed: ReadonlySet<string>;
}

export interface UnitProgress {
  id: string;
  words: { total: number; learned: number; introduced: number };
  lessons: { total: number; done: number };
  texts: { total: number; read: number };
  exams: { total: number; passed: number };
  check: number | null;
  /** 0–100: learned words, done lessons, read texts and passed mock exams together. */
  percent: number;
  /** Everything learned, done and read, or a unit check ≥ PASS_PERCENT. */
  complete: boolean;
}

export const UNIT_CHECK_SIZE = 10;
export const PASS_PERCENT = 80;

export function unitProgress(u: CourseUnit, s: UnitState): UnitProgress {
  const items = [...u.phrases, ...u.words];
  const words = { total: items.length, learned: items.filter((id) => s.learned.has(id)).length, introduced: items.filter((id) => s.introduced.has(id)).length };
  const lessons = { total: u.lessons.length, done: u.lessons.filter((id) => s.lessonsDone.has(id)).length };
  const texts = { total: u.texts.length, read: u.texts.filter((id) => s.textsRead.has(id)).length };
  const exams = { total: u.exams.length, passed: u.exams.filter((id) => s.examsPassed.has(id)).length };
  const parts = words.total + lessons.total + texts.total + exams.total;
  const doneParts = words.learned + lessons.done + texts.read + exams.passed;
  const percent = parts ? Math.round((doneParts / parts) * 100) : 0;
  const check = s.checks.get(u.id) ?? null;
  return { id: u.id, words, lessons, texts, exams, check, percent, complete: (parts > 0 && doneParts === parts) || (check ?? 0) >= PASS_PERCENT };
}

const hasContent = (p: UnitProgress) => p.words.total + p.lessons.total + p.texts.total + p.exams.total > 0;

/** The unit to work on: the first one with content that isn't complete (units still without content are skipped). */
export function currentUnit(progress: readonly UnitProgress[]): string | null {
  return (progress.find((p) => hasContent(p) && !p.complete) ?? [...progress].reverse().find(hasContent))?.id ?? null;
}

/**
 * Units the learner has reached: every unit up to the current one, and up to the furthest unit with an item introduced
 * since the course started (`introducedSince`), so words already met are never hidden again. In map order.
 */
export function reachedUnits(c: Course, progress: readonly UnitProgress[], introducedSince: ReadonlySet<string>): CourseUnit[] {
  const cur = currentUnit(progress);
  let last = cur ? c.units.findIndex((u) => u.id === cur) : c.units.length - 1;
  c.units.forEach((u, i) => {
    if (i > last && [...u.phrases, ...u.words].some((id) => introducedSince.has(id))) last = i;
  });
  return c.units.slice(0, last + 1);
}

/** Item and lesson ids of the given units (the ones whose cards are active while a course parks the rest). */
export const unitContentIds = (units: readonly CourseUnit[]): string[] => units.flatMap((u) => [...u.phrases, ...u.words, ...u.lessons]);
