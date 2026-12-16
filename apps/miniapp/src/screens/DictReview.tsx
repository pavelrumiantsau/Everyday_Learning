// «🎧 Напиши, что слышишь» (docs/ES-PLAN.md, listening): the device voice says a course phrase the learner already knows,
// the learner types it. Checked like a cloze answer: case and punctuation ignored, missing accents = «почти».
import { checkAnswer, type AnswerResult } from "@el/core/grammar";
import { useEffect, useRef, useState } from "react";
import type { Rating, WordCard } from "../api";
import { say, useCanSpeak } from "../Audio";
import { RATINGS, SUGGESTED } from "../features/Grammar";
import { FLAG } from "../flags";
import { haptic } from "../telegram";

const FEEDBACK: Record<AnswerResult, string> = { correct: "✅ Верно!", almost: "🟡 Почти: проверь ударения и тильды.", wrong: "❌ Не совсем." };

export function DictReview({ card, position, progress, onAnswer }: { card: WordCard; position: string; progress: number; onAnswer: (r: Rating) => void }) {
  const { item } = card;
  const canSpeak = useCanSpeak(card.lang);
  const [value, setValue] = useState("");
  const [result, setResult] = useState<AnswerResult | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const listen = (slow = false) => {
    haptic("tap");
    say(item.text, card.lang, slow); // inside the tap: iOS only allows sound after a user gesture
  };
  const check = () => {
    if (result || !value.trim()) return;
    const r = checkAnswer(value, [item.text]);
    haptic(r === "correct" ? "done" : "tap");
    setResult(r);
  };

  if (!canSpeak) {
    // no Spanish voice on this device: nothing to listen to, let the card pass
    return (
      <main className="screen center">
        <p className="hint">На этом устройстве нет испанского голоса — упражнение на слух пропускаем.</p>
        <button className="button" onClick={() => onAnswer(3)}>Дальше</button>
      </main>
    );
  }
  return (
    <main className="screen">
      <div className="progress">
        <div className="bar" style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="hint small">
        {FLAG[card.lang]} {position} · 🎧 Напиши, что слышишь
      </p>
      <div className="card cloze">
        <div className="ratings two">
          <button className="secondary center-text" onClick={() => listen()}>🔊 Слушать</button>
          <button className="secondary center-text" onClick={() => listen(true)}>🐢 Медленно</button>
        </div>
        {!result ? (
          <input
            ref={input}
            className="answer-input"
            lang="es"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && check()}
            placeholder="Напиши фразу по-испански"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
          />
        ) : (
          <div className={`feedback ${result}`}>
            <span>{FEEDBACK[result]}</span>
            {result !== "correct" && <span className="hint">Ты написал: {value}</span>}
            <b>{item.stress ?? item.text}</b>
            <span className="hint">{item.meaning.ru ?? item.meaning.en}</span>
          </div>
        )}
      </div>
      <div className="spacer" />
      {result ? (
        <div className="ratings">
          {RATINGS.map((r) => (
            <button key={r.rating} className={`rate ${r.cls} ${SUGGESTED[result] === r.rating ? "suggested" : ""}`} onClick={() => onAnswer(r.rating)}>
              {r.label}
            </button>
          ))}
        </div>
      ) : (
        <button className="button big" onClick={check} disabled={!value.trim()}>
          Проверить
        </button>
      )}
    </main>
  );
}
