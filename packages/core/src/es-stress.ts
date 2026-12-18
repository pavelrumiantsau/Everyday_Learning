// Spanish stress shown for beginners: the stressed vowel of each word gets a combining underline (U+0332), «ca̲sa».
// Not an acute mark — in Spanish ´ is spelling. Words with a written accent already show their stress and stay as they are,
// one-syllable words too. Rules (RAE): ends in a vowel, n or s → stress on the second-to-last syllable, otherwise on the
// last. Syllable nuclei: a, e, o (and í, ú) are strong — two strong vowels are two syllables (i-de-a); i, u, ü (and y after
// a vowel at a word end) are weak and join a neighbour (lin-güís-ti-ca, ciu-dad); in a diphthong the strong vowel carries
// the stress, in i+u / u+i the second one.

export const STRESS_MARK = "̲";

const STRONG = new Set([..."aeoáéóíú"]);
const WEAK = new Set([..."iuü"]);
const ACCENTED = /[áéíóú]/i;

/** One word (letters only): the word with its stressed vowel underlined, or unchanged. */
function stressWord(word: string): string {
  if (ACCENTED.test(word)) return word;
  const w = word.toLowerCase();
  const isVowel = (i: number) => {
    const c = w[i]!;
    if (STRONG.has(c) || WEAK.has(c)) return true;
    // y is a vowel only after a vowel and not before one: hoy, muy, estoy (not ayer, yo)
    return c === "y" && i > 0 && /[aeiouáéíóúü]/.test(w[i - 1]!) && !/[aeiouáéíóúü]/.test(w[i + 1] ?? "");
  };
  const strong = (i: number) => STRONG.has(w[i]!);
  // nuclei: lists of vowel positions
  const nuclei: number[][] = [];
  let prevVowel = false;
  for (let i = 0; i < w.length; i++) {
    if (!isVowel(i)) {
      prevVowel = false;
      continue;
    }
    const cur = nuclei.at(-1);
    if (prevVowel && cur && !(strong(i) && cur.some(strong))) cur.push(i);
    else nuclei.push([i]);
    prevVowel = true;
  }
  if (nuclei.length < 2) return word;
  const last = w.at(-1)!;
  const nucleus = /[aeiouns]/.test(last) ? nuclei.at(-2)! : nuclei.at(-1)!;
  const pos = nucleus.find(strong) ?? nucleus.at(-1)!;
  return word.slice(0, pos + 1) + STRESS_MARK + word.slice(pos + 1);
}

/** Text with the stress of every word of 2+ syllables without a written accent underlined: "Hasta mañana" → "Ha̲sta maña̲na". */
export function esStressed(text: string): string {
  return text.normalize("NFC").replace(/[\p{L}]+/gu, stressWord);
}
