// «🔢 Числа на слух» (docs/ES-PLAN.md, listening): the device voice says a number, the learner types it in digits.
// What comes depends on the units reached: 0–100 and phone numbers (u03), prices up to 1000 (u11), years (u12).
// Practice only: nothing is saved.
import { esNumber } from "@el/core/numbers";
import { useEffect, useMemo, useRef, useState } from "react";
import { say, useCanSpeak } from "../Audio";
import { haptic } from "../telegram";

export type NumberLevel = "basic" | "hundreds" | "years";
interface Question { digits: string; shown: string; spoken: string; label: string }

const SIZE = 10;
const rnd = (from: number, to: number) => from + Math.floor(Math.random() * (to - from + 1));

function number(from: number, to: number, label: string): Question {
  const n = rnd(from, to);
  return { digits: String(n), shown: String(n), spoken: esNumber(n), label };
}

/** A Spanish mobile number (6xx xx xx xx), dictated digit by digit or as 6 + pairs, as the course lesson says. */
function phone(): Question {
  const d = ["6", ...Array.from({ length: 8 }, () => String(rnd(0, 9)))];
  const pairs = Math.random() < 0.5;
  const spoken = pairs
    ? [esNumber(6), ...[1, 3, 5, 7].map((i) => (d[i] === "0" ? `cero ${esNumber(Number(d[i + 1]))}` : esNumber(Number(d[i]! + d[i + 1]!))))].join(", ")
    : d.map((x) => esNumber(Number(x))).join(", ");
  const shown = `${d[0]}${d[1]}${d[2]} ${d[3]}${d[4]} ${d[5]}${d[6]} ${d[7]}${d[8]}`;
  return { digits: d.join(""), shown, spoken, label: pairs ? "телефон (парами)" : "телефон (по цифре)" };
}

function makeQuestions(levels: NumberLevel[]): Question[] {
  const kinds: (() => Question)[] = [() => number(0, 30, "число"), () => number(31, 100, "число"), phone];
  if (levels.includes("hundreds")) kinds.push(() => number(101, 999, "цена"), () => number(101, 999, "цена"));
  if (levels.includes("years")) kinds.push(() => number(1950, 2030, "год"));
  return Array.from({ length: SIZE }, () => kinds[rnd(0, kinds.length - 1)]!());
}

export function NumbersDrill({ levels, back }: { levels: NumberLevel[]; back: () => void }) {
  const canSpeak = useCanSpeak("es");
  const questions = useMemo(() => makeQuestions(levels), [levels]);
  const [i, setI] = useState(0);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [right, setRight] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), [i]);

  if (!canSpeak) {
    return (
      <main className="screen center">
        <p className="hint">На этом устройстве нет испанского голоса — тренировка на слух недоступна.</p>
        <button className="button" onClick={back}>Назад</button>
      </main>
    );
  }
  const q = questions[i];
  if (!q) {
    return (
      <main className="screen center">
        <h1>{right} из {questions.length}</h1>
        <p className="hint">{right === questions.length ? "Всё верно! 🎉" : "Числа приходят с практикой — попробуй ещё раз."}</p>
        <button className="button" onClick={back}>К курсу</button>
      </main>
    );
  }
  const listen = (slow = false) => {
    haptic("tap");
    say(q.spoken, "es", slow); // inside the tap: iOS only allows sound after a user gesture
  };
  const check = () => {
    if (result !== null || !value.trim()) return;
    const ok = value.replace(/\D/g, "") === q.digits;
    haptic(ok ? "done" : "tap");
    if (ok) setRight((n) => n + 1);
    setResult(ok);
  };
  const next = () => {
    setValue("");
    setResult(null);
    setI(i + 1);
  };
  return (
    <main className="screen">
      <div className="top-line">
        <span className="hint small">🔢 Числа на слух · {i + 1} из {questions.length} · {q.label}</span>
        <button className="link" onClick={back}>Прервать</button>
      </div>
      <div className="progress"><div className="bar" style={{ width: `${((i + 1) / questions.length) * 100}%` }} /></div>
      <div className="card cloze">
        <div className="ratings two">
          <button className="secondary center-text" onClick={() => listen()}>🔊 Слушать</button>
          <button className="secondary center-text" onClick={() => listen(true)}>🐢 Медленно</button>
        </div>
        {result === null ? (
          <input
            ref={input}
            className="answer-input"
            inputMode="numeric"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && check()}
            placeholder="Напиши цифрами"
            autoComplete="off"
            enterKeyHint="done"
          />
        ) : (
          <div className={`feedback ${result ? "correct" : "wrong"}`}>
            <b>{result ? "✓ Верно" : "✗ Не совсем"}</b>
            {!result && <span>Твой ответ: <s>{value.trim()}</s></span>}
            <b>{q.shown}</b>
            <i>{q.spoken}</i>
          </div>
        )}
      </div>
      <div className="spacer" />
      {result === null ? (
        <button className="button big" onClick={check} disabled={!value.trim()}>Проверить</button>
      ) : (
        <button className="button big" onClick={next}>Дальше</button>
      )}
    </main>
  );
}
