import { grammarLabel } from "@el/core/labels";
import { useState } from "react";
import { flushReviews, getQueue, recordReview, type QueueCard, type Rating } from "../api";
import { Play } from "../Audio";
import { ClozeReview } from "../features/Grammar";
import { ConjReview } from "./ConjReview";
import { CtxReview } from "./CtxReview";
import { DictReview } from "./DictReview";
import { ExampleLine, exampleIndex } from "../Examples";
import { FixReview } from "./FixReview";
import { FLAG } from "../flags";
import { Picture } from "../Picture";
import { ReportButton } from "../ReportButton";
import { haptic } from "../telegram";

const RATINGS: { rating: Rating; label: string; cls: string }[] = [
  { rating: 1, label: "Снова", cls: "again" },
  { rating: 2, label: "Трудно", cls: "hard" },
  { rating: 3, label: "Хорошо", cls: "good" },
  { rating: 4, label: "Легко", cls: "easy" },
];

export function Review({ initial, onDone }: { initial: QueueCard[]; onDone: () => void }) {
  const [cards, setCards] = useState(initial);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [answered, setAnswered] = useState(0);
  const [next, setNext] = useState<QueueCard[]>([]); // the next batch, offered on the done screen
  const card = cards[index];

  const answer = async (rating: Rating) => {
    haptic("tap");
    recordReview(card!.cardId, rating);
    setAnswered((n) => n + 1);
    setRevealed(false);
    if (index + 1 < cards.length) {
      setIndex(index + 1);
      return;
    }
    // End of the batch: look for the next one (cards answered "Снова" come back after a few minutes) and let the learner choose.
    await flushReviews();
    setNext(await getQueue().catch(() => []));
    haptic("done");
    setCards([]);
  };

  const goOn = () => {
    haptic("tap");
    setCards(next);
    setNext([]);
    setIndex(0);
  };

  if (!card) {
    return (
      <main className="screen center">
        <h1>Готово! 🎉</h1>
        <p className="hint">Ответов за сессию: {answered}</p>
        {next.length > 0 && <button className="button" onClick={goOn}>Ещё {next.length}</button>}
        <button className={next.length > 0 ? "secondary" : "button"} onClick={onDone}>На главную</button>
      </main>
    );
  }

  if (card.kind === "fix") {
    return <FixReview key={`${card.cardId}-${answered}`} card={card} position={`${index + 1} / ${cards.length}`} progress={index / cards.length} onAnswer={(r) => void answer(r)} />;
  }

  if (card.kind === "cloze") {
    const position = `${index + 1} / ${cards.length}`;
    return <ClozeReview key={`${card.cardId}-${answered}`} card={card} position={position} progress={index / cards.length} onAnswer={(r) => void answer(r)} />;
  }

  if (card.kind === "dict") {
    return <DictReview key={`${card.cardId}-${answered}`} card={card} position={`${index + 1} / ${cards.length}`} progress={index / cards.length} onAnswer={(r) => void answer(r)} />;
  }

  if (card.kind === "ctx") {
    return <CtxReview key={`${card.cardId}-${answered}`} card={card} position={`${index + 1} / ${cards.length}`} progress={index / cards.length} onAnswer={(r) => void answer(r)} />;
  }

  if (card.kind.startsWith("conj-")) {
    return <ConjReview key={`${card.cardId}-${answered}`} card={card} position={`${index + 1} / ${cards.length}`} progress={index / cards.length} onAnswer={(r) => void answer(r)} />;
  }

  const { item } = card;
  const meaning = item.meaning.ru ?? item.meaning.en;
  const note = item.note?.ru ?? item.note?.en;
  const exIndex = exampleIndex(item, `${card.cardId}-${answered}`); // a different sentence each review (ES-PLAN P1)
  const example = item.examples[exIndex];
  const grammar = grammarLabel(item);
  const head = item.stress ?? item.text;
  const forms = item.forms && `${head} — ${item.forms.pres} — ${item.forms.past}`;
  const isForms = card.kind === "forms" && forms;
  const isProd = card.kind === "prod";

  return (
    <main className="screen">
      <div className="progress">
        <div className="bar" style={{ width: `${(index / cards.length) * 100}%` }} />
      </div>
      <p className="hint small top-line">
        <span>
          {FLAG[card.lang]} {index + 1} / {cards.length}
          {"check" in card && card.check && " · 🎯 Проверка: ты отметил это слово как знакомое"}
        </span>
        {revealed && <ReportButton key={card.cardId} itemId={item.id} cardId={card.cardId} />}
      </p>
      {isProd ? (
        <button className={`card ${revealed ? "revealed" : ""}`} onClick={() => setRevealed(true)} aria-disabled={revealed}>
          <span className="badge">Обратная · {FLAG[card.lang]}</span>
          <span className="word">{meaning}</span>
          {grammar && <span className="hint small">{grammar}</span>}
          {/* the picture is a cue for recalling the word, so it comes before the answer (ES-PLAN E5) */}
          <Picture id={item.id} />
          {revealed ? (
            <span className="answer">
              <span className="meaning">{forms ?? (item.gen ? `${head}, ${item.gen}` : head)}</span>
              <Play id={item.id} kind="word" text={item.text} />
              {note && <span className="note">💡 {note}</span>}
              <ExampleLine item={item} index={exIndex} />
            </span>
          ) : (
            <span className="hint tap">Вспомни слово (с формами) и нажми</span>
          )}
        </button>
      ) : (
      <button className={`card ${revealed ? "revealed" : ""}`} onClick={() => setRevealed(true)} aria-disabled={revealed}>
        {isForms && <span className="badge">3 формы</span>}
        <span className="word">{head}</span>
        {!isForms && item.gen && <span className="gen">{item.gen}</span>}
        {!isForms && grammar && <span className="hint small">{grammar}</span>}
        {(revealed || !item.forms) && <Play id={item.id} kind="word" text={item.text} />}
        {revealed ? (
          <span className="answer">
            {isForms ? <span className="forms big">{forms}</span> : <span className="meaning">{meaning}</span>}
            {isForms ? <span className="hint">{meaning}</span> : forms && <span className="forms">{forms}</span>}
            <Picture id={item.id} />
            {note && <span className="note">💡 {note}</span>}
            <ExampleLine item={item} index={exIndex} />
          </span>
        ) : (
          <span className="hint tap">
            {isForms ? "Назови наст. и прош. время (3 л.): jis/ji …" : "Вспомни значение и нажми"}
          </span>
        )}
      </button>
      )}
      <div className="spacer" />
      {revealed ? (
        <div className="ratings">
          {RATINGS.map((r) => (
            <button key={r.rating} className={`rate ${r.cls}`} onClick={() => void answer(r.rating)}>
              {r.label}
            </button>
          ))}
        </div>
      ) : (
        <button className="button big" onClick={() => setRevealed(true)}>
          Показать ответ
        </button>
      )}
    </main>
  );
}
