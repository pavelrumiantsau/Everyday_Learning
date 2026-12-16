// «Курс»: the Lithuanian foundation course of a personal copy (docs/EXTENSION-PLAN.md §6.3) and Spanish from the basics
// (docs/ES-PLAN.md) — units with progress, a unit page (can-do list, words, lessons, texts, listening, tasks, mock exams),
// a 10-question unit check and «Я это знаю». A course the learner doesn't follow is hidden (GET /api/course → 404).
import { Fragment, useEffect, useMemo, useState } from "react";
import { getContrasts, getConjVerbs, getCourse, type ContrastSet, getListening, type ConjVerb, type CourseLang, getUnit, markUnitKnown, practiseUnit, saveUnitCheck, startTask, type CourseOverview, type ListeningItem, type UnitDetail, type UnitPracticeResult } from "../api";
import type { MiniFeature } from "../features";
import { haptic, tg } from "../telegram";
import { ExamScreen } from "./Exam";
import { ConjDrill } from "../screens/ConjReview";
import { NumbersDrill, type NumberLevel } from "../screens/NumbersDrill";
import { ContrastDrill } from "../screens/ContrastDrill";
import { Reader } from "./Reading";

const STAGE: Record<string, string> = { sounds: "Звуки и буквы", A1: "Уровень A1", A2: "Уровень A2", exam: "Экзамен" };

const TITLE: Record<CourseLang, string> = { lt: "Курс литовского", es: "Курс испанского" };
const ABOUT: Record<CourseLang, string> = { lt: "С нуля до экзамена A2.", es: "С нуля до A2: звуки, базовая грамматика, слова по темам." };
const ICON: Record<CourseLang, string> = { lt: "📚", es: "🇪🇸" };
/** The course the screen opens with: set by the home button that was tapped. */
let openLang: CourseLang = "lt";

function HomeEntry({ open }: { open: () => void }) {
  const [courses, setCourses] = useState<CourseOverview[]>([]);
  useEffect(() => {
    // Spanish first: it is the priority while its course is on.
    void Promise.all((["es", "lt"] as const).map((l) => getCourse(l).catch(() => null))).then((cs) => setCourses(cs.filter((c): c is CourseOverview => !!c)));
  }, []);
  return (
    <>
      {courses.map((course) => {
        const units = course.units.filter((u) => u.stage === "A1" || u.stage === "A2");
        const done = units.filter((u) => u.progress.complete).length;
        const current = course.units.find((u) => u.id === course.current);
        return (
          <button key={course.lang} className="secondary row" onClick={() => { openLang = course.lang; open(); }}>
            <span>{ICON[course.lang]} {TITLE[course.lang]}: {current ? current.title : "готов"}</span>
            <span className="hint small">пройдено юнитов: {done} из {units.length} ›</span>
          </button>
        );
      })}
    </>
  );
}

