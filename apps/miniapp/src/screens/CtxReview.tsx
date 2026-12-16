// «Слово в предложении» (docs/ES-PLAN.md P2): one of the word's examples with the word blanked out, typed.
import { ctxExamples, ctxExercise } from "@el/core/ctx";
import { useState } from "react";
import type { Rating, WordCard } from "../api";
import { ClozeBody, RATINGS, SUGGESTED, useClozeInput } from "../features/Grammar";
import { FLAG } from "../flags";
import { Picture } from "../Picture";

export function CtxReview({ card, position, progress, onAnswer }: { card: WordCard; position: string; progress: number; onAnswer: (r: Rating) => void }) {
  const { item } = card;
  const [index] = useState(() => {
    const usable = ctxExamples(item);
    return usable[Math.floor(Math.random() * usable.length)] ?? 0; // a different sentence from time to time
  });
  const ex = ctxExercise(item, index);
  const state = useClozeInput(ex ?? { type: "cloze", text: "___", answer: item.text, translation: "" });
  if (!ex) {
    // content changed under the card (no sentence with the word left): nothing to ask, let it pass
    return (
      <main className="screen center">
        <p className="hint">Для этого слова пока нет подходящего предложения.</p>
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
        {FLAG[card.lang]} {position} · 🧩 Слово в предложении
      </p>
      <ClozeBody ex={ex} {...state} audioId={`${item.id}-ctx`} />
      {state.result && <Picture id={item.id} />}
      <div className="spacer" />
      {state.result ? (
        <div className="ratings">
          {RATINGS.map((r) => (
            <button key={r.rating} className={`rate ${r.cls} ${SUGGESTED[state.result!] === r.rating ? "suggested" : ""}`} onClick={() => onAnswer(r.rating)}>
              {r.label}
            </button>
          ))}
        </div>
      ) : (
        <button className="button big" onClick={state.check} disabled={!state.value.trim()}>
          Проверить
        </button>
      )}
    </main>
  );
}
