# Spanish from the basics — plan (started 2026-12-16)

The learner passed the Lithuanian exam and makes **Spanish the priority**. The app had already introduced many A2–B1 Spanish
words, but the learner rates their real level as **about zero** ("still struggling with basic things"). This plan replaces
"more Spanish flashcards" with a **Spanish A0 → A2 course** built on the «Курс» machinery of the Lithuanian foundation course
(`packages/core/src/course.ts`, Mini App «Курс»), plus practice features that make words stick.

Work on `feat/es-basics` (engine) and `content/es-basics-*` (content) branches. Smoke file numbers from **22**, migrations from **0016**.

## 1. Why the current flow doesn't work (analysis, 2026-12-16)
1. **One example per word.** All 2,350 Spanish items have exactly one Tatoeba sentence; every review shows the same one.
2. **Recognition only.** Review = «Показать ответ» + self-rating; no typed production for vocabulary (only grammar cloze is typed).
3. **Few pictures.** 129 of 2,350 items have one; ~330 scenes in `scripts/images/` were never generated (needs
   `CLOUDFLARE_API_TOKEN`); B1 files have no scenes. Pictures appear only after the answer is revealed.
4. **Basics are too fast and too late.** Grammar: present tense in lesson 1, subjunctive by lesson 25; articles (73), question
   words (74), numbers (77), noun gender (78) come last. No pronunciation lesson. Words follow frequency, not topics.
5. **Words and grammar never meet**; **2 Spanish reading texts** (A1); new audio paused (file limit).
6. **"Known" words are never re-checked** (placement / «Уже знаю»), and **leeches** (words missed again and again) get no special help.

## 2. Decisions (learner, 2026-12-16)
- **Park the existing Spanish cards** that are not in the course yet (reversible): they come back when their unit is reached,
  or in the B1 phase after the course. FSRS state is kept.
- **Explanations in Russian** for the course (rules, notes **and** word meanings: `meaning.ru` is added next to the existing `en`).
  Older Spanish content stays in English. Example translations: Russian when Tatoeba has an es→ru translation, else English.
- **~20 minutes a day**: ~8 new words + one short step (sound, rule or drill) + reviews. On days with more time:
  **one obvious «➕ Ещё» button** (next 5 words of the unit + the next drill/exercise set), not several hidden commands.
- Lithuanian: **reviews only** (no new words) while the course runs — a setting, not deleted content.

## 3. Course map — `content/es/course/basics.yaml` (id `es-basics`)
Pronunciation first, then 12 A1 and 8 A2 topic units. Each unit: 40–60 words (with pictures where concrete), 5–8 phrases,
1–2 short Russian grammar steps, a conjugation drill for its verbs, 1 short text (+ questions), a writing/speaking task, «Я могу…».

| Unit | Topic | Grammar steps |
|---|---|---|
| p01 | Буквы и звуки | vowels; c/z, ll/y, j/g, r/rr, ñ, silent h, qu/gu |
| p02 | Ударение и знаки | stress rules, written accent, ¿ ¡ |
| u01 | Привет! Знакомство | subject pronouns; *ser* (soy, eres…); *me llamo* |
| u02 | Страны, языки, профессии | *ser de*; nationality/job gender; present of -ar verbs + *vivir* |
| u03 | Числа 0–100, возраст, телефон | *tener* (tengo … años); plural of nouns |
| u04 | Семья | el/la/un/una; noun gender; *mi/tu/su* |
| u05 | Какой он? Внешность и характер | adjective agreement; *ser* vs *estar* (basic); colours |
| u06 | Дом и квартира | *hay* vs *está*; *estar* for place; prepositions of place |
| u07 | Еда и кафе | *quiero*; *me gusta(n)* |
| u08 | Мой день, время | reflexive verbs; telling the time; days of the week |
| u09 | Свободное время | present of -er/-ir verbs; *gustar* + infinitive; how often |
| u10 | Город и дорога | *ir*, *a/al*, question words; asking the way |
| u11 | Покупки и одежда | demonstratives; *¿cuánto cuesta?*; numbers to 1,000 |
| u12 | Погода, месяцы, даты | *hace / está / hay*; dates |
| u13 | Планы | *ir a* + infinitive; stem-changing verbs |
| u14 | Что я делаю сейчас | *estar* + gerund; irregular *yo* forms |
| u15 | Здоровье и тело | *doler*; *tener que* |
| u16 | Путешествия, транспорт | *pretérito perfecto* |
| u17 | Прошлые выходные | *pretérito indefinido* (regular) |
| u18 | История жизни | irregular *indefinido* |
| u19 | Когда я был ребёнком | *imperfecto* |
| u20 | Услуги, звонки, проблемы | object pronouns; polite requests (*quería, podría*) |

Words come first from existing items (A1 core `a1-0000-core-1129`, topic batches `a2-0000-basics-*`, A1 frequency files);
gaps become new items `es-w-6001+` / `es-p-6001+` (same rules: Tatoeba examples only, verified meanings).
Course grammar steps are **new Russian lessons `es-g-2001+`** (short: one idea, 3–5 examples, 6–8 exercises); the old English
lessons `es-g-0001…0108` stay for later (B1 phase) and in «Пройденные правила».