function Screen({ close }: { close: () => void }) {
  const [course, setCourse] = useState<CourseOverview | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lang] = useState<CourseLang>(openLang);
  const [verbs, setVerbs] = useState<ConjVerb[]>([]);
  const [drill, setDrill] = useState(false);
  const [mixed, setMixed] = useState<string[] | null>(null); // unit ids of a «🔀 Смешанная проверка»
  const [numbers, setNumbers] = useState<NumberLevel[] | null>(null); // «🔢 Числа на слух»
  const [contrasts, setContrasts] = useState<ContrastSet[]>([]); // «⚖️ Трудные пары» unlocked so far
  const [contrast, setContrast] = useState<ContrastSet | null>(null);
  const reload = () => getCourse(lang).then(setCourse, (e) => setError(String(e)));
  useEffect(() => {
    void reload();
    if (lang === "es") getConjVerbs().then(setVerbs, () => setVerbs([]));
    if (lang === "es") getContrasts().then(setContrasts, () => setContrasts([]));
  }, []);

  if (drill) return <ConjDrill verbs={verbs} back={() => setDrill(false)} />;
  if (mixed) return <MixedCheck ids={mixed} back={() => setMixed(null)} />;
  if (numbers) return <NumbersDrill levels={numbers} back={() => setNumbers(null)} />;
  if (contrast) return <ContrastDrill set={contrast} back={() => setContrast(null)} />;

  if (unitId) return <UnitScreen id={unitId} passPercent={course?.passPercent ?? 80} checkSize={course?.checkSize ?? 10} back={() => { setUnitId(null); void reload(); }} />;
  if (error) return <main className="screen center hint">{error}</main>;
  if (!course) return <main className="screen center hint">Загрузка…</main>;

  const stages = [...new Set(course.units.map((u) => u.stage))];
  const currentAt = course.units.findIndex((u) => u.id === course.current);
  const reached = (id: string) => {
    const at = course.units.findIndex((u) => u.id === id);
    return at >= 0 && (currentAt < 0 || at <= currentAt);
  };
  // «🔢 Числа на слух» once the numbers unit is reached; prices up to 1000 with u11, years with u12.
  const numberLevels: NumberLevel[] | null = lang === "es" && reached("es-u03")
    ? (["basic", ...(reached("es-u11") ? ["hundreds"] : []), ...(reached("es-u12") ? ["years"] : [])] as NumberLevel[])
    : null;
  return (
    <main className="screen">
      <div className="top-line">
        <h1>{TITLE[lang]}</h1>
        <button className="link" onClick={close}>Закрыть</button>
      </div>
      <p className="hint small">{ABOUT[lang]} Юнит засчитан, когда всё выучено — или проверка юнита на {course.passPercent}%+.</p>
      {verbs.length > 0 && (
        <button className="secondary row" onClick={() => { haptic("tap"); setDrill(true); }}>
          <span>🔁 Спряжение: 10 вопросов</span>
          <span className="hint small">глаголы, которые уже встречались: {verbs.map((v) => v.text).join(", ")} · тренировка, повторения не меняются</span>
        </button>
      )}
      {contrasts.map((x) => (
        <button key={x.id} className="secondary row" onClick={() => { haptic("tap"); setContrast(x); }}>
          <span>⚖️ {x.title}</span>
          <span className="hint small">трудная пара · 10 предложений · тренировка ›</span>
        </button>
      ))}
      {numberLevels && (
        <button className="secondary row" onClick={() => { haptic("tap"); setNumbers(numberLevels); }}>
          <span>🔢 Числа на слух: 10 вопросов</span>
          <span className="hint small">
            числа до 100 и телефоны{numberLevels.includes("hundreds") ? ", цены до 1000" : ""}{numberLevels.includes("years") ? ", годы" : ""} · пиши цифрами · тренировка
          </span>
        </button>
      )}
      {stages.map((stage) => (
        <section key={stage} className="settings-block">
          <h2>{STAGE[stage] ?? stage}</h2>
          {course.units.filter((u) => u.stage === stage).map((u) => (
            <Fragment key={u.id}>
            <button className={`secondary ${u.id === course.current ? "active" : ""}`} onClick={() => { haptic("tap"); setUnitId(u.id); }}>
              <span>{u.progress.complete ? "✅ " : u.id === course.current ? "▶ " : ""}{u.title}</span>
              <span className="hint small">
                {u.progress.words.total + u.progress.lessons.total + u.progress.texts.total + u.progress.exams.total > 0
                  ? u.progress.exams.total > 0 && u.progress.words.total === 0 ? (u.progress.exams.passed ? "сдан" : "пробный экзамен") : `${u.progress.percent}% · слов ${u.progress.words.learned}/${u.progress.words.total}${u.progress.check !== null ? ` · проверка ${u.progress.check}%` : ""}`
                  : "материалы готовятся"}
              </span>
              <span className="progress unit-bar"><span className="bar" style={{ width: `${u.progress.percent}%` }} /></span>
            </button>
            {(() => {
              const block = mixedBlock(course.units.map((x) => x.id), u.id);
              const reached = currentAt < 0 || course.units.findIndex((x) => x.id === u.id) <= currentAt;
              return block && reached ? (
                <button className="secondary row" onClick={() => { haptic("tap"); setMixed(block); }}>
                  <span>🔀 Смешанная проверка: юниты {Number(block[0]!.slice(4))}–{Number(u.id.slice(4))}</span>
                  <span className="hint small">20 вопросов по встреченным словам этих юнитов · тренировка ›</span>
                </button>
              ) : null;
            })()}
            </Fragment>
          ))}
        </section>
      ))}
    </main>
  );
}

