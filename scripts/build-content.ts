// Validates content/**/*.yaml and config/{schedule,milestones,sources}.yaml, then writes the JSON the Worker bundles.
// Usage: pnpm build:content        (validate + write)
//        pnpm content:validate     (validate only; used in CI)
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative as relativePath } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { Contrast, ContrastFile, Course, CONJ_TENSES, courseItemIds, esStressed, Exam, ItemFile, Lesson, ListeningFile, Milestones, ReadingText, Schedule, Sources, TaskFile, UkBlock, UkCheatSheet, type Exam as ExamT, type Item, type Listening, type Task, type UkCheatSheet as UkCheatSheetT } from "../packages/core/src/index.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const checkOnly = process.argv.includes("--check");
// Always "/" (the folder checks below match content/<lang>/<kind>/), also on Windows.
const relative = (from: string, to: string) => relativePath(from, to).replaceAll("\\", "/");

function yamlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? yamlFiles(join(dir, e.name)) : e.name.endsWith(".yaml") ? [join(dir, e.name)] : [],
  );
}

const errors: string[] = [];
const items: Item[] = [];
const seen = new Map<string, string>();

// A word that mixes Latin and Cyrillic letters is always a typo (e.g. "dėmесio" typed with Russian "е", "с").
const MIXED_SCRIPT = /[\p{Script=Latin}][\p{Script=Cyrillic}]|[\p{Script=Cyrillic}][\p{Script=Latin}]/u;
for (const file of yamlFiles(join(root, "content"))) {
  const rel = relative(root, file);
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const word of line.match(/[\p{L}\p{M}]+/gu) ?? []) {
        if (MIXED_SCRIPT.test(word)) errors.push(`${rel}:${i + 1}: "${word}" mixes Latin and Cyrillic letters`);
      }
    });
}

const isGrammar = (rel: string) => /^content\/[a-z]{2}\/grammar\//.test(rel);
const isReading = (rel: string) => /^content\/[a-z]{2}\/reading\//.test(rel);
const isCourse = (rel: string) => /^content\/[a-z]{2}\/course\//.test(rel);
const isTasks = (rel: string) => /^content\/[a-z]{2}\/tasks\//.test(rel);
const isListening = (rel: string) => /^content\/[a-z]{2}\/listening\//.test(rel);
const isExam = (rel: string) => /^content\/[a-z]{2}\/exams\//.test(rel);
/** Ukrainian grammar section (docs/UK-GRAMMAR-PLAN.md): its own format, never part of the vocabulary or lessons. */
const isUk = (rel: string) => rel.startsWith("content/uk/");
const STRESS_FILE = "content/lt/stress.yaml";
/** Russian meanings and notes for Spanish course words (docs/ES-PLAN.md §2), merged like the stress marks. */
const ES_RU_FILE = "content/es/ru.yaml";
const ES_CONJ_FILE = "content/es/conjugations.yaml";
const ES_EXAMPLES_FILE = "content/es/examples-ru.yaml";
const ES_CONTRASTS_FILE = "content/es/course/contrasts.yaml";

