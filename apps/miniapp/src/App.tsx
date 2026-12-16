import { useCallback, useEffect, useState } from "react";
import { addMoreWords, flushReadTexts, flushReviews, getConjVerbs, getNextLesson, getQueue, getSession, REVIEW_BATCH, type ConjVerb, type QueueCard, type Session } from "./api";
import type { Lesson } from "@el/core";
import { FEATURES } from "./features";
import { FLAG } from "./flags";
import { ConjDrill } from "./screens/ConjReview";
import { LearnNew } from "./screens/Learn";
import { Review } from "./screens/Review";
import { haptic, tg } from "./telegram";

/** The original deployment's bot; a personal copy opened outside Telegram just says to open it from Telegram. */
const BOT = location.hostname === "everyday-learning.p-rumiantsau.workers.dev" ? "pavel_rumiantsau_learning_bot" : null;

export function App() {
  if (!tg) {
    return (
      <main className="screen center">
        <h1>Everyday Learning</h1>
        <p className="hint">Это приложение открывается из Telegram.</p>
        {BOT && <a className="button" href={`https://t.me/${BOT}`}>Открыть бота</a>}
      </main>
    );
  }
  return <Learn />;
}

function Learn() {
  const [session, setSession] = useState<Session | null>(null);
  const [queue, setQueue] = useState<QueueCard[] | null>(null);
  const [openFeature, setOpenFeature] = useState<string | null>(() => new URLSearchParams(location.search).get("screen")); // deep link: ?screen=grammar, ?screen=learn
  const [conjVerbs, setConjVerbs] = useState<ConjVerb[] | null>(null); // «🔁 Спряжение» from the home screen
  const [homeKey, setHomeKey] = useState(0); // remounts home entries so they reload their numbers
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      await flushReviews();
      await flushReadTexts(); // a finished text that didn't reach the server (a failure here is retried next time)
      setSession(await getSession());
      setHomeKey((k) => k + 1);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => void refresh(), [refresh]);

  const goHome = useCallback(() => {
    setQueue(null);
    setOpenFeature(null);
    setConjVerbs(null);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const app = tg;
    if (!(queue || openFeature || conjVerbs) || !app) return;
    app.BackButton.show();
    app.BackButton.onClick(goHome);
    return () => {
      app.BackButton.offClick(goHome);
      app.BackButton.hide();
    };
  }, [queue, openFeature, conjVerbs, goHome]);

  const start = async () => {
    haptic("tap");
    try {
      setQueue(await getQueue());
    } catch (e) {
      setError(String(e));
    }
  };

  if (error) {
    return (
      <main className="screen center">
        <p>Не получилось связаться с сервером.</p>
        <p className="hint small">{error}</p>
        <button className="button" onClick={() => void refresh()}>Повторить</button>
      </main>
    );
  }
  // A personal copy shows only the setup wizard until it is answered.
  if (session?.needsSetup) {
    const setup = FEATURES.find((f) => f.id === "setup")!;
    return setup.Screen ? <setup.Screen close={goHome} /> : null;
  }
  if (openFeature === "learn") return <LearnNew onDone={goHome} />;
  if (conjVerbs) return <ConjDrill verbs={conjVerbs} back={goHome} />;
  const feature = FEATURES.find((f) => f.id === openFeature);
  if (feature?.Screen) return <feature.Screen close={goHome} />;
  if (queue) return <Review initial={queue} onDone={goHome} />;
  if (!session) return <main className="screen center hint">Загрузка…</main>;

  const known = Object.entries(session.known);
  return (
    <main className="screen">
      <header>
        <h1>Labas! 👋</h1>
        <p className="hint">{session.day}</p>
      </header>
      <section className="tiles">
        <div className="tile">
          <span className="num">{session.due}</span>
          <span className="hint small">к повторению</span>
        </div>
        <div className="tile">
          <span className="num">{session.reviewsToday}</span>
          <span className="hint small">ответов сегодня</span>
        </div>
        <div className="tile">
          <span className="num">{session.newToday}</span>
          <span className="hint small">новых сегодня</span>
        </div>
      </section>
      <p className="hint">
        Слов в работе: {known.length ? known.map(([l, n]) => `${FLAG[l] ?? l} ${n}`).join("   ") : "пока нет"}
      </p>
      {FEATURES.map((f) => f.HomeEntry && <f.HomeEntry key={`${f.id}-${homeKey}`} open={() => setOpenFeature(f.id)} />)}
      <div className="spacer" />
      {session.learning > 0 && (
        <button className="button big" onClick={() => { haptic("tap"); setOpenFeature("learn"); }}>
          🆕 Учить новые слова ({session.learning})
        </button>
      )}
      {session.due > 0 ? (
        <button className="button big" onClick={() => void start()}>
          {session.due > REVIEW_BATCH ? `Повторить ${REVIEW_BATCH} из ${session.due}` : `Повторить (${session.due})`}
        </button>
      ) : (
        session.learning === 0 && <p className="done-note">Всё повторено 🎉 Новые слова придут утром — или возьми их сейчас.</p>
      )}
      {session.esCourse ? (
        <EsMore
          key={homeKey}
          onLearn={() => setOpenFeature("learn")}
          onConj={setConjVerbs}
          onRule={(lesson) => {
            // the grammar screen opens a given lesson from ?lesson= (as the /rule next link does)
            const params = new URLSearchParams(location.search);
            params.set("lesson", lesson.id);
            history.replaceState(null, "", `${location.pathname}?${params}`);
            setOpenFeature("grammar");
          }}
        />
      ) : (
        <MoreWords onAdded={() => setOpenFeature("learn")} />
      )}
      <HomeScreenIcon />
    </main>
  );
}

