import type { Exercise, Item, Lesson, UkBlock, UkExercise } from "@el/core";
import { tg } from "./telegram";

export type Lang = "lt" | "es" | "fr";
/** `learning`: new words not learned yet («Учить новые слова»); they are not part of `due`. */
/** `langs`: the languages this learner studies; `needsSetup`: a personal copy whose setup wizard isn't answered yet. */
export interface Session { day: string; reviewsToday: number; newToday: number; due: number; learning: number; known: Partial<Record<Lang, number>>; langs: Lang[]; needsSetup: boolean; course: boolean; esCourse?: boolean; strictLetters: boolean }
/** check: a Spanish word skipped as known («Уже знаю» / placement), here as a spot-check (docs/ES-PLAN.md P5). */
export interface WordCard { cardId: string; kind: "recog" | "forms" | "prod" | "ctx" | "dict" | `conj-${string}`; lang: Lang; item: Item; check?: boolean }
/** Grammar exercise card (lt-g-0001:cloze1), created when a lesson is marked done. */
export interface ClozeCard { cardId: string; kind: "cloze"; lang: Lang; lessonId: string; lessonTitle: string; exercise: Exercise }
/** A learner's own mistake (saved by the AI tutor/feedback), reviewed as "how is it right?". */
export interface FixCard { cardId: string; kind: "fix"; lang: Lang; mistake: { original: string; corrected: string; explanation: string } }
export type QueueCard = WordCard | ClozeCard | FixCard;
export type Rating = 1 | 2 | 3 | 4;
interface PendingReview { id: string; cardId: string; rating: Rating; reviewedAt: number }

/** A failed API call: `status` 0 = no answer (offline or timed out); 401 + "expired" = the app was open for over 24 h. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
  get expired() {
    return this.status === 401 && this.message.includes("expired");
  }
}

// A request that never answers (a dropped connection in the Telegram web view) would otherwise freeze the screen
// waiting for it — and the review queue behind it — so every call gives up after `timeoutMs`.
async function call<T>(path: string, init?: RequestInit, timeoutMs = 60_000): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetch(`/api${path}`, {
      ...init,
      signal: abort.signal,
      headers: { "content-type": "application/json", authorization: `tma ${tg?.initData ?? ""}`, ...init?.headers },
    });
    if (!res.ok) throw new ApiError(res.status, `${res.status} ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(0, abort.signal.aborted ? "timeout" : String(e));
  } finally {
    clearTimeout(timer);
  }
}

let langs: Lang[] = ["lt", "es", "fr"];
let strict = false;
/** Exam practice: an answer with a missing Lithuanian letter (a for ą) counts as wrong. */
export const strictLetters = () => strict;
/** The learner's languages (from the last session load): screens offer only these. */
export const activeLangs = (): Lang[] => langs;
export const getSession = () =>
  call<Session>("/session").then((s) => {
    langs = s.langs?.length ? s.langs : langs;
    strict = !!s.strictLetters;
    return s;
  });
/** «Повторить» works in short batches; after each one the learner chooses to go on or stop. */
export const REVIEW_BATCH = 10;
export const getQueue = (limit = REVIEW_BATCH) => call<{ cards: QueueCard[] }>(`/queue?limit=${limit}`).then((r) => r.cards);
/** The next new words to learn (meaning cards, oldest first) and how many are waiting in total. */
export const getLearn = (limit = 5) => call<{ cards: WordCard[]; total: number }>(`/learn?limit=${limit}`);

// Answers are kept on the device until the server confirms them, so a bad connection loses nothing.
const PENDING_KEY = "el.pending.v1";
const readPending = (): PendingReview[] => {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? "[]") as PendingReview[];
  } catch {
    return [];
  }
};
const writePending = (xs: PendingReview[]) => {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(xs));
  } catch {
    // storage unavailable: answers are still sent right away
  }
};
let memoryPending: PendingReview[] = readPending();

export function recordReview(cardId: string, rating: Rating) {
  memoryPending.push({ id: crypto.randomUUID(), cardId, rating, reviewedAt: Date.now() });
  writePending(memoryPending);
  void flushReviews();
}