for (const file of yamlFiles(join(root, "content")).sort()) {
  const rel = relative(root, file);
  if (isGrammar(rel) || isReading(rel) || isCourse(rel) || isTasks(rel) || isListening(rel) || isExam(rel) || isUk(rel) || rel === STRESS_FILE || rel === ES_RU_FILE || rel === ES_CONJ_FILE || rel === ES_EXAMPLES_FILE) continue; // see below
  const result = ItemFile.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${rel}: [${issue.path.join(".")}] ${issue.message}`);
    continue;
  }
  for (const item of result.data) {
    if (!rel.startsWith(`content/${item.id.slice(0, 2)}/`)) errors.push(`${rel}: ${item.id} is in the wrong language folder`);
    const dup = seen.get(item.id);
    if (dup) errors.push(`${rel}: duplicate id ${item.id} (also in ${dup})`);
    seen.set(item.id, rel);
    items.push(item);
  }
}

// Stress marks for Lithuanian words (content/lt/stress.yaml, word → stressed form; see scripts/stress.py).
// Kept apart from the batch files so regenerating a batch doesn't lose them; an item's own `stress` wins.
{
  const stripAccents = (s: string) => s.normalize("NFD").replace(/[̀́̃]/g, "").normalize("NFC");
  let stress: Record<string, unknown> = {};
  try {
    stress = (parse(readFileSync(join(root, STRESS_FILE), "utf8")) ?? {}) as Record<string, unknown>;
  } catch {
    stress = {}; // no file yet
  }
  const ltByText = new Map(items.filter((i) => i.id.startsWith("lt-")).map((i) => [i.text, i]));
  for (const [word, stressed] of Object.entries(stress)) {
    if (typeof stressed !== "string" || !stressed.trim()) errors.push(`${STRESS_FILE}: "${word}" needs a stressed form`);
    else if (stripAccents(stressed.normalize("NFC")) !== word.normalize("NFC")) errors.push(`${STRESS_FILE}: "${stressed}" is not "${word}" with stress marks`);
    else {
      const item = ltByText.get(word);
      if (!item) errors.push(`${STRESS_FILE}: "${word}" is not a Lithuanian course word`);
      else item.stress ??= stressed.normalize("NFC");
    }
  }
}

// Russian meanings of Spanish words (content/es/ru.yaml: id → "meaning" or {meaning, note}). Kept apart from the batch
// files so regenerating a batch doesn't lose them; the English meaning stays. Spanish course words need one.
{
  let ru: Record<string, unknown> = {};
  try {
    ru = (parse(readFileSync(join(root, ES_RU_FILE), "utf8")) ?? {}) as Record<string, unknown>;
  } catch {
    ru = {}; // no file yet
  }
  const byId = new Map(items.map((i) => [i.id, i]));
  const cyrillic = /[а-яё]/i;
  for (const [id, v] of Object.entries(ru)) {
    const entry = typeof v === "string" ? { meaning: v } : (v as { meaning?: unknown; note?: unknown } | null);
    const item = byId.get(id);
    if (!item || !id.startsWith("es-")) errors.push(`${ES_RU_FILE}: ${id} is not a Spanish item`);
    else if (typeof entry?.meaning !== "string" || !cyrillic.test(entry.meaning)) errors.push(`${ES_RU_FILE}: ${id} needs a Russian meaning`);
    else if (entry.note !== undefined && (typeof entry.note !== "string" || !entry.note.trim())) errors.push(`${ES_RU_FILE}: ${id}: the note must be text`); // may be only Spanish forms
    else {
      item.meaning = { ...item.meaning, ru: entry.meaning.trim() };
      if (typeof entry.note === "string") item.note = { ...item.note, ru: entry.note.trim() };
    }
  }
}

// Grammar lessons: one lesson per file in content/<lang>/grammar/.
const lessons: Lesson[] = [];
const lessonOrder = new Map<string, string>();
for (const file of yamlFiles(join(root, "content")).sort()) {
  const rel = relative(root, file);
  if (!isGrammar(rel) || isUk(rel)) continue;
  const result = Lesson.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${rel}: [${issue.path.join(".")}] ${issue.message}`);
    continue;
  }
  const lesson = result.data;
  if (!rel.startsWith(`content/${lesson.id.slice(0, 2)}/`)) errors.push(`${rel}: ${lesson.id} is in the wrong language folder`);
  const dup = seen.get(lesson.id);
  if (dup) errors.push(`${rel}: duplicate id ${lesson.id} (also in ${dup})`);
  seen.set(lesson.id, rel);
  const orderKey = `${lesson.id.slice(0, 2)}:${lesson.order}`;
  const sameOrder = lessonOrder.get(orderKey);
  if (sameOrder) errors.push(`${rel}: order ${lesson.order} is already used by ${sameOrder}`);
  lessonOrder.set(orderKey, lesson.id);
  lessons.push(lesson);
}

// Reading texts: one text per file in content/<lang>/reading/ (PLAN §6.6).
const texts: ReadingText[] = [];
for (const file of yamlFiles(join(root, "content")).sort()) {
  const rel = relative(root, file);
  if (!isReading(rel)) continue;
  const result = ReadingText.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${rel}: [${issue.path.join(".")}] ${issue.message}`);
    continue;
  }
  const text = result.data;
  if (!rel.startsWith(`content/${text.id.slice(0, 2)}/`)) errors.push(`${rel}: ${text.id} is in the wrong language folder`);
  const dup = seen.get(text.id);
  if (dup) errors.push(`${rel}: duplicate id ${text.id} (also in ${dup})`);
  seen.set(text.id, rel);
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const g of text.glossary) {
    if (!g.item) continue;
    const it = byId.get(g.item);
    if (!it) errors.push(`${rel}: glossary "${g.word}" points to unknown item ${g.item}`);
    else if (it.text !== g.lemma) errors.push(`${rel}: glossary "${g.word}" (lemma ${g.lemma}) points to ${g.item}, which is "${it.text}"`);
  }
  texts.push(text);
}

// Writing tasks and speaking situations (foundation course): content/lt/tasks/*.yaml, a list per file.
const tasks: Task[] = [];
for (const file of yamlFiles(join(root, "content")).sort()) {
  const rel = relative(root, file);
  if (!isTasks(rel)) continue;
  const result = TaskFile.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${rel}: [${issue.path.join(".")}] ${issue.message}`);
    continue;
  }
  for (const t of result.data) {
    const dup = seen.get(t.id);
    if (dup) errors.push(`${rel}: duplicate id ${t.id} (also in ${dup})`);
    seen.set(t.id, rel);
    tasks.push(t);
  }
}

