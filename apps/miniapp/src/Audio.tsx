// 🔊 pronunciation button. Files come from `pnpm content:audio` (apps/miniapp/public/audio) and are listed in
// /audio/manifest.json. Without a file, Spanish `text` is spoken by the device voice (speechSynthesis, docs/ES-PLAN.md E6),
// so every Spanish word and sentence can be heard. It sits inside the card (a <button>), so it is a span and stops the tap there.
import { audioPath, type AudioKind, type AudioManifest } from "@el/core/audio";
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react";

let manifest: AudioManifest | null = null;
let loading: Promise<AudioManifest> | null = null;
function loadManifest(): Promise<AudioManifest> {
  loading ??= fetch("/audio/manifest.json")
    .then((r) => (r.ok ? (r.json() as Promise<AudioManifest>) : {}))
    .catch(() => ({}))
    .then((m) => (manifest = m));
  return loading;
}

let current: HTMLAudioElement | null = null;
function play(src: string) {
  // Created and started inside the tap handler: iOS (and Telegram's in-app browser) only allow sound after a user gesture.
  stopSpeech();
  current?.pause();
  current = new Audio(src);
  current.play().catch(() => {});
}

// --- device voice (no file) ---

/** Languages the device voice is used for, with the voice wanted (Spain). Lithuanian/French keep files only. */
const SPEECH: Record<string, string> = { es: "es-ES" };
const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

/** A voice for the language: the exact one (es-ES), else any of the language; null when the device has none. */
function voiceFor(lang: string): SpeechSynthesisVoice | null {
  const voices = synth?.getVoices() ?? [];
  const tag = SPEECH[lang]!.toLowerCase();
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace("_", "-");
  return voices.find((v) => norm(v) === tag) ?? voices.find((v) => norm(v).startsWith(`${lang}-`) || norm(v) === lang) ?? null;
}

/** The device can speak this language: a matching voice, or a voice list not loaded (iOS web views may report none and still speak). */
function canSpeak(lang: string): boolean {
  if (!synth || !SPEECH[lang]) return false;
  return synth.getVoices().length === 0 || voiceFor(lang) !== null;
}

function stopSpeech() {
  synth?.cancel();
}

function speak(text: string, lang: string, rate = 0.85) {
  if (!synth) return;
  current?.pause();
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/̲/g, "")); // no stress underline
  u.lang = SPEECH[lang]!;
  const voice = voiceFor(lang);
  if (voice) u.voice = voice;
  u.rate = rate; // 0.85: a little slower for a beginner
  synth.speak(u);
}

/** For «🎧 Напиши, что слышишь»: says `text` with the device voice (Spanish); false when the device has no such voice. */
export function say(text: string, lang: string, slow = false): boolean {
  if (!canSpeak(lang)) return false;
  speak(text, lang, slow ? 0.6 : 0.85);
  return true;
}

/** True when the device can speak `lang`; re-renders when the voice list arrives. */
export function useCanSpeak(lang: string): boolean {
  useVoices();
  return canSpeak(lang);
}

/** Re-renders when the device's voice list arrives (it loads asynchronously). */
function useVoices(): number {
  const [n, setN] = useState(() => synth?.getVoices().length ?? 0);
  useEffect(() => {
    if (!synth) return;
    const update = () => setN(synth.getVoices().length);
    synth.addEventListener("voiceschanged", update);
    return () => synth.removeEventListener("voiceschanged", update);
  }, []);
  return n;
}

/**
 * `text`: what the device voice says when there is no file (Spanish only). `speechOnly`: the file says something else
 * (another example of the word is shown), so the device voice is used.
 */
export function Play({ id, kind, small, text, speechOnly }: { id: string; kind: AudioKind; small?: boolean; text?: string; speechOnly?: boolean }) {
  const [fileListed, setHasFile] = useState(() => !!manifest?.[id]?.[kind]);
  const hasFile = fileListed && !speechOnly;
  useVoices();
  useEffect(() => {
    let live = true;
    void loadManifest().then((m) => live && setHasFile(!!m[id]?.[kind]));
    return () => {
      live = false;
    };
  }, [id, kind]);
  const lang = id.slice(0, 2);
  const spoken = !hasFile && !!text?.trim() && canSpeak(lang);
  if (!hasFile && !spoken) return null;

  const onTap = (e: MouseEvent | KeyboardEvent) => {
    if ("key" in e && e.key !== "Enter" && e.key !== " ") return;
    e.stopPropagation();
    e.preventDefault();
    if (hasFile) play(audioPath(id, kind));
    else speak(text!, lang);
  };
  return (
    <span className={`play ${kind}${small ? " small" : ""}`} role="button" tabIndex={0} aria-label="Произношение" onClick={onTap} onKeyDown={onTap}>
      🔊
    </span>
  );
}
