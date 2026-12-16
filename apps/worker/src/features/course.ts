// «Курс» in the Mini App: the Lithuanian foundation course (docs/EXTENSION-PLAN.md §6.3, learners on it in a personal
// copy) and Spanish from the basics (docs/ES-PLAN.md, the `es_course` switch). `?lang=lt|es` picks one; a course the
// learner doesn't follow gets 404.
//   GET/PUT /api/es-course               the Spanish switch: {on} → {on, since}
//   GET  /api/es-course/conj             «🔁 Спряжение»: verbs with tables from the reached units the learner has met
//   GET  /api/course                     units with progress and the current unit
//   GET  /api/course/units/:id           one unit: words, lessons, texts with their state
//   POST /api/course/units/:id/check     {correct, total} → unit-check score (best is kept)
//   GET  /api/course/listening/:id       a listening dialogue or announcement (audio /audio/lt/<id>.mp3)
//   POST /api/course/units/:id/known     «Я это знаю»: words marked known (as in placement), lessons done without cards,
//                                        the unit counted as passed
import { currentUnit, PASS_PERCENT, UNIT_CHECK_SIZE, unitProgress, type Course, type CourseLang } from "@el/core";
import { Hono, type Context } from "hono";
import { EXAM_BY_ID, ITEM_BY_ID, LESSON_BY_ID, LISTENING_BY_ID, TASK_BY_ID, TEXT_BY_ID } from "../content";
import { Db } from "../db";
import { courseFor, esCourseSince, onEsBasics, reachedContent, switchEsCourse, syncEsParking, unitState } from "../es-course";
import type { Feature } from "../feature";
import { onFoundation } from "../profile";
import { savePlacement } from "./placement";
import { bestScores } from "./tasks";

/** A unit id names its course (es-u01 → Spanish); else `?lang=lt|es`; else the Lithuanian foundation course if on, else Spanish. */
const langOf = (c: Context): CourseLang => {
  const unit = /\/course\/units\/([^/]+)/.exec(c.req.path)?.[1];
  if (unit) return unit.startsWith("es-") ? "es" : "lt";
  const q = c.req.query("lang");
  return q === "lt" || q === "es" ? q : onFoundation() ? "lt" : "es";
};
const courseOf = (c: Context): Course => courseFor(langOf(c), onFoundation())!;

const api = new Hono<{ Bindings: Env }>();

api.use("/course/*", async (c, next) => (courseFor(langOf(c), onFoundation()) ? next() : c.json({ error: "no course" }, 404)));
api.use("/course", async (c, next) => (courseFor(langOf(c), onFoundation()) ? next() : c.json({ error: "no course" }, 404)));

/** Spanish from the basics: the switch (Mini App ⚙️). Off → parked Spanish cards are back, new words per day restored. */
api.get("/es-course", (c) => c.json({ on: onEsBasics(), since: esCourseSince() }));
api.put("/es-course", async (c) => {
  const body = await c.req.json<{ on?: unknown }>().catch(() => ({}) as { on?: unknown });
  if (typeof body.on !== "boolean") return c.json({ error: "on must be true or false" }, 400);
  const db = new Db(c.env.DB);
  await switchEsCourse(db, body.on);
  await syncEsParking(db, c.env.DB);
  return c.json({ on: onEsBasics(), since: esCourseSince() });
});

/** «🔁 Спряжение» (free practice, not scheduled): verbs with tables from the reached units that the learner has met. */
api.get("/es-course/conj", async (c) => {
  if (!onEsBasics()) return c.json({ error: "no course" }, 404);
  const db = new Db(c.env.DB);
  const [reached, introduced] = await Promise.all([reachedContent(db, c.env.DB), db.introducedItemIds()]);
  const verbs = reached.flatMap((id) => {
    const it = ITEM_BY_ID.get(id);
    return it?.conj && introduced.has(id) ? [{ id, text: it.text, stress: it.stress ?? null, meaning: it.meaning.ru ?? it.meaning.en ?? "", conj: it.conj }] : [];
  });
  return c.json({ verbs });
});

api.get("/course", async (c) => {
  const course = courseOf(c);
  const state = await unitState(new Db(c.env.DB), c.env.DB, course);
  const units = course.units.map((u) => ({ id: u.id, stage: u.stage, title: u.title, topic: u.topic ?? null, can_do: u.can_do, progress: unitProgress(u, state) }));
  return c.json({ lang: langOf(c), units, current: currentUnit(units.map((u) => u.progress)), passPercent: PASS_PERCENT, checkSize: UNIT_CHECK_SIZE });
});