// Listening practice (foundation course): content/lt/listening/*.yaml, a list per file.
const listening: Listening[] = [];
for (const file of yamlFiles(join(root, "content")).sort()) {
  const rel = relative(root, file);
  if (!isListening(rel)) continue;
  const result = ListeningFile.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${rel}: [${issue.path.join(".")}] ${issue.message}`);
    continue;
  }
  for (const l of result.data) {
    const dup = seen.get(l.id);
    if (dup) errors.push(`${rel}: duplicate id ${l.id} (also in ${dup})`);
    seen.set(l.id, rel);
    listening.push(l);
  }
}

// Mock exams (foundation course): content/lt/exams/<nnnn>-<slug>.yaml, one per file. Writing tasks and speaking
// situations are tasks of content/lt/tasks with the exam's level or lower, used by one exam only and in no course unit.
const exams: ExamT[] = [];
const examTaskUse = new Map<string, string>();
for (const file of yamlFiles(join(root, "content")).sort()) {
  const rel = relative(root, file);
  if (!isExam(rel)) continue;
  const result = Exam.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${rel}: [${issue.path.join(".")}] ${issue.message}`);
    continue;
  }
  const e = result.data;
  const dup = seen.get(e.id);
  if (dup) errors.push(`${rel}: duplicate id ${e.id} (also in ${dup})`);
  seen.set(e.id, rel);
  const refs = [...e.rw.flatMap((t) => (t.kind === "writing" ? [{ id: t.task, kind: "writing", cefr: t.cefr }] : [])), ...e.speaking.map((id) => ({ id, kind: "speaking", cefr: undefined }))];
  for (const r of refs) {
    const t = tasks.find((x) => x.id === r.id);
    if (!t) errors.push(`${rel}: unknown task ${r.id}`);
    else if (t.kind !== r.kind) errors.push(`${rel}: ${r.id} is not a ${r.kind} task`);
    else if ((r.cefr && t.cefr !== r.cefr) || (e.level === "A1" && t.cefr !== "A1")) errors.push(`${rel}: ${r.id} is ${t.cefr}, doesn't fit here`);
    const other = examTaskUse.get(r.id);
    if (other) errors.push(`${rel}: ${r.id} is also used by ${other}`);
    examTaskUse.set(r.id, e.id);
  }
  exams.push(e);
}

// Foundation course (docs/EXTENSION-PLAN.md §6.8): explained in Russian only — colleagues may not know Ukrainian or Belarusian.
const NOT_FOR_FOUNDATION = /украин|белорус|ukrain|belarus/i;
for (const x of [...items, ...lessons, ...texts, ...tasks, ...listening, ...exams] as { id: string; track?: string }[]) {
  if (x.track === "foundation" && NOT_FOR_FOUNDATION.test(JSON.stringify(x))) {
    errors.push(`${x.id}: foundation content mentions Ukrainian/Belarusian (Russian-only comparisons, EXTENSION-PLAN §6.8)`);
  }
}

// The same word must not be taught twice (e.g. two batches picking different forms of one lemma).
const byText = new Map<string, string>();
for (const item of items) {
  // Lithuanian: end punctuation doesn't make a different item ("viso gero" = "Viso gero!"). Spanish/French keep the
  // original rule (their phrasebook has e.g. "Santé !" next to the word "santé" on purpose).
  const text = item.text.normalize("NFC").toLowerCase();
  const key = `${item.id.slice(0, 2)}:${item.id.startsWith("lt-") ? text.replace(/[.!?…]+$/u, "").trim() : text}`;
  const other = byText.get(key);
  if (other) errors.push(`duplicate word "${item.text}": ${other} and ${item.id}`);
  else byText.set(key, item.id);
}