let flushing: Promise<void> | null = null;
export function flushReviews(): Promise<void> {
  if (flushing) return flushing;
  // Nothing to send: return without touching `flushing`. (With nothing pending the async body below would run its
  // `finally` synchronously, before `flushing` is assigned, and leave a finished promise there — every later answer
  // would then stay on the device until the app restarts, and «Учить новые слова» would show the same words again.)
  if (!memoryPending.length) return Promise.resolve();
  const run = (async () => {
    try {
      while (memoryPending.length) {
        const batch = memoryPending.slice(0, 100);
        await call("/reviews", { method: "POST", body: JSON.stringify({ reviews: batch }) });
        const sent = new Set(batch.map((r) => r.id));
        memoryPending = memoryPending.filter((r) => !sent.has(r.id));
        writePending(memoryPending);
      }
    } catch {
      // offline or server error: keep them and try again on the next answer / app start
    }
  })();
  flushing = run.finally(() => {
    flushing = null;
  });
  return flushing;
}

export const pendingCount = () => memoryPending.length;

export interface PlacementBatch { items: Item[]; remaining: number; stats: { known: number; unknown: number } }
export const getPlacement = (lang: Lang = "lt") => call<PlacementBatch>(`/placement?lang=${lang}`);
export const savePlacement = (results: { itemId: string; known: boolean }[]) =>
  call<{ stats: { known: number; unknown: number } }>("/placement", { method: "POST", body: JSON.stringify({ results }) });

export interface Prefs {
  morning: string;
  evening: string;
  new_per_day: Partial<Record<Lang, number>>;
  max_new_polls: number;
  max_review_polls: number;
  min_day_answers: number;
  reverse: Partial<Record<Lang, boolean>>;
}
export interface Stats {
  day: string;
  streak: number;
  freezes: number;
  best: number;
  todayDone: boolean;
  minAnswers: number;
  known: Partial<Record<Lang, number>>;
  retention30: number | null;
  answers30: number;
  last30: { day: string; reviews: number; done: boolean; paused: boolean }[];
}
export const getStats = () => call<Stats>("/stats");
export const getSettings = () => call<{ prefs: Prefs; timezone: string }>("/settings");
export const saveSettings = (patch: Partial<Prefs>) => call<{ prefs: Prefs }>("/settings", { method: "PUT", body: JSON.stringify(patch) });

export const getInputWeek = () => call<{ week: Partial<Record<Lang, number>>; targetLt: number }>("/input/week");
export interface InputSource { lang: Lang; title: string; url: string; type: string; level: string; note: string }
export const getInputSources = () => call<{ sources: InputSource[] }>("/input/sources");
export const logInput = (b: { lang: Lang; minutes: number; kind: string; title?: string }) =>
  call<{ week: Partial<Record<Lang, number>> }>("/input", { method: "POST", body: JSON.stringify(b) });
export const reportItem = (b: { itemId?: string; cardId?: string; text?: string }) =>
  call<{ ok: true }>("/report", { method: "POST", body: JSON.stringify(b) });

export interface GrammarToday { day: string; lesson: Lesson | null; done: boolean }
export const getGrammarToday = () => call<GrammarToday>("/grammar/today");
export const getLesson = (id: string) => call<{ lesson: Lesson; done: boolean }>(`/grammar/lessons/${encodeURIComponent(id)}`);
/** An extra rule ahead of the rotation (the next not-done lesson; `lang` optional). */
/** «📚 Пройденные правила»: lessons sent as the rule of the day or marked done, newest first (`day`: last time seen). */
export interface SeenLesson { id: string; title: string; cefr: string; lang: Lang; exercises: number; day: string; done: boolean }
export const getGrammarHistory = () => call<{ lessons: SeenLesson[] }>("/grammar/history").then((r) => r.lessons);
export const getNextLesson = (lang?: Lang) => call<{ lesson: Lesson | null }>(`/grammar/next${lang ? `?lang=${lang}` : ""}`);
/** Next new words now instead of tomorrow morning: one daily portion per active language, or `n` of `lang`. */
export const addMoreWords = (b: { lang?: Lang; n?: number } = {}) =>
  call<{ added: number; items: { id: string; text: string }[] }>("/more", { method: "POST", body: JSON.stringify(b) });
export const markLessonDone = (id: string, opts: { cards?: boolean } = {}) =>
  call<{ done: boolean; created: number }>(`/grammar/lessons/${encodeURIComponent(id)}/done`, { method: "POST", body: JSON.stringify(opts) });
export interface DiagnosticLesson { id: string; title: string; cefr: string; exercises: Exercise[] }
export const getGrammarDiagnostic = (lang: Lang) => call<{ lessons: DiagnosticLesson[] }>(`/grammar/diagnostic?lang=${lang}`);

