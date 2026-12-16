// Conjugation drill card (docs/ES-PLAN.md P3): «nosotros ___» for a Spanish course verb, typed; then the whole table.
import { CONJ_PERSONS, conjExercise, conjTenseOf } from "@el/core/conj";
import { useState } from "react";
import type { ConjVerb, Rating, WordCard } from "../api";
import { ClozeBody, RATINGS, SUGGESTED, useClozeInput } from "../features/Grammar";
import { FLAG } from "../flags";
import { haptic } from "../telegram";

export function ConjReview({ card, position, progress, onAnswer }: { card: WordCard; position: string; progress: number; onAnswer: (r: Rating) => void }) {
  const tense = conjTenseOf(card.kind)!;
  const { item } = card;
  const [person] = useState(() => Math.floor(Math.random() * 6)); // a different person each time the card comes
  // meaning up to the first «;» — the rest sometimes names a form (tener: «у меня есть = tengo»)
  const meaning = (item.meaning.ru ?? item.meaning.en ?? "").split(";")[0]!.trim();
  const ex = conjExercise(item, tense, person, meaning);
  const state = useClozeInput(ex);
  const forms = item.conj![tense]!;
  return (
    <main className="screen">
      <div className="progress">
        <div className="bar" style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="hint small">
        {FLAG[card.lang]} {position} · 🔁 Спряжение
      </p>
      <ClozeBody ex={ex} {...state} audioId={`${item.id}-conj`} />
      {state.result && (
        <table className="conj-table">
          <tbody>
            {CONJ_PERSONS.map((p, i) => (
              <tr key={p} className={i === person ? "asked" : ""}>
                <td className="hint">{p}</td>
                <td>{forms[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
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

// --- «🔁 Спряжение» in «Курс»: free practice, 10 questions on the verbs met so far; nothing is scheduled ---

const DRILL_SIZE = 10;

/** 10 random (verb, person) questions, no two the same in a row. */
function drillQuestions(verbs: ConjVerb[]): { verb: ConjVerb; person: number }[] {
  const out: { verb: ConjVerb; person: number }[] = [];
  while (out.length < DRILL_SIZE) {
    const q = { verb: verbs[Math.floor(Math.random() * verbs.length)]!, person: Math.floor(Math.random() * 6) };
    const prev = out.at(-1);
    if (prev && prev.verb.id === q.verb.id && prev.person === q.person) continue;
    out.push(q);
  }
  return out;
}

function DrillStep({ verb, person, n, onNext }: { verb: ConjVerb; person: number; n: number; onNext: (correct: boolean) => void }) {
  const meaning = verb.meaning.split(";")[0]!.trim();
  const ex = conjExercise({ text: verb.text, stress: verb.stress ?? undefined, conj: verb.conj }, "presente", person, meaning);
  const state = useClozeInput(ex);
  const forms = verb.conj.presente!;
  return (
    <>
      <div className="progress">
        <div className="bar" style={{ width: `${(n / DRILL_SIZE) * 100}%` }} />
      </div>
      <p className="hint small">🔁 Спряжение · {n + 1} / {DRILL_SIZE}</p>
      <ClozeBody ex={ex} {...state} audioId={`${verb.id}-conj`} />
      {state.result && (
        <table className="conj-table">
          <tbody>
            {CONJ_PERSONS.map((p, i) => (
              <tr key={p} className={i === person ? "asked" : ""}>
                <td className="hint">{p}</td>
                <td>{forms[i]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="spacer" />
      {state.result ? (
        <button className="button big" onClick={() => onNext(state.result === "correct")}>Дальше</button>
      ) : (
        <button className="button big" onClick={state.check} disabled={!state.value.trim()}>Проверить</button>
      )}
    </>
  );
}

export function ConjDrill({ verbs, back }: { verbs: ConjVerb[]; back: () => void }) {
  const [round, setRound] = useState(() => drillQuestions(verbs));
  const [n, setN] = useState(0);
  const [right, setRight] = useState(0);
  if (n >= round.length) {
    return (
      <main className="screen center">
        <h1>{right} / {round.length} ✓</h1>
        <p className="hint">Это тренировка: повторения не меняются.</p>
        <button className="button" onClick={() => { haptic("tap"); setRound(drillQuestions(verbs)); setN(0); setRight(0); }}>Ещё 10</button>
        <button className="secondary center-text" onClick={back}>К курсу</button>
      </main>
    );
  }
  const q = round[n]!;
  return (
    <main className="screen">
      <div className="top-line">
        <span />
        <button className="link" onClick={back}>Закончить</button>
      </div>
      <DrillStep key={n} verb={q.verb} person={q.person} n={n} onNext={(ok) => { if (ok) setRight((r) => r + 1); setN(n + 1); }} />
    </main>
  );
}