function UnitScreen({ id, passPercent, checkSize, back }: { id: string; passPercent: number; checkSize: number; back: () => void }) {
  const [unit, setUnit] = useState<UnitDetail | null>(null);
  const [mode, setMode] = useState<"view" | "check">("view");
  const [listeningId, setListeningId] = useState<string | null>(null);
  const [examId, setExamId] = useState<string | null>(null);
  const [textId, setTextId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = () => getUnit(id).then(setUnit, () => undefined);
  useEffect(() => void reload(), [id]);

  if (!unit) return <main className="screen center hint">Загрузка…</main>;
  if (listeningId) return <ListeningScreen id={listeningId} back={() => setListeningId(null)} />;
  if (textId) return <Reader id={textId} lang={textId.slice(0, 2) as "lt" | "es"} back={() => setTextId(null)} onDone={() => { setTextId(null); void reload(); }} />;
  if (examId) return <ExamScreen id={examId} back={() => { setExamId(null); void reload(); }} />;
  if (mode === "check") return <UnitCheck unit={unit} size={checkSize} passPercent={passPercent} done={() => { setMode("view"); void reload(); }} />;

  const known = async () => {
    haptic("tap");
    setBusy(true);
    try {
      await markUnitKnown(id);
      await reload();
    } finally {
      setBusy(false);
    }
  };
  const doTask = async (taskId: string) => {
    haptic("tap");
    await startTask(taskId);
    tg?.close?.(); // the task is waiting in the chat with the bot
  };
  const p = unit.progress;
  return (
    <main className="screen">
      <div className="top-line">
        <button className="link" onClick={back}>‹ Все юниты</button>
        <span className="hint small">{p.percent}%{p.complete ? " ✅" : ""}</span>
      </div>
      <h1>{unit.unit.title}</h1>
      {unit.unit.can_do.length > 0 && (
        <section className="settings-block">
          <h2>После юнита я могу</h2>
          <ul className="summary-list">{unit.unit.can_do.map((c) => <li key={c}>{c}</li>)}</ul>
        </section>
      )}
      {unit.lessons.length > 0 && (
        <section className="settings-block">
          <h2>Правила</h2>
          <ul className="summary-list">{unit.lessons.map((l) => <li key={l.id}>{l.done ? "✅ " : ""}{l.title}</li>)}</ul>
        </section>
      )}
      {unit.texts.length > 0 && (
        <section className="settings-block">
          <h2>Тексты</h2>
          {unit.texts.map((t) => (
            <button key={t.id} className="secondary row" onClick={() => { haptic("tap"); setTextId(t.id); }}>
              <span>{t.read ? "✅ " : "📖 "}{t.title}</span>
              <span className="hint small">читать ›</span>
            </button>
          ))}
        </section>
      )}
      {unit.unit.id.startsWith("es-") && unit.words.length > 0 && <UnitPractice unit={unit} />}
      {unit.exams.length > 0 && (
        <section className="settings-block">
          <h2>Пробный экзамен</h2>
          {unit.exams.map((e) => (
            <button key={e.id} className="secondary row" onClick={() => { haptic("tap"); setExamId(e.id); }}>
              <span>🎓 {e.title}{e.passed ? " ✅" : ""}</span>
              <span className="hint small">3 части, как на экзамене NŠA ›</span>
            </button>
          ))}
        </section>
      )}
      {unit.listening.length > 0 && (
        <section className="settings-block">
          <h2>Аудирование</h2>
          {unit.listening.map((l) => (
            <button key={l.id} className="secondary row" onClick={() => { haptic("tap"); setListeningId(l.id); }}>
              <span>🎧 {l.title}</span>
              <span className="hint small">послушать и ответить ›</span>
            </button>
          ))}
        </section>
      )}
      {unit.tasks.length > 0 && (
        <section className="settings-block">
          <h2>Задания как на экзамене</h2>
          {unit.tasks.map((t) => (
            <button key={t.id} className="secondary row" onClick={() => void doTask(t.id)}>
              <span>{t.kind === "writing" ? "📝" : "🗣"} {t.title}</span>
              <span className="hint small">{t.best !== null ? `лучший результат ${t.best}/3 · ` : ""}сделать в чате ›</span>
            </button>
          ))}
        </section>
      )}
      {unit.words.length > 0 ? (
        <section className="settings-block">
          <h2>Слова · выучено {p.words.learned} из {p.words.total}</h2>
          <ul className="word-list">
            {unit.words.map((w) => (
              <li key={w.id}>
                <span>{w.learned ? "✅" : w.introduced ? "🆕" : "·"} <b>{w.stress ?? w.text}</b></span>
                <span className="hint">{w.meaning}</span>
              </li>
            ))}
          </ul>
          <p className="hint small">Новые слова приходят каждое утро по порядку юнитов; ✅ — выучено, 🆕 — учится сейчас.</p>
        </section>
      ) : unit.lessons.length + unit.texts.length + unit.exams.length === 0 ? (
        <p className="hint">Материалы этого юнита готовятся — они появятся с обновлением.</p>
      ) : null}
      <div className="spacer" />
      {unit.words.length >= 4 && (
        <button className="button big" onClick={() => { haptic("tap"); setMode("check"); }}>
          Проверка юнита{p.check !== null ? ` (лучший результат ${p.check}%)` : ""}
        </button>
      )}
      {!p.complete && unit.words.length > 0 && (
        <button className="secondary center-text" disabled={busy} onClick={() => void known()}>
          {busy ? "Отмечаю…" : "Я это уже знаю"}
          <span className="hint small">слова юнита не придут как новые, правила отметятся пройденными</span>
        </button>
      )}
    </main>
  );
}

/**
 * «✍️ Напиши 3–5 предложений» (docs/ES-PLAN.md P6): a few of the unit's words and its rules as a hint, the text is checked
 * by the AI (explanations in Russian); mistakes come back in «Повторить» as «✏️ Как правильно?».
 */
function UnitPractice({ unit }: { unit: UnitDetail }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UnitPracticeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Words met so far first (the learner knows them), then the rest of the unit.
  const hint = useMemo(
    () => [...unit.words.filter((w) => w.introduced), ...unit.words.filter((w) => !w.introduced)].slice(0, 8).map((w) => w.stress ?? w.text),
    [unit],
  );
  const send = async () => {
    haptic("tap");
    setBusy(true);
    setError(null);
    try {
      setResult(await practiseUnit(unit.unit.id, text));
      haptic("done");
    } catch {
      setError("Не получилось проверить — попробуй ещё раз чуть позже.");
    } finally {
      setBusy(false);
    }
  };
  const fb = result?.feedback;
  return (
    <section className="settings-block">
      <h2>✍️ Напиши 3–5 предложений</h2>
      <p className="hint small">
        О себе или о своём дне, по-испански, со словами и правилами юнита. Например: {hint.join(", ")}.
        {unit.lessons.length > 0 && <> Правила: {unit.lessons.map((l) => l.title).join("; ")}.</>}
      </p>
      <textarea className="text-input" rows={5} lang="es" placeholder="Me llamo… Soy de…" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="button" disabled={busy || text.trim().length < 10} onClick={() => void send()}>
        {busy ? "Проверяю…" : "Проверить"}
      </button>
      {error && <p className="hint">{error}</p>}
      {fb && !fb.is_target_language && <p className="hint">Это не похоже на испанский — напиши несколько предложений по-испански.</p>}
      {fb?.is_target_language && (
        <div className="answer">
          {fb.comment && <p>{fb.comment}</p>}
          {fb.mistakes.length > 0 ? (
            <>
              <p><b>Исправлено:</b> <i>{fb.corrected}</i></p>
              <ul className="summary-list">
                {fb.mistakes.map((m, i) => (
                  <li key={i}><s>{m.original}</s> → <b>{m.corrected}</b> — {m.explanation}</li>
                ))}
              </ul>
              <p className="hint small">Ошибки сохранены: они придут в «Повторить» как «✏️ Как правильно?».</p>
            </>
          ) : (
            <p>✅ Ошибок нет.</p>
          )}
          {!!result?.used.length && <p className="hint small">Слова юнита в тексте: {result.used.join(", ")}.</p>}
        </div>
      )}
    </section>
  );
}

/** «🔀 Смешанная проверка» (docs/ES-PLAN.md, recycling): after es-u04, u08, … the ids of the last 4 numbered units, else null. */
function mixedBlock(ids: string[], id: string): string[] | null {
  const m = /^es-u(\d\d)$/.exec(id);
  if (!m || Number(m[1]) % 4 !== 0) return null;
  const n = Number(m[1]);
  const block = [n - 3, n - 2, n - 1, n].map((k) => `es-u${String(k).padStart(2, "0")}`);
  return block.every((b) => ids.includes(b)) ? block : null;
}

const MIXED_SIZE = 20;

/**
 * «🔀 Смешанная проверка» of 4 units: words already met there (all of them if fewer than 8 were met), word → meaning and
 * meaning → word in turn. Practice only: nothing is saved; the words missed are listed at the end.
 */
function MixedCheck({ ids, back }: { ids: string[]; back: () => void }) {
  const [units, setUnits] = useState<UnitDetail[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => void Promise.all(ids.map(getUnit)).then(setUnits, () => setError(true)), []);
  const questions = useMemo(() => {
    if (!units) return [];
    const all = units.flatMap((u) => u.words).filter((w) => w.meaning);
    const met = all.filter((w) => w.introduced || w.learned);
    const pool = met.length >= 8 ? met : all;
    return shuffle(pool).slice(0, MIXED_SIZE).map((w, k) => {
      const reverse = k % 2 === 1; // meaning → word
      const label = (o: typeof w) => (reverse ? o.stress ?? o.text : o.meaning);
      const others = shuffle(all.filter((o) => o.id !== w.id && label(o) !== label(w))).slice(0, 3).map(label);
      return { word: w, reverse, prompt: reverse ? w.meaning : w.stress ?? w.text, answer: label(w), options: shuffle([label(w), ...others]) };
    });
  }, [units]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [missed, setMissed] = useState<UnitDetail["words"]>([]);
  const [finished, setFinished] = useState(false);

  if (error) return <main className="screen center"><p className="hint">Не получилось загрузить юниты.</p><button className="button" onClick={back}>Назад</button></main>;
  if (!units) return <main className="screen center hint">Загрузка…</main>;
  const q = questions[i];
  if (finished || !q) {
    return (
      <main className="screen center">
        <h1>{questions.length ? `${questions.length - missed.length} из ${questions.length}` : "Мало слов"}</h1>
        {missed.length > 0 ? (
          <>
            <p className="hint">Повтори эти слова:</p>
            <ul className="word-list">
              {missed.map((w) => (
                <li key={w.id}><b>{w.stress ?? w.text}</b> <span className="hint">{w.meaning}</span></li>
              ))}
            </ul>
          </>
        ) : questions.length ? <p>Всё верно! 🎉</p> : null}
        <button className="button" onClick={back}>К курсу</button>
      </main>
    );
  }
  const pick = (m: string) => {
    if (picked) return;
    const ok = m === q.answer;
    haptic(ok ? "done" : "tap");
    setPicked(m);
    if (!ok) setMissed((xs) => [...xs, q.word]);
    setTimeout(() => {
      setPicked(null);
      if (i + 1 < questions.length) setI(i + 1);
      else setFinished(true);
    }, ok ? 500 : 1200);
  };
  return (
    <main className="screen">
      <div className="top-line">
        <span className="hint small">Смешанная проверка · {i + 1} из {questions.length}</span>
        <button className="link" onClick={back}>Прервать</button>
      </div>
      <div className="progress"><div className="bar" style={{ width: `${((i + 1) / questions.length) * 100}%` }} /></div>
      <div className="card">
        <span className="badge">{q.reverse ? "Как по-испански?" : "Что значит?"}</span>
        <span className="word">{q.prompt}</span>
      </div>
      <div className="answer">
        {q.options.map((m) => (
          <button key={m} className={`secondary center-text ${picked && m === q.answer ? "right" : picked === m ? "wrong-pick" : ""}`} onClick={() => pick(m)}>
            {m}
          </button>
        ))}
      </div>
    </main>
  );
}

const shuffle = <T,>(xs: T[]): T[] => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

/** Word → meaning, 4 options from the unit's own words; the score is saved, the best one counts. */
function UnitCheck({ unit, size, passPercent, done }: { unit: UnitDetail; size: number; passPercent: number; done: () => void }) {
  const questions = useMemo(() => {
    const pool = unit.words.filter((w) => w.meaning);
    return shuffle(pool).slice(0, size).map((w) => {
      const others = shuffle(pool.filter((o) => o.id !== w.id && o.meaning !== w.meaning)).slice(0, 3).map((o) => o.meaning);
      return { word: w, options: shuffle([w.meaning, ...others]) };
    });
  }, [unit, size]);
  const [i, setI] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<{ score: number; passed: boolean } | null>(null);

  const q = questions[i];
  const pick = (m: string) => {
    if (picked || !q) return;
    const ok = m === q.word.meaning;
    haptic(ok ? "done" : "tap");
    setPicked(m);
    const total = correct + (ok ? 1 : 0);
    setTimeout(async () => {
      setPicked(null);
      if (i + 1 < questions.length) {
        setCorrect(total);
        setI(i + 1);
      } else {
        setCorrect(total);
        setResult(await saveUnitCheck(unit.unit.id, total, questions.length).catch(() => ({ score: Math.round((total / questions.length) * 100), passed: false })));
      }
    }, ok ? 500 : 1200);
  };

  if (result) {
    return (
      <main className="screen center">
        <h1>{result.passed ? "Юнит пройден ✅" : `${result.score}%`}</h1>
        <p>{correct} из {questions.length} верно.{result.passed ? "" : ` Для зачёта нужно ${passPercent}% — повтори слова и попробуй снова.`}</p>
        <button className="button" onClick={done}>К юниту</button>
      </main>
    );
  }
  if (!q) return <main className="screen center hint">Мало слов для проверки.</main>;
  return (
    <main className="screen">
      <div className="top-line">
        <span className="hint small">Проверка юнита · {i + 1} из {questions.length}</span>
        <button className="link" onClick={done}>Прервать</button>
      </div>
      <div className="progress"><div className="bar" style={{ width: `${((i + 1) / questions.length) * 100}%` }} /></div>
      <div className="card"><span className="word">{q.word.stress ?? q.word.text}</span></div>
      <div className="answer">
        {q.options.map((m) => (
          <button
            key={m}
            className={`secondary center-text ${picked && m === q.word.meaning ? "right" : picked === m ? "wrong-pick" : ""}`}
            onClick={() => pick(m)}
          >
            {m}
          </button>
        ))}
      </div>
    </main>
  );
}

const MAX_PLAYS = 2; // as on the exam

/** Listening as on the exam: read the situation, play the recording (twice at most), answer, then see the transcript. */
function ListeningScreen({ id, back }: { id: string; back: () => void }) {
  const [item, setItem] = useState<ListeningItem | null>(null);
  const [plays, setPlays] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>([null, null, null]);
  const [playing, setPlaying] = useState<HTMLAudioElement | null>(null);
  useEffect(() => {
    getListening(id).then(setItem, () => undefined);
    return () => playing?.pause();
  }, [id]);
  if (!item) return <main className="screen center hint">Загрузка…</main>;
  const done = answers.every((a) => a !== null);
  const correct = item.questions.filter((q, i) => answers[i] === q.answer).length;
  const play = () => {
    if (plays >= MAX_PLAYS) return;
    haptic("tap");
    playing?.pause();
    const a = new Audio(`/audio/lt/${item.id}.mp3`);
    a.play().catch(() => undefined);
    setPlaying(a);
    setPlays(plays + 1);
  };
  return (
    <main className="screen">
      <div className="top-line">
        <button className="link" onClick={back}>‹ К юниту</button>
        <span className="hint small">прослушиваний: {plays} из {MAX_PLAYS}</span>
      </div>
      <h1>🎧 {item.title}</h1>
      <p className="hint">{item.situation}</p>
      <button className="button big" disabled={plays >= MAX_PLAYS} onClick={play}>
        {plays === 0 ? "▶ Слушать" : plays < MAX_PLAYS ? "▶ Послушать ещё раз" : "Прослушано 2 раза"}
      </button>
      {item.questions.map((q, i) => (
        <section key={i} className="settings-block">
          <p><b>{i + 1}.</b> {q.q}</p>
          <div className="answer">
            {q.options.map((o, j) => (
              <button
                key={j}
                className={`secondary center-text ${answers[i] === null ? "" : j === q.answer ? "right" : answers[i] === j ? "wrong-pick" : ""}`}
                disabled={answers[i] !== null}
                onClick={() => { haptic("tap"); setAnswers(answers.map((a, k) => (k === i ? j : a))); }}
              >
                {o}
              </button>
            ))}
          </div>
        </section>
      ))}
      {done && (
        <section className="settings-block">
          <h2>{correct} из {item.questions.length} верно</h2>
          <div className="lesson-text">
            {item.lines.map((l, i) => (
              <p key={i}><b>{l.speaker}:</b> {l.text}</p>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}

export const courseFeature: MiniFeature = { id: "course", HomeEntry, Screen };