// --- Reading mode
export interface TextSummary { id: string; lang: Lang; cefr: string | null; title: string; topic: string; words: number; read: boolean; own?: true }
export interface ReadingQuestion { q: string; options: string[]; answer: number }
export interface ReadingTextFull { id: string; cefr: string | null; title: string; topic: string; text: string; source?: string; questions: ReadingQuestion[]; own?: true }
export interface ReadingList { texts: TextSummary[]; own: TextSummary[]; level: string; nextId: string | null }
export type ReadingRating = "easy" | "ok" | "hard";
export interface WordInfo {
  source: "glossary" | "cache" | "ai";
  lemma: string;
  pos?: string;
  meaning: string;
  gender?: string;
  gen?: string;
  forms?: { pres: string; past: string };
  note?: string;
  added: boolean;
}
export const getReading = () => call<ReadingList>("/reading");
/** «🗣 Прочитать вслух» (Spanish course texts): the text goes to the bot chat; the next voice message is compared with it. */
export const readAloud = (id: string) => call<{ ok: boolean }>(`/reading/${encodeURIComponent(id)}/aloud`, { method: "POST" });
export const getText = (id: string) => call<{ text: ReadingTextFull; read: boolean }>(`/reading/texts/${encodeURIComponent(id)}`);
const markTextReadNow = (r: ReadResult) =>
  call<{ ok: true; nextLevel: string }>(`/reading/texts/${encodeURIComponent(r.id)}/done`, { method: "POST", body: JSON.stringify(r) }, 15_000);

// A finished text is kept on the device until the server confirms it (like review answers): a failed save is sent again
// on the next start of the reading screen. The server stores it with INSERT OR REPLACE, so sending twice is harmless.
export interface ReadResult { id: string; correct: number; total: number; rating?: ReadingRating }
const READ_KEY = "el.reading-pending.v1";
const readPendingTexts = (): ReadResult[] => {
  try {
    return JSON.parse(localStorage.getItem(READ_KEY) ?? "[]") as ReadResult[];
  } catch {
    return [];
  }
};
const writePendingTexts = (xs: ReadResult[]) => {
  try {
    if (xs.length) localStorage.setItem(READ_KEY, JSON.stringify(xs));
    else localStorage.removeItem(READ_KEY);
  } catch {
    // storage unavailable: the result is only sent right away
  }
};

/** Saves a finished text; on failure it stays queued on the device and the error is thrown for the screen to show. */
export async function markTextRead(r: ReadResult): Promise<void> {
  writePendingTexts([...readPendingTexts().filter((x) => x.id !== r.id), r]);
  await markTextReadNow(r);
  writePendingTexts(readPendingTexts().filter((x) => x.id !== r.id));
}

/** Sends finished texts that didn't reach the server before; returns how many are still waiting. */
export async function flushReadTexts(): Promise<number> {
  for (const r of readPendingTexts()) {
    try {
      await markTextReadNow(r);
      writePendingTexts(readPendingTexts().filter((x) => x.id !== r.id));
    } catch {
      break;
    }
  }
  return readPendingTexts().length;
}
export const addOwnText = (b: { lang: Lang; title?: string; url?: string; text: string }) =>
  call<{ id: string; words: number }>("/reading/own", { method: "POST", body: JSON.stringify(b) });
export const deleteOwnText = (id: string) => call<{ ok: true }>(`/reading/own/${encodeURIComponent(id)}`, { method: "DELETE" });
export const lookupWord = (b: { lang: Lang; word: string; sentence: string; textId: string }) =>
  call<WordInfo>("/reading/lookup", { method: "POST", body: JSON.stringify(b) });
export const addWordToCards = (b: Omit<WordInfo, "source" | "added"> & { lang: Lang; example: string }) =>
  call<{ added: true; itemId: string }>("/reading/cards", { method: "POST", body: JSON.stringify(b) });

// --- setup wizard (personal copies) ---
export type Level = "A0" | "A1" | "A2" | "B1" | "B2";
export type Pace = "light" | "normal" | "intensive";
export interface LanguagePlan { course: "foundation" | "continuing" | "standard"; level: Level; exam?: { level: "A2"; date?: string } }
export interface LearnerProfile { version: 1; timezone: string; main: Lang; pace: Pace; languages: Partial<Record<Lang, LanguagePlan>>; created: string }
export interface PaceInfo { main: number; other: number; lessonsPerWeek: number; minutes: number }
export interface ProfileState {
  copy: boolean;
  profile: LearnerProfile | null;
  rhythm: { morning: string; evening: string; min_day_answers: number };
  timezone: string;
  paces: Record<Pace, PaceInfo>;
}
export const getProfile = () => call<ProfileState>("/profile");
export const saveProfile = (answers: { profile: LearnerProfile; morning: string; evening: string; min_day_answers: number }) =>
  call<{ ok: true }>("/profile", { method: "POST", body: JSON.stringify(answers) });