// Course maps (Lithuanian foundation: docs/EXTENSION-PLAN.md §6.7; Spanish from the basics: docs/ES-PLAN.md §3): every id
// must exist and be of the right kind.
let courseNote = "";
function loadCourse(file: string, expectedId: Course["id"]): Course | null {
  let raw: string;
  try {
    raw = readFileSync(join(root, file), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  const result = Course.safeParse(parse(raw));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${file}: [${issue.path.join(".")}] ${issue.message}`);
    return null;
  }
  const course = result.data;
  if (course.id !== expectedId) errors.push(`${file}: id must be ${expectedId}`);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const lessonIds = new Set(lessons.map((l) => l.id));
  const textIds = new Set(texts.map((t) => t.id));
  let noStress = 0;
  for (const u of course.units) {
    for (const id of u.words) {
      const it = itemById.get(id);
      if (!it) errors.push(`${file}: ${u.id}: unknown word ${id}`);
      else if (it.type !== "word") errors.push(`${file}: ${u.id}: ${id} is not a word`);
      else if (!it.stress && id.startsWith("lt-")) noStress++;
    }
    for (const id of u.phrases) if (itemById.get(id)?.type !== "phrase") errors.push(`${file}: ${u.id}: unknown phrase ${id}`);
    for (const id of u.lessons) if (!lessonIds.has(id)) errors.push(`${file}: ${u.id}: unknown lesson ${id}`);
    for (const id of u.texts) if (!textIds.has(id)) errors.push(`${file}: ${u.id}: unknown text ${id}`);
    for (const id of u.tasks) if (!tasks.some((t) => t.id === id)) errors.push(`${file}: ${u.id}: unknown task ${id}`);
    for (const id of u.listening) if (!listening.some((l) => l.id === id)) errors.push(`${file}: ${u.id}: unknown listening ${id}`);
    for (const id of u.exams) if (!exams.some((e) => e.id === id)) errors.push(`${file}: ${u.id}: unknown exam ${id}`);
    for (const id of u.tasks) if (examTaskUse.has(id)) errors.push(`${file}: ${u.id}: ${id} belongs to the mock exam ${examTaskUse.get(id)}`);
  }
  // Spanish course words are shown with Russian meanings (ES-PLAN §2): an English-only item would break the unit check.
  if (course.id === "es-basics") {
    for (const u of course.units) {
      for (const id of [...u.phrases, ...u.words]) if (itemById.get(id) && !itemById.get(id)!.meaning.ru) errors.push(`${file}: ${u.id}: ${id} has no Russian meaning`);
    }
  }
  const words = course.units.reduce((n, u) => n + u.words.length, 0);
  // Stress marks are required for every LT course word once phase E is done (EXTENSION-PLAN §6.6); until then: a count.
  courseNote += `, ${course.id}: ${course.units.length} units, ${words} words${noStress ? ` (${noStress} without stress marks)` : ""}`;
  return course;
}
const course = loadCourse("content/lt/course/foundation.yaml", "lt-foundation");
const esCourse = loadCourse("content/es/course/basics.yaml", "es-basics");
// Conjugation tables of Spanish course verbs (content/es/conjugations.yaml, from Wiktionary via scripts/es-conj.py).
if (esCourse) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const inCourse = new Set(courseItemIds(esCourse));
  const tables = (parse(readFileSync(join(root, ES_CONJ_FILE), "utf8")) ?? {}) as Record<string, Record<string, unknown>>;
  for (const [id, tenses] of Object.entries(tables)) {
    const item = byId.get(id);
    if (!item || item.pos !== "verb" || !inCourse.has(id)) {
      errors.push(`${ES_CONJ_FILE}: ${id} is not a verb of the Spanish course`);
      continue;
    }
    for (const [tense, forms] of Object.entries(tenses ?? {})) {
      if (!(tense in CONJ_TENSES)) errors.push(`${ES_CONJ_FILE}: ${id}: unknown tense "${tense}" (${Object.keys(CONJ_TENSES).join(", ")})`);
      else if (!Array.isArray(forms) || forms.length !== 6 || !forms.every((f) => typeof f === "string" && f.trim())) errors.push(`${ES_CONJ_FILE}: ${id}.${tense} needs 6 forms`);
      else (item.conj ??= {})[tense] = forms.map((f: string) => f.normalize("NFC"));
    }
  }
}

// «⚖️ Трудные пары» (content/es/course/contrasts.yaml): unique ids, unlocking unit in the Spanish course.
let esContrasts: Contrast[] = [];
if (esCourse && existsSync(join(root, ES_CONTRASTS_FILE))) {
  const r = ContrastFile.safeParse(parse(readFileSync(join(root, ES_CONTRASTS_FILE), "utf8")) ?? []);
  if (!r.success) errors.push(...r.error.issues.map((i) => `${ES_CONTRASTS_FILE}: ${i.path.join(".")}: ${i.message}`));
  else {
    esContrasts = r.data;
    const units = new Set(esCourse.units.map((u) => u.id));
    const seen = new Set<string>();
    for (const c of esContrasts) {
      if (seen.has(c.id)) errors.push(`${ES_CONTRASTS_FILE}: duplicate id ${c.id}`);
      seen.add(c.id);
      if (!units.has(c.unit)) errors.push(`${ES_CONTRASTS_FILE}: ${c.id}: unit ${c.unit} is not in the Spanish course`);
    }
    courseNote += `, ${esContrasts.length} contrasts (${esContrasts.reduce((n, c) => n + c.items.length, 0)} sentences)`;
  }
}

// More examples for Spanish course words, translated into Russian (content/es/examples-ru.yaml, scripts/es-examples.py):
// they come first, then the item's own Russian-translated ones; English-translated examples are dropped for these words.
if (esCourse) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const inCourse = new Set(courseItemIds(esCourse));
  const cyr = /[а-яё]/i;
  const extra = (parse(readFileSync(join(root, ES_EXAMPLES_FILE), "utf8")) ?? {}) as Record<string, unknown>;
  for (const [id, list] of Object.entries(extra)) {
    const item = byId.get(id);
    if (!item || !inCourse.has(id)) {
      errors.push(`${ES_EXAMPLES_FILE}: ${id} is not a word of the Spanish course`);
      continue;
    }
    const ok = Array.isArray(list) && list.every((e) => e && typeof e.text === "string" && e.text.trim() && typeof e.translation === "string" && cyr.test(e.translation) && /^tatoeba:\d+$/.test(e.source ?? ""));
    if (!ok) {
      errors.push(`${ES_EXAMPLES_FILE}: ${id}: each example needs text, a Russian translation and source: tatoeba:<id>`);
      continue;
    }
    const seen = new Set<string>();
    const first = item.examples[0]?.text;
    item.examples = [...(list as Item["examples"]), ...item.examples.filter((e) => cyr.test(e.translation))].filter((e) => !seen.has(e.source ?? e.text) && !!seen.add(e.source ?? e.text));
    if (first !== undefined && item.examples[0]?.text !== first) item.ex_audio = false; // the "ex" mp3 says the old sentence
  }
}

// Spanish course words show their stress (underlined vowel, packages/core/src/es-stress.ts) — the learner is a beginner.
if (esCourse) {
  const byId = new Map(items.map((i) => [i.id, i]));
  for (const id of courseItemIds(esCourse)) {
    const item = byId.get(id);
    const marked = item && esStressed(item.text);
    if (item && marked !== item.text) item.stress ??= marked;
  }
}

// Ukrainian grammar blocks: content/uk/blocks/<part>/<id>-<slug>.yaml, one block per file (docs/UK-GRAMMAR-PLAN.md §5).
const ukBlocks: UkBlock[] = [];
const UK_CHEATSHEET_FILE = "content/uk/cheatsheet.yaml";
/** Checked exceptions for scripts/uk-vesum.py (not bundled). */
const UK_VESUM_ALLOW_FILE = "content/uk/vesum-allow.yaml";
for (const file of yamlFiles(join(root, "content")).sort()) {
  const rel = relative(root, file);
  if (!isUk(rel) || rel === UK_CHEATSHEET_FILE || rel === UK_VESUM_ALLOW_FILE) continue;
  if (!/^content\/uk\/blocks\/\d{2}\/uk-b-\d{4}-[a-z0-9-]+\.yaml$/.test(rel)) {
    errors.push(`${rel}: Ukrainian blocks live in content/uk/blocks/<part>/<id>-<slug>.yaml`);
    continue;
  }
  const result = UkBlock.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${rel}: [${issue.path.join(".")}] ${issue.message}`);
    continue;
  }
  const b = result.data;
  if (!rel.startsWith(`content/uk/blocks/${b.id.slice(5, 7)}/${b.id}-`)) errors.push(`${rel}: file name and folder must match ${b.id}`);
  const dup = seen.get(b.id);
  if (dup) errors.push(`${rel}: duplicate id ${b.id} (also in ${dup})`);
  seen.set(b.id, rel);
  ukBlocks.push(b);
}
ukBlocks.sort((a, b) => a.id.localeCompare(b.id));

