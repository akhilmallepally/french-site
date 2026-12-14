// Listen buttons (Prompt 96): the pure part, with no browser APIs, so it's unit-tested
// (lib/speech.test.ts). The browser part is lib/speech-player.ts; the buttons are components/listen.tsx.
// Speech comes from the device (Web Speech API): no audio files, no server calls, no accounts.

/** The rate of the 🐢 Slow switch. */
export const SLOW_RATE = 0.7;
/** localStorage key for the Slow switch ("1" = on). */
export const SLOW_KEY = "parlons-listen-slow";

/** Pauses between spoken parts, in ms. */
export const PAUSE = { sentence: 0, variant: 350, paragraph: 600 } as const;

/** One utterance, then a pause before the next one. */
export type SpeechChunk = { text: string; pauseAfter: number; /** Dialogues: who is speaking (0 is the first). */ speaker?: number };

/** Pitch for speakers who have to share a voice (round 0, then 1, then 2). */
export const SHARED_VOICE_PITCH = [1, 1.3, 0.75] as const;

/**
 * Which of `voiceCount` French voices speaker `speaker` gets, and at what pitch: a voice each while
 * there are enough, then the same voices again at another pitch.
 */
export function speakerVoice(speaker: number, voiceCount: number): { voice: number; pitch: number } {
  const n = Math.max(1, voiceCount);
  return { voice: speaker % n, pitch: SHARED_VOICE_PITCH[Math.floor(speaker / n) % SHARED_VOICE_PITCH.length] };
}

type VoiceLike = { name: string; lang: string; localService?: boolean; default?: boolean };

const langOf = (v: VoiceLike) => v.lang.replace(/_/g, "-").toLowerCase();
// Online and "natural" voices (Google, Microsoft Edge, Apple's enhanced ones) sound much better.
const GOOD_VOICE = /google|natural|online|premium|enhanced/i;

/**
 * The French voices, best first: fr-FR, then any other fr-* (or plain "fr"); within each, a
 * better-quality voice first, then the device's default, then the list's own order.
 */
export function rankFrenchVoices<V extends VoiceLike>(voices: readonly V[]): V[] {
  const score = (v: V) => {
    const lang = langOf(v);
    if (lang !== "fr" && !lang.startsWith("fr-")) return -1;
    return (lang === "fr-fr" ? 4 : 0) + (GOOD_VOICE.test(v.name) ? 2 : 0) + (v.default ? 1 : 0);
  };
  return voices
    .map((v) => ({ v, s: score(v) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s) // stable: equal scores keep the list's order
    .map((x) => x.v);
}

/** The best French voice, or null. */
export function pickFrenchVoice<V extends VoiceLike>(voices: readonly V[]): V | null {
  return rankFrenchVoices(voices)[0] ?? null;
}

// "+ infinitive", "+ participe passé", "+ nom"…: grammar slots in vocab entries, never read aloud.
const SLOT =
  /\+\s*(?:participe passé|past participle|participe|participle|infinitive|infinitif|indicatif|indicative|subjonctif|subjunctive|inversion|noun|nom|adjective|adjectif|nombre|number|-ant)(?!\p{L})/giu;

/** Cleans one piece of French: no brackets, slots, hints, markup or stray symbols. */
function tidy(text: string): string {
  let t = text;
  for (let i = 0; i < 3 && /\([^()]*\)|\[[^[\]]*\]/.test(t); i++) t = t.replace(/\([^()]*\)|\[[^[\]]*\]/g, " "); // (m.), (de), [sic]
  t = t
    .replace(SLOT, " ")
    .replace(/<[^>]*>/g, " ") // markup
    .replace(/[*_`#~|{}<>«»“”"+=()[\]]/g, " ") // emphasis, quotes and leftovers
    .replace(/(^|\s)-(?=\p{L})/gu, "$1") // "-er" (an ending) is read as "er"
    .replace(/\s*(?:…|\.\.\.)\s*/g, " ") // "J'ai … ans." : the gap isn't read
    .replace(/\s+([,.;:!?])/g, (m, p: string) => (p === "," || p === "." ? p : ` ${p}`))
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^[,.;:]+\s*/, "")
    .replace(/\s*[,;:]+$/, "");
  return /\p{L}/u.test(t) ? t : "";
}

/**
 * The parts of a vocab entry, an example or a glossary word to speak, in order. "A / B" and "A → B"
 * give both parts, read with a short pause between them; brackets, grammar slots and markup are
 * dropped. Returns [] when nothing French is left.
 */
export function speechParts(text: string): string[] {
  return text
    .split(/\s+\/\s+|\s*→\s*/)
    .map(tidy)
    .filter(Boolean);
}

// A full stop after these isn't the end of a sentence ("M. Blanc", "p. ex.").
const ABBREVIATION = /(?:^|[\s(])(?:\p{Lu}|Mme|Mlle|Mgr|Dr|Pr|St|Ste|cf|ex|p|etc|av|apr|J\.-C)\.$/u;

/** Splits a long text into sentences (Chrome cuts some online voices off after about 15 seconds). */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?…]+[»”"]?(?=\s|$)/g)) {
    const end = m.index + m[0].length;
    const piece = text.slice(start, end).trim();
    if (m[0] === "." && ABBREVIATION.test(piece)) continue;
    if (piece) out.push(piece);
    start = end;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

/** The chunks for a single item (a vocab entry, an example, a glossary word, a review card). */
export function itemChunks(text: string): SpeechChunk[] {
  return speechParts(text).flatMap((part, i, all) => {
    const sentences = splitSentences(part).map(tidy).filter(Boolean);
    return sentences.map((s, j) => ({ text: s, pauseAfter: j < sentences.length - 1 ? PAUSE.sentence : i < all.length - 1 ? PAUSE.variant : 0 }));
  });
}

/** The chunks for a whole reading text: paragraph by paragraph, sentence by sentence. */
export function paragraphChunks(paragraphs: readonly string[]): SpeechChunk[] {
  const out: SpeechChunk[] = [];
  paragraphs.forEach((p) => {
    const sentences = splitSentences(p).map(tidy).filter(Boolean);
    sentences.forEach((s, j) => out.push({ text: s, pauseAfter: j < sentences.length - 1 ? PAUSE.sentence : PAUSE.paragraph }));
  });
  if (out.length) out[out.length - 1].pauseAfter = 0;
  return out;
}
