// «Мои слова»: every word you have as cards, per language — search, learning / learned, next review, pronunciation.
import { useEffect, useMemo, useState } from "react";
import { activeLangs, getWords, HARD_LAPSES, wordAgain, type Lang, type MyWord } from "../api";
import { haptic } from "../telegram";
import { Play } from "../Audio";
import type { MiniFeature } from "../features";
import { FLAG } from "../flags";
import { Picture, Thumb, usePictures } from "../Picture";
import { LearnNew } from "../screens/Learn";

function HomeEntry({ open }: { open: () => void }) {
  return (
    <button className="secondary" onClick={open}>
      📚 Мои слова
      <span className="hint small">все слова по языкам: поиск, что выучено, когда повтор</span>
    </button>
  );
}

type Filter = "all" | "learning" | "learned" | "hard";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Все" },
  { id: "learning", label: "🆕 Учу" },
  { id: "learned", label: "✅ Выучено" },
];
const isHard = (w: MyWord) => w.lapses >= HARD_LAPSES;
const PAGE = 200;
const DAY = 24 * 60 * 60 * 1000;

/** «повтор сегодня», «повтор через 5 дн.», «отложено» (moved out of reviews). */
function dueLabel(due: number | null): string {
  if (due === null) return "отложено";
  const days = Math.ceil((due - Date.now()) / DAY);
  return days <= 0 ? "повтор сегодня" : `повтор через ${days} дн.`;
}

// Search ignores case and stress marks (grave, acute, tilde; Spanish underline), not letters: ž stays ž.
const plain = (s: string) => s.normalize("NFD").replace(/[̲̀́̃]/g, "").normalize("NFC").toLowerCase();

function Screen({ close }: { close: () => void }) {
  const langs = activeLangs();
  const [lang, setLang] = useState<Lang>(langs[0] ?? "lt");
  const [words, setWords] = useState<MyWord[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(PAGE);
  const [onlyPictures, setOnlyPictures] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const pictures = usePictures();
  const [open, setOpen] = useState<string | null>(null); // the learned word whose actions are shown
  const [busy, setBusy] = useState(false);
  const [drill, setDrill] = useState(false); // «Трудные слова» practice

  useEffect(() => {
    setWords(null);
    setError(false);
    setShown(PAGE);
    setOpen(null);
    getWords(lang).then(setWords, () => setError(true));
  }, [lang]);

  const again = async (id: string, mode: "relearn" | "now") => {
    haptic("tap");
    setBusy(true);
    try {
      await wordAgain(id, mode);
      setWords(await getWords(lang)); // new "повтор …" label
      setOpen(null);
      haptic("done");
    } catch {
      // keep the actions open; the learner can try again
    } finally {
      setBusy(false);
    }
  };

  const list = useMemo(() => {
    const q = plain(query.trim());
    return (words ?? []).filter(
      (w) =>
        (filter === "all" || (filter === "hard" ? isHard(w) : (filter === "learned") === w.learned)) &&
        (!onlyPictures || !!pictures?.[w.id]) &&
        (!q || plain(w.text).includes(q) || w.meaning.toLowerCase().includes(q)),
    );
  }, [words, query, filter, onlyPictures, pictures]);
  const learned = words?.filter((w) => w.learned).length ?? 0;
  const hard = words?.filter(isHard).length ?? 0;

  if (drill) return <LearnNew hard={lang} onDone={() => { setDrill(false); getWords(lang).then(setWords, () => setError(true)); }} />;

  return (
    <main className="screen">
      <h1>Мои слова</h1>
      {langs.length > 1 && (
        <div className="chips">
          {langs.map((l) => (
            <button key={l} className={`chip ${lang === l ? "on" : ""}`} onClick={() => setLang(l)}>{FLAG[l]}</button>
          ))}
        </div>
      )}
      <input className="text-input" placeholder="Поиск: слово или перевод" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="chips">
        {FILTERS.map((f) => (
          <button key={f.id} className={`chip ${filter === f.id ? "on" : ""}`} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
        {hard > 0 && (
          <button className={`chip ${filter === "hard" ? "on" : ""}`} onClick={() => setFilter("hard")}>😣 Трудные ({hard})</button>
        )}
        <button className={`chip ${onlyPictures ? "on" : ""}`} onClick={() => setOnlyPictures((v) => !v)}>🖼 С картинкой</button>
      </div>
      {error ? (
        <p className="hint">Не получилось загрузить слова — попробуй ещё раз позже.</p>
      ) : !words ? (
        <p className="hint">Загрузка…</p>
      ) : (
        <>
          <p className="hint small">
            Всего {words.length} · выучено {learned} · найдено {list.length}. Новые сверху; ✅ — выучено, 🆕 — учится сейчас, 📖 — из текста. Нажми на выученное слово, чтобы вернуть его в повторение.
          </p>
          {filter === "hard" && hard > 0 && (
            <>
              <p className="hint small">Слова, которые ты забыл {HARD_LAPSES} раза и больше. Тренировка показывает все примеры; расписание повторов она не меняет.</p>
              <button className="button" onClick={() => { haptic("tap"); setDrill(true); }}>💪 Потренировать трудные слова</button>
            </>
          )}
          <ul className="word-list">
            {list.slice(0, shown).map((w) => (
              <li key={w.id} className="word-row">
                <div className="word-line" onClick={(e) => {
                  if ((e.target as HTMLElement).closest("button")) return; // the picture and ▶ keep their own taps
                  if (w.learned && w.due !== null) setOpen(open === w.id ? null : w.id);
                }}>
                  <Thumb id={w.id} onOpen={setZoom} />
                  <span className="grow">
                    {w.learned ? "✅" : "🆕"} <b>{w.stress ?? w.text}</b> {w.fromReading && "📖"} {isHard(w) && "😣"} <Play id={w.id} kind="word" small text={w.text} />
                  </span>
                  <span className="hint">
                    {w.meaning}
                    <br />
                    <small>{dueLabel(w.due)}</small>
                  </span>
                </div>
                {open === w.id && (
                  <div className="word-actions">
                    <button className="chip" disabled={busy} onClick={() => void again(w.id, "relearn")}>🤔 Плохо помню</button>
                    <button className="chip" disabled={busy} onClick={() => void again(w.id, "now")}>🔁 Повторить сейчас</button>
                    <span className="hint small">
                      «Плохо помню» — слово начнёт интервалы заново: через несколько минут, потом через день, дальше реже.
                      «Повторить сейчас» — придёт в ближайшем «Повторить», расписание не сбрасывается.
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {list.length > shown && (
            <button className="secondary center-text" onClick={() => setShown((n) => n + PAGE)}>
              Показать ещё ({list.length - shown})
            </button>
          )}
        </>
      )}
      <div className="spacer" />
      <button className="secondary center-text" onClick={close}>На главную</button>
      {zoom && (
        <div className="zoom" onClick={() => setZoom(null)}>
          <Picture id={zoom} />
          <b>{words?.find((w) => w.id === zoom)?.text}</b>
          <span className="hint">{words?.find((w) => w.id === zoom)?.meaning}</span>
        </div>
      )}
    </main>
  );
}

export const wordsFeature: MiniFeature = { id: "words", HomeEntry, Screen };