// --- «Курс»: Lithuanian foundation course (personal copies) and Spanish from the basics (docs/ES-PLAN.md) ---
export type CourseLang = "lt" | "es";
export interface UnitProgress {
  id: string;
  words: { total: number; learned: number; introduced: number };
  lessons: { total: number; done: number };
  texts: { total: number; read: number };
  exams: { total: number; passed: number };
  check: number | null;
  percent: number;
  complete: boolean;
}
export interface CourseUnitSummary { id: string; stage: "sounds" | "A1" | "A2" | "exam"; title: string; topic: number | null; can_do: string[]; progress: UnitProgress }
export interface CourseOverview { lang: CourseLang; units: CourseUnitSummary[]; current: string | null; passPercent: number; checkSize: number }
export interface UnitDetail {
  unit: { id: string; stage: string; title: string; can_do: string[] };
  words: { id: string; text: string; stress: string | null; meaning: string; introduced: boolean; learned: boolean }[];
  lessons: { id: string; title: string; done: boolean }[];
  texts: { id: string; title: string; read: boolean }[];
  /** Writing tasks and speaking situations; `best` = best score 0–3 or null. */
  tasks: { id: string; kind: "writing" | "speaking"; title: string; best: number | null }[];
  listening: { id: string; kind: string; title: string }[];
  exams: { id: string; level: ExamLevel; title: string; passed: boolean }[];
  progress: UnitProgress;
}
export interface ListeningItem {
  id: string;
  kind: string;
  title: string;
  situation: string;
  lines: { speaker: string; text: string }[];
  questions: { q: string; options: string[]; answer: number }[];
}
export const getListening = (id: string) => call<ListeningItem>(`/course/listening/${id}`);
export const getCourse = (lang: CourseLang) => call<CourseOverview>(`/course?lang=${lang}`);
/** Spanish from the basics: the switch. Off → parked Spanish cards come back and new words per day are restored. */
export const getEsCourse = () => call<{ on: boolean; since: number | null }>("/es-course");
export interface ConjVerb { id: string; text: string; stress: string | null; meaning: string; conj: Record<string, string[]> }
/** «⚖️ Трудные пары» unlocked so far (Spanish course). */
export interface ContrastSet { id: string; title: string; unit: string; rule: string; items: { text: string; options: string[]; answer: number; translation: string; why: string }[] }
export const getContrasts = () => call<{ contrasts: ContrastSet[] }>("/es-course/contrasts").then((r) => r.contrasts);
export const getConjVerbs = () => call<{ verbs: ConjVerb[] }>("/es-course/conj").then((r) => r.verbs);
export const setEsCourse = (on: boolean) => call<{ on: boolean; since: number | null }>("/es-course", { method: "PUT", body: JSON.stringify({ on }) });
export const getUnit = (id: string) => call<UnitDetail>(`/course/units/${id}`);
export const saveUnitCheck = (id: string, correct: number, total: number) =>
  call<{ score: number; passed: boolean }>(`/course/units/${id}/check`, { method: "POST", body: JSON.stringify({ correct, total }) });
/** Sends the task to the bot chat; the learner answers there. */
export const startTask = (id: string) => call<{ ok: true }>(`/tasks/${id}/start`, { method: "POST" });
// --- mock exams (foundation course) ---
export type ExamLevel = "A1" | "A2";
export interface ExamQuestion { q: string; options: string[] }
export type ExamRwTask =
  | { kind: "reading" | "gaps"; cefr: ExamLevel; instruction: string; text: string; questions: ExamQuestion[] }
  | { kind: "writing"; cefr: ExamLevel; id: string; title: string; situation: string; prompt: string; words?: [number, number]; checklist: string[] };
