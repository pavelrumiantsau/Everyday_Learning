// «⚖️ Трудные пары» (docs/ES-PLAN.md, contrast drills): ser / estar, hay / está, perfecto / indefinido… The rule first,
// then 10 sentences: pick the right form, see why. Practice only: nothing is saved.
import { clozeParts } from "@el/core/grammar";
import { useMemo, useState } from "react";
import type { ContrastSet } from "../api";
import { Play } from "../Audio";
import { haptic } from "../telegram";

const SIZE = 10;
const shuffle = <T,>(xs: T[]): T[] => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

export function ContrastDrill({ set, back }: { set: ContrastSet; back: () => void }) {
  const items = useMemo(() => shuffle(set.items).slice(0, SIZE), [set]);
  const [started, setStarted] = useState(false);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);

  if (!started) {
    return (
      <main className="screen">
        <div className="top-line">
          <button className="link" onClick={back}>‹ Назад</button>
        </div>
        <h1>{set.title}</h1>
        <p>{set.rule}</p>
        <div className="spacer" />
        <button className="button big" onClick={() => { haptic("tap"); setStarted(true); }}>Начать: {items.length} предложений</button>
      </main>
    );
  }
  const q = items[i];
  if (!q) {
    return (
      <main className="screen center">
        <h1>{right} из {items.length}</h1>
        <p className="hint">{right === items.length ? "Всё верно! 🎉" : "Пройди ещё раз — предложения каждый раз другие."}</p>
        <button className="button" onClick={back}>К курсу</button>
      </main>
    );
  }
  const [before, after] = clozeParts(q.text);
  const done = picked !== null;
  const full = q.text.replace("___", q.options[q.answer]!);
  const pick = (k: number) => {
    if (done) return;
    const ok = k === q.answer;
    haptic(ok ? "done" : "tap");
    if (ok) setRight((n) => n + 1);
    setPicked(k);
  };
  return (
    <main className="screen">
      <div className="top-line">
        <span className="hint small">⚖️ {set.title} · {i + 1} из {items.length}</span>
        <button className="link" onClick={back}>Прервать</button>
      </div>
      <div className="progress"><div className="bar" style={{ width: `${((i + 1) / items.length) * 100}%` }} /></div>
      <div className="card cloze">
        <p className="cloze-sentence">
          {before}
          <span className={`blank ${done ? (picked === q.answer ? "correct" : "wrong") : ""}`}>{done ? q.options[q.answer] : "   "}</span>
          {after}
        </p>
        {done && (
          <div className={`feedback ${picked === q.answer ? "correct" : "wrong"}`}>
            <b>{picked === q.answer ? "✓ Верно" : "✗ Не совсем"}</b>
            <span>💡 {q.why}</span>
            <span className="hint">{q.translation} <Play id={`${set.id}-${i}`} kind="word" text={full} /></span>
          </div>
        )}
      </div>
      <div className="answer">
        {q.options.map((o, k) => (
          <button key={o} className={`secondary center-text ${done && k === q.answer ? "right" : picked === k && k !== q.answer ? "wrong-pick" : ""}`} onClick={() => pick(k)}>
            {o}
          </button>
        ))}
      </div>
      <div className="spacer" />
      {done && (
        <button className="button big" onClick={() => { setPicked(null); setI(i + 1); }}>Дальше</button>
      )}
    </main>
  );
}
