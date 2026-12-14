// Listen buttons (Prompt 96): the browser part. One shared player for the whole page: starting one
// button stops any other, a second tap stops it, and the 🐢 Slow switch applies to every button.
// The device speaks (window.speechSynthesis); nothing is fetched, sent or stored except the Slow
// switch (localStorage). Read in components with useSyncExternalStore (components/listen.tsx).
import { rankFrenchVoices, SLOW_KEY, SLOW_RATE, speakerVoice, type SpeechChunk } from "@/lib/speech";

export type SpeechState = {
  /** null until the voices are known; false when there's no speech or no French voice. */
  ready: boolean | null;
  slow: boolean;
  /** The button that's playing, or null. */
  playing: string | null;
};

const SERVER_STATE: SpeechState = { ready: null, slow: false, playing: null };
let state: SpeechState = SERVER_STATE;
let voices: SpeechSynthesisVoice[] = []; // French, best first
let started = false;
let run = 0; // each play() gets a number; callbacks from an older run are ignored
let current: SpeechSynthesisUtterance | null = null; // kept so the browser doesn't drop its events
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(patch: Partial<SpeechState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

const synth = (): SpeechSynthesis | null => (typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined" ? window.speechSynthesis : null);

/** Reads the voices once they're loaded (Chrome fills the list later and fires voiceschanged). */
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  let slow = false;
  try {
    slow = window.localStorage.getItem(SLOW_KEY) === "1";
  } catch {}
  state = { ...state, slow };
  const s = synth();
  if (!s) return set({ ready: false });
  let loaded = false;
  const load = () => {
    voices = rankFrenchVoices(s.getVoices());
    if (voices.length) return set({ ready: true });
    if (state.ready === null && loaded) set({ ready: false });
  };
  s.addEventListener?.("voiceschanged", () => {
    loaded = true;
    load();
  });
  load();
  // Some browsers never fire voiceschanged: after a while, an empty list means no French voice.
  setTimeout(() => {
    loaded = true;
    if (state.ready === null) load();
  }, 3000);
}

export const speechPlayer = {
  subscribe(listener: () => void) {
    start();
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  get: () => state,
  getServer: () => SERVER_STATE,

  setSlow(slow: boolean) {
    try {
      window.localStorage.setItem(SLOW_KEY, slow ? "1" : "0");
    } catch {}
    set({ slow });
  },

  stop() {
    run++;
    clearTimeout(timer);
    current = null;
    synth()?.cancel();
    if (state.playing !== null) set({ playing: null });
  },

  /** Plays the chunks in order for button `id`; tapping the playing button again stops it. */
  toggle(id: string, chunks: SpeechChunk[]) {
    const playingThis = state.playing === id;
    speechPlayer.stop();
    const s = synth();
    if (playingThis || !s || !voices.length || !chunks.length) return;
    const mine = ++run;
    set({ playing: id });
    const next = (i: number) => {
      if (mine !== run) return;
      if (i >= chunks.length) {
        current = null;
        return set({ playing: null });
      }
      const u = new SpeechSynthesisUtterance(chunks[i].text);
      // A chunk with no speaker (lessons, reading) uses the best voice at its normal pitch.
      const who = speakerVoice(chunks[i].speaker ?? 0, voices.length);
      u.voice = voices[who.voice];
      u.lang = voices[who.voice].lang;
      u.pitch = who.pitch;
      u.rate = state.slow ? SLOW_RATE : 1;
      const done = () => {
        if (mine !== run || current !== u) return; // an old run, or a second event for this utterance
        current = null;
        const pause = chunks[i].pauseAfter;
        if (pause) timer = setTimeout(() => next(i + 1), pause);
        else next(i + 1);
      };
      u.onend = done;
      u.onerror = done;
      current = u;
      s.speak(u);
    };
    next(0);
  },
};

if (typeof window !== "undefined") {
  // Leaving the page (or a client-side navigation away) stops the voice.
  window.addEventListener("pagehide", () => speechPlayer.stop());
}