api.get("/course/units/:id", async (c) => {
  const course = courseOf(c);
  const u = course.units.find((x) => x.id === c.req.param("id"));
  if (!u) return c.json({ error: "unknown unit" }, 404);
  const state = await unitState(new Db(c.env.DB), c.env.DB, course);
  const words = [...u.phrases, ...u.words].flatMap((id) => {
    const it = ITEM_BY_ID.get(id);
    return it ? [{ id, text: it.text, stress: it.stress ?? null, meaning: it.meaning.ru ?? it.meaning.en ?? "", introduced: state.introduced.has(id), learned: state.learned.has(id) }] : [];
  });
  const lessons = u.lessons.map((id) => ({ id, title: LESSON_BY_ID.get(id)?.title ?? id, done: state.lessonsDone.has(id) }));
  const texts = u.texts.map((id) => ({ id, title: TEXT_BY_ID.get(id)?.title ?? id, read: state.textsRead.has(id) }));
  const best = await bestScores(c.env.DB);
  const tasks = u.tasks.flatMap((id) => {
    const t = TASK_BY_ID.get(id);
    return t ? [{ id, kind: t.kind, title: t.title, best: best.get(id) ?? null }] : [];
  });
  const listening = u.listening.flatMap((id) => {
    const l = LISTENING_BY_ID.get(id);
    return l ? [{ id, kind: l.kind, title: l.title }] : [];
  });
  const exams = u.exams.flatMap((id) => {
    const e = EXAM_BY_ID.get(id);
    return e ? [{ id, level: e.level, title: e.title, passed: state.examsPassed.has(id) }] : [];
  });
  return c.json({ unit: { id: u.id, stage: u.stage, title: u.title, can_do: u.can_do }, words, lessons, texts, tasks, listening, exams, progress: unitProgress(u, state) });
});

/** One listening item: situation, lines (shown after answering), questions; audio at /audio/lt/<id>.mp3. */
api.get("/course/listening/:id", (c) => {
  const l = LISTENING_BY_ID.get(c.req.param("id"));
  return l ? c.json(l) : c.json({ error: "unknown listening" }, 404);
});

api.post("/course/units/:id/check", async (c) => {
  const u = courseOf(c).units.find((x) => x.id === c.req.param("id"));
  if (!u) return c.json({ error: "unknown unit" }, 404);
  const body = await c.req.json<{ correct?: number; total?: number }>().catch(() => ({}) as { correct?: number; total?: number });
  const total = Number(body.total), correct = Number(body.correct);
  if (!Number.isInteger(total) || !Number.isInteger(correct) || total < 1 || total > 50 || correct < 0 || correct > total) {
    return c.json({ error: "correct and total must be whole numbers, 0 ≤ correct ≤ total ≤ 50" }, 400);
  }
  const score = Math.round((correct / total) * 100);
  await c.env.DB.prepare(
    "INSERT INTO course_check (unit_id, best, last, checked_at) VALUES (?, ?, ?, ?) ON CONFLICT(unit_id) DO UPDATE SET best = MAX(best, excluded.best), last = excluded.last, checked_at = excluded.checked_at",
  )
    .bind(u.id, score, score, Date.now())
    .run();
  return c.json({ score, passed: score >= PASS_PERCENT });
});

api.post("/course/units/:id/known", async (c) => {
  const course = courseOf(c);
  const u = course.units.find((x) => x.id === c.req.param("id"));
  if (!u) return c.json({ error: "unknown unit" }, 404);
  const db = new Db(c.env.DB);
  const now = new Date();
  await savePlacement(db, [...u.phrases, ...u.words].map((itemId) => ({ itemId, known: true })), now);
  if (u.lessons.length) {
    await db.batch(u.lessons.map((id) => c.env.DB.prepare("INSERT OR IGNORE INTO grammar_done (lesson_id, done_at) VALUES (?, ?)").bind(id, now.getTime())));
  }
  // «Я это знаю» counts as a passed unit check, so the unit is complete even if its texts weren't read.
  await c.env.DB.prepare(
    "INSERT INTO course_check (unit_id, best, last, checked_at) VALUES (?, 100, 100, ?) ON CONFLICT(unit_id) DO UPDATE SET best = 100, last = 100, checked_at = excluded.checked_at",
  )
    .bind(u.id, now.getTime())
    .run();
  return c.json({ progress: unitProgress(u, await unitState(db, c.env.DB, course)) });
});

export const course: Feature = { id: "course", api };