export interface ExamContent {
  id: string;
  level: ExamLevel;
  title: string;
  points: { rw: Partial<Record<ExamLevel, number>>; listening: Partial<Record<ExamLevel, number>>; speaking: number };
  pass: { rw: Record<ExamLevel, number>; listening: Record<ExamLevel, number> };
  rw: ExamRwTask[];
  listening: { cefr: ExamLevel; instruction: string; audio: string; questions: ExamQuestion[] }[];
  speaking: { id: string; title: string; situation: string; prompt: string }[];
}
export interface ExamResult { rw: ExamLevel | null; listening: ExamLevel | null; speaking: ExamLevel | null; overall: ExamLevel | null; complete: boolean }
export interface WritingFeedback { score: number; checklist: boolean[]; corrected: string; mistakes: { original: string; corrected: string; explanation: string }[]; comment: string }
export interface ExamAttemptView {
  id: number;
  startedAt: number;
  finishedAt: number | null;
  rw: { points: Record<ExamLevel, number>; answers: (number | null)[][]; correct: number[][]; writing: { text: string; feedback: WritingFeedback; example: string }[] } | null;
  listening: { points: Record<ExamLevel, number>; answers: (number | null)[][]; correct: number[][]; transcripts: { speaker: string; text: string }[][] } | null;
  speaking: { scores: number[] } | null;
  result: ExamResult;
}
export interface ExamState { exam: ExamContent; attempt: ExamAttemptView | null }
export const getExam = (id: string) => call<ExamState>(`/exams/${id}`);
export const startExam = (id: string) => call<ExamState>(`/exams/${id}/start`, { method: "POST" });
export const submitExamRw = (id: string, answers: (number | null)[][], writing: string[]) =>
  call<ExamState>(`/exams/${id}/rw`, { method: "POST", body: JSON.stringify({ answers, writing }) });
export const submitExamListening = (id: string, answers: (number | null)[][]) =>
  call<ExamState>(`/exams/${id}/listening`, { method: "POST", body: JSON.stringify({ answers }) });
/** Sends the speaking situations to the bot chat one by one; the learner answers by voice. */
export const startExamSpeaking = (id: string) => call<{ ok: true }>(`/exams/${id}/speaking`, { method: "POST" });

/** «✍️ Напиши 3–5 предложений» (Spanish units, ES-PLAN P6): AI feedback in Russian; `used` = unit words found in the text. */
export interface UnitPracticeResult {
  feedback: { is_target_language: boolean; corrected: string; mistakes: { original: string; corrected: string; explanation: string }[]; comment: string };
  used: string[];
}
export const practiseUnit = (id: string, text: string) =>
  call<UnitPracticeResult>(`/course/units/${id}/practice`, { method: "POST", body: JSON.stringify({ text }) });
export const markUnitKnown = (id: string) => call<{ progress: UnitProgress }>(`/course/units/${id}/known`, { method: "POST" });

// --- «Мои слова» ---
/** `due`: next review (epoch ms), null = moved out of reviews; `fromReading`: added from a text. */
/** lapses: how many times a learned word was forgotten (FSRS); HARD_LAPSES or more = «😣 трудное». */
export interface MyWord { id: string; text: string; stress: string | null; meaning: string; learned: boolean; due: number | null; fromReading: boolean; lapses: number }
export const HARD_LAPSES = 3;
export const getWords = (lang: Lang) => call<{ words: MyWord[] }>(`/words?lang=${lang}`).then((r) => r.words);
/** «Трудные слова»: meaning cards of the most forgotten words, for a practice drill (answers don't go to FSRS). */
export const getHardWords = (lang: Lang) => call<{ cards: WordCard[] }>(`/words/hard?lang=${lang}`).then((r) => r.cards);
/** A learned word back into «Повторить»: "relearn" = «Плохо помню» (intervals start again), "now" = due now, schedule kept. */
export const wordAgain = (id: string, mode: "relearn" | "now") =>
  call<{ updated: number }>("/words/again", { method: "POST", body: JSON.stringify({ id, mode }) });

// --- Ukrainian grammar section (docs/UK-GRAMMAR-PLAN.md; owner's bot only: 404 in personal copies) ---
export type UkStatus = "closed" | "known" | "open" | "mastered";
export interface UkProgress { status: UkStatus; answered: number; recent: number | null; diag: number | null }
export interface UkBlockSummary extends UkProgress { id: string; title: string; level: string; source: string; exercises: number }
/** `test`: best part-test score (per cent) and whether the part is passed; null = not taken. `due` includes `refresh`
 * (exercises of mastered blocks coming back after a long pause). */