const ICON_HIDDEN_KEY = "el.homeIcon.hidden";

/**
 * «📲 Иконка на телефоне»: Telegram's own shortcut where the client supports it (Android, Bot API 8.0+); otherwise how to
 * make one by hand from a t.me link (iOS: Safari → «На экран Домой»). Gone once added or hidden.
 */
function HomeScreenIcon() {
  const app = tg;
  const [status, setStatus] = useState<"checking" | "native" | "manual" | "hidden">(() => {
    try {
      if (localStorage.getItem(ICON_HIDDEN_KEY)) return "hidden";
    } catch {
      // no storage: just show it
    }
    return "checking";
  });
  const [help, setHelp] = useState(false);

  useEffect(() => {
    if (status !== "checking" || !app) return;
    const native = !!app.addToHomeScreen && !!app.checkHomeScreenStatus && (app.isVersionAtLeast?.("8.0") ?? false);
    if (!native) return setStatus("manual");
    app.checkHomeScreenStatus!((s) => setStatus(s === "added" ? "hidden" : s === "unsupported" ? "manual" : "native"));
  }, [status, app]);

  const hide = () => {
    try {
      localStorage.setItem(ICON_HIDDEN_KEY, "1");
    } catch {
      // nothing to remember it in
    }
    setStatus("hidden");
  };

  if (status === "hidden" || status === "checking" || !app) return null;
  if (status === "native") {
    return (
      <button className="secondary center-text" onClick={() => { haptic("tap"); app.addToHomeScreen!(); }}>
        📲 Иконка на экране телефона
        <span className="hint small">открывать приложение сразу, без чата</span>
      </button>
    );
  }
  const link = BOT ? `https://t.me/${BOT}?startapp` : null;
  return (
    <div className="center-text">
      <button className="secondary center-text" onClick={() => setHelp((v) => !v)}>
        📲 Иконка на экране телефона
        <span className="hint small">как открыть приложение сразу, без чата</span>
      </button>
      {help && (
        <div className="hint small">
          {link ? (
            <>
              <p>Этот Telegram не умеет сам добавить иконку. Можно так:</p>
              <p>1. Открой в Safari (на Android — в Chrome) ссылку <b>{link}</b></p>
              <p>2. Safari: «Поделиться» → «На экран Домой». Chrome: ⋮ → «Добавить на главный экран».</p>
              <p>Иконка откроет Telegram сразу в приложении.</p>
            </>
          ) : (
            <p>Этот Telegram не умеет сам добавить иконку — обнови Telegram или открывай приложение из чата с ботом.</p>
          )}
          <button className="chip" onClick={hide}>Скрыть</button>
        </div>
      )}
    </div>
  );
}

/**
 * «Есть ещё время?» while the Spanish course is on (docs/ES-PLAN.md E7): 5 more course words, a 10-question conjugation
 * round (free practice), or the next rule of the reached units — each one tap.
 */
function EsMore({ onLearn, onConj, onRule }: { onLearn: () => void; onConj: (verbs: ConjVerb[]) => void; onRule: (lesson: Lesson) => void }) {
  const [verbs, setVerbs] = useState<ConjVerb[]>([]);
  const [rule, setRule] = useState<Lesson | null>(null);
  const [words, setWords] = useState<"idle" | "busy" | "none">("idle");
  useEffect(() => {
    getConjVerbs().then(setVerbs, () => setVerbs([]));
    getNextLesson("es").then((r) => setRule(r.lesson), () => setRule(null));
  }, []);
  const addWords = async () => {
    haptic("tap");
    setWords("busy");
    try {
      const { added } = await addMoreWords({ lang: "es", n: 5 });
      if (added > 0) onLearn();
      else setWords("none");
    } catch {
      setWords("idle");
    }
  };
  return (
    <section className="settings-block">
      <p className="hint small">Есть ещё время?</p>
      {words === "none" ? (
        <p className="hint small">Новых слов курса пока нет.</p>
      ) : (
        <button className="secondary row" onClick={() => void addWords()} disabled={words === "busy"}>
          <span>{words === "busy" ? "Добавляю…" : "➕ Ещё 5 слов курса"}</span>
          <span className="hint small">следующие слова юнита — сразу учить</span>
        </button>
      )}
      {verbs.length > 0 && (
        <button className="secondary row" onClick={() => { haptic("tap"); onConj(verbs); }}>
          <span>🔁 Спряжение: 10 вопросов</span>
          <span className="hint small">{verbs.map((v) => v.text).join(", ")}</span>
        </button>
      )}
      {rule && (
        <button className="secondary row" onClick={() => { haptic("tap"); onRule(rule); }}>
          <span>📘 Следующее правило: {rule.title}</span>
          <span className="hint small">{rule.exercises.length} упражнений · ~5 мин</span>
        </button>
      )}
    </section>
  );
}

/** «Есть время ещё»: tomorrow's new words now (one daily portion per language); the morning continues after them. */
function MoreWords({ onAdded }: { onAdded: () => void }) {
  const [state, setState] = useState<"idle" | "busy" | "none">("idle");
  const add = async () => {
    haptic("tap");
    setState("busy");
    try {
      const { added } = await addMoreWords();
      if (added > 0) onAdded();
      else setState("none");
    } catch {
      setState("idle");
    }
  };
  if (state === "none") return <p className="hint small center-text">Новых слов больше нет — нужна следующая партия.</p>;
  return (
    <button className="secondary center-text" onClick={() => void add()} disabled={state === "busy"}>
      {state === "busy" ? "Добавляю…" : "➕ Ещё новые слова сейчас"}
      <span className="hint small">завтрашняя порция — утром придут следующие</span>
    </button>
  );
}