// Cheat sheet (Appendix A of the course): every linked block must exist.
let ukCheatSheet: UkCheatSheetT = [];
try {
  const result = UkCheatSheet.safeParse(parse(readFileSync(join(root, UK_CHEATSHEET_FILE), "utf8")));
  if (!result.success) {
    for (const issue of result.error.issues) errors.push(`${UK_CHEATSHEET_FILE}: [${issue.path.join(".")}] ${issue.message}`);
  } else {
    ukCheatSheet = result.data;
    const ids = new Set(ukBlocks.map((b) => b.id));
    for (const r of ukCheatSheet) for (const id of r.blocks) if (!ids.has(id)) errors.push(`${UK_CHEATSHEET_FILE}: unknown block ${id}`);
  }
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
}

const schedule = Schedule.safeParse(parse(readFileSync(join(root, "config/schedule.yaml"), "utf8")));
if (!schedule.success) {
  for (const issue of schedule.error.issues) errors.push(`config/schedule.yaml: [${issue.path.join(".")}] ${issue.message}`);
} else {
  try {
    new Intl.DateTimeFormat("en", { timeZone: schedule.data.timezone });
  } catch {
    errors.push(`config/schedule.yaml: unknown timezone "${schedule.data.timezone}"`);
  }
}

const milestones = Milestones.safeParse(parse(readFileSync(join(root, "config/milestones.yaml"), "utf8")));
if (!milestones.success) {
  for (const issue of milestones.error.issues) errors.push(`config/milestones.yaml: [${issue.path.join(".")}] ${issue.message}`);
}