export interface UkMap {
  parts: { part: number; title: string; test: { best: number; passed: boolean } | null; blocks: UkBlockSummary[] }[];
  due: number;
  mistakes: number;
  refresh: number;
  diagnostic: { tested: number; total: number };
}
export interface UkBlockDetail { block: UkBlock; progress: UkProgress; session: number[]; wrong: number[] }
/** One exercise to show: `id` = uk-b-0410:x3. */
export interface UkItem { id: string; exercise: UkExercise; blockTitle?: string }
export type UkMode = "learn" | "review" | "diag" | "test";
export interface UkDiagnostic { part: number; title: string; blocks: { id: string; title: string; diag: number | null; exercises: UkItem[] }[] }
/** null = the section isn't on this deployment (a personal copy). */
export const getUkMap = () =>
  call<UkMap>("/uk").catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });
export const getUkBlock = (id: string, size = 10) => call<UkBlockDetail>(`/uk/blocks/${encodeURIComponent(id)}?size=${size}`);
export const openUkBlock = (id: string) => call<{ ok: true }>(`/uk/blocks/${encodeURIComponent(id)}/open`, { method: "POST" });
export const markUkBlockKnown = (id: string) => call<{ ok: true }>(`/uk/blocks/${encodeURIComponent(id)}/known`, { method: "POST" });
export const getUkReview = (limit = 20) =>
  call<{ cards: { id: string; blockId: string; blockTitle: string; exercise: UkExercise }[] }>(`/uk/review?limit=${limit}`).then((r) =>
    r.cards.map((c): UkItem => ({ id: c.id, exercise: c.exercise, blockTitle: c.blockTitle })),
  );
export const getUkDiagnostic = (part: number) => call<UkDiagnostic>(`/uk/diagnostic?part=${part}`);
export const saveUkDiagnostic = (results: { block: string; correct: number }[]) =>
  call<{ saved: number }>("/uk/diagnostic", { method: "POST", body: JSON.stringify({ results }) });
export const getUkPartTest = (part: number) => call<{ part: number; title: string; items: UkItem[] }>(`/uk/parts/${part}/test`);
export const saveUkPartTest = (part: number, correct: number, total: number) =>
  call<{ score: number; passed: boolean; best: number; partPassed: boolean }>(`/uk/parts/${part}/test`, { method: "POST", body: JSON.stringify({ correct, total }) });
export interface UkCheatRule { rule: string; example: string; blocks: { id: string; title: string; status: UkStatus }[] }
export const getUkCheatsheet = () => call<{ rules: UkCheatRule[] }>("/uk/cheatsheet").then((r) => r.rules);
export const searchUk = (q: string) =>
  call<{ blocks: { id: string; title: string; part: number; source: string }[] }>(`/uk/search?q=${encodeURIComponent(q)}`).then((r) => r.blocks);

// Answers are kept on the device until the server confirms them (like review answers).
interface UkAnswer { id: string; exercise: string; correct: boolean; mode: UkMode; at: number }
const UK_PENDING_KEY = "el.uk-pending.v1";
const readUkPending = (): UkAnswer[] => {
  try {
    return JSON.parse(localStorage.getItem(UK_PENDING_KEY) ?? "[]") as UkAnswer[];
  } catch {
    return [];
  }
};
let ukPending: UkAnswer[] = readUkPending();
const writeUkPending = () => {
  try {
    localStorage.setItem(UK_PENDING_KEY, JSON.stringify(ukPending));
  } catch {
    // storage unavailable: answers are still sent right away
  }
};
let ukFlushing: Promise<void> | null = null;
export function recordUkAnswer(exercise: string, correct: boolean, mode: UkMode) {
  ukPending.push({ id: crypto.randomUUID(), exercise, correct, mode, at: Date.now() });
  writeUkPending();
  void flushUkAnswers();
}
/** Sends the answers waiting on the device; a failure keeps them for the next try. */
export function flushUkAnswers(): Promise<void> {
  if (ukFlushing) return ukFlushing;
  if (!ukPending.length) return Promise.resolve();
  const run = (async () => {
    try {
      while (ukPending.length) {
        const batch = ukPending.slice(0, 100);
        await call("/uk/answers", { method: "POST", body: JSON.stringify({ answers: batch }) });
        const sent = new Set(batch.map((a) => a.id));
        ukPending = ukPending.filter((a) => !sent.has(a.id));
        writeUkPending();
      }
    } catch {
      // offline or server error: keep them
    }
  })();
  ukFlushing = run.finally(() => {
    ukFlushing = null;
  });
  return ukFlushing;
}