## 4. Engine work (branch `feat/es-basics`)
Owner's default behaviour stays as it is until the switch is turned on, so `legacy-baseline` keeps passing with default prefs.
- **E1 Course per language:** generalise `course.ts` (course id + id regexes per language; Spanish course file); Worker loads
  both; «Курс» shows a language switch when both exist.
- **E2 Switch:** pref `es.course: basics` (Mini App ⚙️ «Испанский: курс с нуля»; owner = D1 pref override, copies = profile).
  When on: new Spanish items and Spanish rule days follow the course; Lithuanian new words → 0 (optional, separate pref).
- **E3 Parking:** with the switch on, the review queue hides Spanish cards of items outside the units reached so far
  (FSRS state untouched; a card of a reached unit comes back as it is). «Мои слова» shows them as «отложено».
- **E4 Russian meanings:** cards and Learn use `meaning.ru` / `note.ru` when present (already `ru ?? en`); add `translation_ru`
  for examples if the schema needs it.
- **E5 Pictures earlier:** on the meaning → word card the picture is shown before the answer; Learn intro already shows it.
- **E6 Audio without files:** when the manifest has no mp3, 🔊 uses the device voice (`speechSynthesis`, es-ES), so every
  word and sentence can be heard. No new files.
- **E7 «➕ Ещё»:** one button on the home screen and in «Курс»: next 5 words of the current unit, then the next drill /
  exercise set. Reuses `POST /api/more`.

## 5. Practice features
- **P1 Several examples:** 3–4 Tatoeba sentences per course word (`examples` already a list); each review shows the next one.
- **P2 «Слово в предложении»:** new card kind `ctx`: a Tatoeba sentence with the word blanked, typed answer, accents forgiven
  with a hint. Added after the meaning card is known (like `prod`).
- **P3 Conjugation drill:** card kind `conj` for course verbs: *tener · presente · nosotros → tenemos*; tenses unlock with the
  unit that teaches them. Tables from a conjugation dictionary, checked by hand for every course verb — never invented.
- **P4 «Трудные слова»:** cards with ≥ 3 lapses → own list + re-learn in the Learn drill, with all examples shown.
- **P5 Spot-check known words:** 2–3 placement/«Уже знаю» words per review session; a miss makes them normal cards.
- **P6 Unit practice:** «Напиши 3–5 предложений» with the unit's words and rule → existing AI feedback → mistakes become
  «✏️ Как правильно?» cards.
- **P7 Reading:** one short written text per unit (`es-r-0003+`, `source: generated`, checked line by line, mostly known words).

## 6. Work plan and status
| Step | What | Status |
|---|---|---|
| 0 | Analysis + this plan | ✅ 2026-12-16 |
| 1 | E1–E3 course per language, switch, parking (+ smoke `22-es-course.ts`) | ✅ 2026-12-17 (branch `feat/es-basics`) |
| 2 | Course map + content of es-s01, es-s02, es-u01…u04: 138 words (23 new `es-*-6001…6023`), Russian meanings in `content/es/ru.yaml`, 10 lessons `es-g-2001…2010`; units u05–u20 have titles and «Я могу…» only | ✅ 2026-12-17 |
| 3 | E4–E7 (Russian meanings, picture first, device voice, «Ещё») | ⏳ |
| 4 | P1 + P2 (examples, word-in-context card) | ⏳ |
| 5 | Units u05–u12 (A1 complete) + P3 conjugation drill | ⏳ |
| 6 | P4–P6 | ⏳ |
| 7 | Units u13–u20 (A2) + reading texts | ⏳ |
| 8 | After the course: unpark, B1 path (old lessons, tuned FSRS) | ⏳ |

**As built (2026-12-17):**
- Switch: setting `es_course` {on, since, prev} — `apps/worker/src/es-course.ts`. The owner's deployment switches itself on at
  its first request (since 2026-12-17 00:00 Vilnius); new words ES 8 / LT 0; off restores `prev`. Mini App ⚙️ «🇪🇸 Испанский:
  курс с нуля»; `GET/PUT /api/es-course`. Smoke switches it off first and tests it in `22-es-course.ts`.
- Parking: due = 2101-01-01 (`ES_PARKED`) for Spanish word/phrase/lesson cards outside the reached units (`reachedUnits`:
  up to the current unit, or further if a word of a later unit was introduced since the start); reached → due now (a check
  of words met before); off → back to the FSRS due date. Runs before /queue, /learn, /session and the morning message.
- A unit counts a word as learned only if it was answered since the course start (`learnedSince`).
- Rule of the day: Lithuanian days become Spanish days while on; course lessons first (`courseLessonOrder`).
- Russian everywhere for course content: `meaningOf` and cards prefer `meaning.ru`; quizzes take distractors with the same
  meaning language; grammar screen shows `explanation.ru` first; ids es-g/r-2001+ and es-w/p-6001+ are validated as Russian
  (`explanationLangOf`). Tatoeba Spanish–Russian pairs: `python3 scripts/tatoeba.py es-ru 'regex'`.
- Pictures: 233 more hand-drawn SVGs for A1 words (sub-agent, 2026-12-17); 80 A1 words skipped on purpose (function words,
  abstract). A2 words in progress.

Pictures: run `python3 scripts/images.py` once `CLOUDFLARE_API_TOKEN` (Workers AI) is in `apps/worker/.dev.vars`; write
scenes for each unit's concrete words; abstract words get `~`.
