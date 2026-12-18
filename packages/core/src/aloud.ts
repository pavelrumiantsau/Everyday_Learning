// «🗣 Прочитать вслух» (docs/ES-PLAN.md, read-aloud step): how much of a Spanish text the speech recogniser understood.
// Both sides are compared word by word (LCS) after normalising: case, accents and punctuation ignored, speaker labels
// («Ana:») dropped from the text, digits in the transcript («28») read as words («veintiocho»).
import { wordDiff } from "./diff";
import { esNumber } from "./numbers";

const SPEAKER = /^\s*[\p{Lu}][\p{L}]*(?: [\p{Lu}][\p{L}]*)?:\s*/u;

function plain(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-̂̈]/g, "") // á é í ó ú ü → a e i o u u; ñ (tilde) stays
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const spellDigits = (s: string) => s.replace(/\d+/g, (d) => (Number(d) <= 2099 ? ` ${esNumber(Number(d))} ` : d));

export interface AloudResult { total: number; matched: number; missed: string[] }

/** Words of `text` found in the transcript `heard`, in order; `missed`: the text's words that weren't heard (each once). */
export function readAloudCheck(text: string, heard: string): AloudResult {
  const target = plain(text.split("\n").map((l) => l.replace(SPEAKER, "")).join(" "));
  const got = plain(spellDigits(heard));
  const { a } = wordDiff(target, got);
  const missed = [...new Set(a.filter((t) => t.changed).map((t) => t.text))];
  return { total: a.length, matched: a.filter((t) => !t.changed).length, missed };
}