const sources = Sources.safeParse(parse(readFileSync(join(root, "config/sources.yaml"), "utf8")));
if (!sources.success) {
  for (const issue of sources.error.issues) errors.push(`config/sources.yaml: [${issue.path.join(".")}] ${issue.message}`);
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n  ${errors.join("\n  ")}`);
  process.exit(1);
}

const counts = Object.entries(
  items.reduce<Record<string, number>>((acc, i) => ((acc[i.id.slice(0, 2)] = (acc[i.id.slice(0, 2)] ?? 0) + 1), acc), {}),
)
  .map(([l, n]) => `${l}: ${n}`)
  .join(", ");
console.log(`✓ ${items.length} items (${counts}), ${lessons.length} grammar lessons, ${texts.length} reading texts, ${tasks.length} tasks, ${listening.length} listening, ${exams.length} mock exams${courseNote}, ${ukBlocks.length} Ukrainian blocks (${ukBlocks.reduce((n, b) => n + b.exercises.length, 0)} exercises), schedule OK`);

if (!checkOnly) {
  const out = join(root, "apps/worker/src/generated");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "content.json"), JSON.stringify(items));
  writeFileSync(join(out, "schedule.json"), JSON.stringify(schedule.data));
  writeFileSync(join(out, "milestones.json"), JSON.stringify(milestones.data));
  writeFileSync(join(out, "grammar.json"), JSON.stringify(lessons));
  writeFileSync(join(out, "reading.json"), JSON.stringify(texts));
  writeFileSync(join(out, "sources.json"), JSON.stringify(sources.data));
  writeFileSync(join(out, "course.json"), JSON.stringify(course));
  writeFileSync(join(out, "es-course.json"), JSON.stringify(esCourse));
  writeFileSync(join(out, "es-contrasts.json"), JSON.stringify(esContrasts));
  writeFileSync(join(out, "tasks.json"), JSON.stringify(tasks));
  writeFileSync(join(out, "listening.json"), JSON.stringify(listening));
  writeFileSync(join(out, "exams.json"), JSON.stringify(exams));
  writeFileSync(join(out, "uk.json"), JSON.stringify(ukBlocks));
  writeFileSync(join(out, "uk-cheatsheet.json"), JSON.stringify(ukCheatSheet));
  console.log(`→ ${relative(root, out)}/{content,schedule,milestones,grammar,reading,sources,course,es-course,tasks,listening,exams,uk,uk-cheatsheet}.json`);
}
