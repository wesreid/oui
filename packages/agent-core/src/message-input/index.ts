/**
 * How the person entered a message, and how the reply reaches them.
 *
 * A message the person spoke, and the tab transcribed with speech
 * recognition, carries `{ mode: 'voice', language }` on its turn's context,
 * under `input`. A typed message carries nothing. The worker tells the model
 * the message was spoken and machine-transcribed, so a word it cannot make
 * sense of may be a mis-hearing; the host stores it on the user's message so
 * the chat can show the message was spoken.
 *
 * A reply that will be spoken rather than shown (a live call, where a voice
 * reads the reply out) carries `{ mode: 'voice' }` under `output`. The worker
 * then tells the model to write for the ear.
 *
 * A message a call service transcribed itself (a live call's speech-to-text)
 * can also say how sure the recogniser was of it, under `input.confidence`:
 * a recogniser hears words in background noise, and a message it was unsure
 * of may not be the person speaking at all.
 *
 * A message whose turn a call service ended itself, by deciding the person had
 * finished rather than paused, can also say how that was decided, under
 * `input.endOfTurn`: the end-of-turn probability and the threshold it was held
 * to, what took the turn, the pauses it waited through and the silence when it
 * was taken. It is the record of the decision, for the host to store with the
 * message; the worker tells the model nothing of it.
 *
 * Both arrive from outside the worker, so every reader takes them through
 * `readMessageInput` and `readReplyOutput`, which keep only what they
 * recognise.
 */

/** The key under a turn's context that carries how its message was entered. */
export const MESSAGE_INPUT_CONTEXT_KEY = 'input';

/** The ways a message can be entered besides typing. A typed message carries no `input`. */
export const MESSAGE_INPUT_MODES = ['voice'] as const;

export type MessageInputMode = (typeof MESSAGE_INPUT_MODES)[number];

/** The longest language tag kept: longer is not a language a recogniser names. */
export const MAX_MESSAGE_INPUT_LANGUAGE_CHARS = 16;

/**
 * How sure the speech recogniser was of a spoken message, as the service that
 * transcribed it measured the message's audio. Every number is optional: one
 * the recogniser did not measure is absent, never guessed.
 */
export interface MessageInputConfidence {
  /**
   * The language the recogniser heard this message in, as a BCP 47 tag ("es"),
   * whatever the language the call is in. Absent when it did not say.
   */
  language?: string;
  /** How sure the recogniser was of the language it heard, 0–1. */
  languageProbability?: number;
  /** The highest probability, 0–1, that a stretch of the audio held no speech at all. */
  noSpeechProb?: number;
  /** The mean log-probability of the words it decoded: 0 is certain, lower is less sure. */
  avgLogprob?: number;
  /** Seconds of the audio a voice-activity detector heard as speech. */
  voicedSeconds?: number;
  /** Seconds of audio transcribed. */
  audioSeconds?: number;
}

/** A message the person spoke: the language is the one the recogniser detected. */
export interface MessageInput {
  mode: MessageInputMode;
  /**
   * The language the recogniser detected, as a BCP 47 tag ("fr", "pt-BR").
   * Absent when it did not say.
   */
  language?: string;
  /** How sure the recogniser was of the message, when the service that transcribed it says. */
  confidence?: MessageInputConfidence;
  /** How the message's turn was ended, when the service that ended it says. */
  endOfTurn?: MessageInputEndOfTurn;
}

/**
 * How a call service decides that the person has finished: `adaptive`, by
 * its own end-of-turn probability and wait limits, or `agent`, where the
 * brain is sent provisional turns and may answer or wait.
 */
export const MESSAGE_INPUT_END_OF_TURN_MODES = ['adaptive', 'agent'] as const;

export type MessageInputEndOfTurnMode = (typeof MESSAGE_INPUT_END_OF_TURN_MODES)[number];

/**
 * What took the turn: the probability reaching the threshold (`confidence`),
 * the maximum wait (`max_wait`), the longer wait after the person asked for
 * time (`extended_wait`), the brain in `agent` mode (`agent`), or the caller's
 * own client when the call service had not taken it (`backstop`).
 */
export const MESSAGE_INPUT_END_OF_TURN_DECIDERS = ['confidence', 'max_wait', 'extended_wait', 'agent', 'backstop'] as const;

export type MessageInputEndOfTurnDecider = (typeof MESSAGE_INPUT_END_OF_TURN_DECIDERS)[number];

/**
 * Why a pause did not end the turn: the person ended on a filler ("uh"), a
 * thinking phrase ("let me see…"), a request to wait ("hold on"), a word that
 * leaves the sentence open ("and…"), or the probability was below the
 * threshold (`low_confidence`). The kind only, never the words.
 */
export const MESSAGE_INPUT_END_OF_TURN_HOLD_KINDS = ['filler', 'thinking', 'wait_request', 'open_ending', 'low_confidence'] as const;

export type MessageInputEndOfTurnHoldKind = (typeof MESSAGE_INPUT_END_OF_TURN_HOLD_KINDS)[number];

/** One pause the turn waited through: why it was held, and how long the silence lasted. */
export interface MessageInputEndOfTurnHold {
  kind: MessageInputEndOfTurnHoldKind;
  /** The silence, in whole milliseconds, before the person spoke again or the wait ended. */
  silenceMs: number;
}

/** The end-of-turn models' own probabilities that the turn was complete, 0–1, before they were fused. */
export interface MessageInputEndOfTurnSignals {
  /** From the audio: how the person sounded as they stopped. Absent when that model gave none. */
  audio?: number;
  /** From the running transcript. Absent when that model gave none. */
  text?: number;
}

/**
 * How a spoken message's turn was ended, as the call service that took it
 * decided. Every field is optional: one the service did not send is absent,
 * never guessed.
 */
export interface MessageInputEndOfTurn {
  /** The fused probability, 0–1, that the person had finished when the turn was taken (or sent). */
  probability?: number;
  /** The probability the turn was held to, 0–`MESSAGE_INPUT_END_OF_TURN_LIMITS.maxThreshold`: higher is more patient. */
  threshold?: number;
  /** How the session decides the end of a turn. */
  mode?: MessageInputEndOfTurnMode;
  /** What took the turn; null on a speculative turn, which has not been taken yet. */
  decidedBy?: MessageInputEndOfTurnDecider | null;
  /** The silence, in whole milliseconds, when the turn was taken, or when it was sent if provisional or speculative. */
  silenceMs?: number;
  /** Whether the turn waited through at least one pause it held (a hold or a doubtful pause) before it was taken. */
  held?: boolean;
  /** Each pause the turn waited through, in order: possibly none. */
  holds?: MessageInputEndOfTurnHold[];
  /** How many times speech after the turn was taken reopened it, before the reply was heard. */
  reopened?: number;
  /**
   * In `agent` mode, a turn sent at a pause before the call service took it:
   * the brain may answer it, or end with `stopReason: "waiting"` and no text.
   * Sent only to a brain whose endpoint declares `acceptsProvisionalTurns`.
   */
  provisional?: boolean;
  /**
   * A turn started early, at a pause likely to end it, that the call service
   * may still cancel if the person speaks again. Sent only to a brain whose
   * endpoint declares `acceptsSpeculativeTurns`.
   */
  speculative?: boolean;
  /** The end-of-turn models' own probabilities. */
  signals?: MessageInputEndOfTurnSignals;
}

/** The longest audio a message's confidence speaks of: longer is not one message's audio. */
export const MAX_MESSAGE_INPUT_SECONDS = 3_600;

/**
 * The lowest mean log-probability kept. Recognisers report a few units below
 * zero at worst; lower is not a log-probability.
 */
export const MIN_MESSAGE_INPUT_AVG_LOGPROB = -100;

/** The confidence's numbers. */
type MessageInputConfidenceNumber = Exclude<keyof MessageInputConfidence, 'language'>;

/** Each confidence number, and the closed range it must fall in to be kept. */
const CONFIDENCE_RANGES: Record<MessageInputConfidenceNumber, readonly [number, number]> = {
  languageProbability: [0, 1],
  noSpeechProb: [0, 1],
  avgLogprob: [MIN_MESSAGE_INPUT_AVG_LOGPROB, 0],
  voicedSeconds: [0, MAX_MESSAGE_INPUT_SECONDS],
  audioSeconds: [0, MAX_MESSAGE_INPUT_SECONDS],
};

/** A JSON object: not null, not an array. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** A finite number in the closed range [min, max]. */
function inRange(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
}

/** A whole number in the closed range [min, max]. */
function wholeInRange(n: unknown, min: number, max: number): n is number {
  return Number.isInteger(n) && inRange(n, min, max);
}

/** `value` when it is one of `known`, else undefined. */
function oneOf<T extends string>(value: unknown, known: readonly T[]): T | undefined {
  return typeof value === 'string' && (known as readonly string[]).includes(value) ? (value as T) : undefined;
}

/**
 * `value` as a message's confidence, or null when it holds none: the language
 * heard is kept only as a language tag (`readMessageInputLanguage`), each number
 * only as a finite number in its range, anything else is left out, and an
 * object with nothing left is null.
 */
export function readMessageInputConfidence(value: unknown): MessageInputConfidence | null {
  if (!isRecord(value)) return null;
  const kept: MessageInputConfidence = {};
  const language = readMessageInputLanguage(value.language);
  if (language) kept.language = language;
  for (const [key, [min, max]] of Object.entries(CONFIDENCE_RANGES) as [MessageInputConfidenceNumber, readonly [number, number]][]) {
    const n = value[key];
    if (inRange(n, min, max)) kept[key] = n;
  }
  return Object.keys(kept).length > 0 ? kept : null;
}

/** Limits on `MessageInputEndOfTurn`: past them a value is not the record of one turn, and is left out. */
export const MESSAGE_INPUT_END_OF_TURN_LIMITS = {
  /** The highest threshold a session may set. */
  maxThreshold: 0.95,
  /** The longest silence kept, in milliseconds: as long as the longest audio a message speaks of. */
  maxSilenceMs: MAX_MESSAGE_INPUT_SECONDS * 1_000,
  /** The most holds kept: the first this many valid ones, in order. */
  maxHolds: 64,
  /** The most reopenings kept: more is not one turn. */
  maxReopened: 1_000,
} as const;

/** One hold, or null when its kind is unknown or its silence is not whole milliseconds in range. */
function readHold(value: unknown): MessageInputEndOfTurnHold | null {
  if (!isRecord(value)) return null;
  const kind = oneOf(value.kind, MESSAGE_INPUT_END_OF_TURN_HOLD_KINDS);
  if (!kind || !wholeInRange(value.silenceMs, 0, MESSAGE_INPUT_END_OF_TURN_LIMITS.maxSilenceMs)) return null;
  return { kind, silenceMs: value.silenceMs };
}

/**
 * The holds a list gives, each read on its own and the first
 * `maxHolds` valid ones kept in order. An empty list is kept: the turn waited
 * through none. A list none of whose entries is a hold is left out, rather
 * than read as no holds.
 */
function readHolds(value: unknown): MessageInputEndOfTurnHold[] | undefined {
  if (!Array.isArray(value)) return undefined;
  if (value.length === 0) return [];
  const holds: MessageInputEndOfTurnHold[] = [];
  for (const entry of value) {
    const hold = readHold(entry);
    if (hold) holds.push(hold);
    if (holds.length === MESSAGE_INPUT_END_OF_TURN_LIMITS.maxHolds) break;
  }
  return holds.length > 0 ? holds : undefined;
}

/** The models' signals, each kept only as a probability 0–1; undefined when none is. */
function readSignals(value: unknown): MessageInputEndOfTurnSignals | undefined {
  if (!isRecord(value)) return undefined;
  const signals: MessageInputEndOfTurnSignals = {};
  if (inRange(value.audio, 0, 1)) signals.audio = value.audio;
  if (inRange(value.text, 0, 1)) signals.text = value.text;
  return Object.keys(signals).length > 0 ? signals : undefined;
}

/**
 * `value` as how a message's turn was ended, or null when it holds nothing
 * this runtime can keep. Each field is kept only when it is valid, and left
 * out otherwise: the probability and the signals as finite numbers 0–1, the
 * threshold 0–`maxThreshold`, the mode, the decider (or null) and each hold's
 * kind as one this runtime knows, the silences and `reopened` as whole numbers
 * within `MESSAGE_INPUT_END_OF_TURN_LIMITS`, and the flags as booleans.
 */
export function readMessageInputEndOfTurn(value: unknown): MessageInputEndOfTurn | null {
  if (!isRecord(value)) return null;
  const { maxThreshold, maxSilenceMs, maxReopened } = MESSAGE_INPUT_END_OF_TURN_LIMITS;
  const kept: MessageInputEndOfTurn = {};
  if (inRange(value.probability, 0, 1)) kept.probability = value.probability;
  if (inRange(value.threshold, 0, maxThreshold)) kept.threshold = value.threshold;
  const mode = oneOf(value.mode, MESSAGE_INPUT_END_OF_TURN_MODES);
  if (mode) kept.mode = mode;
  if (value.decidedBy === null) kept.decidedBy = null;
  else {
    const decidedBy = oneOf(value.decidedBy, MESSAGE_INPUT_END_OF_TURN_DECIDERS);
    if (decidedBy) kept.decidedBy = decidedBy;
  }
  if (wholeInRange(value.silenceMs, 0, maxSilenceMs)) kept.silenceMs = value.silenceMs;
  if (typeof value.held === 'boolean') kept.held = value.held;
  const holds = readHolds(value.holds);
  if (holds) kept.holds = holds;
  if (wholeInRange(value.reopened, 0, maxReopened)) kept.reopened = value.reopened;
  if (typeof value.provisional === 'boolean') kept.provisional = value.provisional;
  if (typeof value.speculative === 'boolean') kept.speculative = value.speculative;
  const signals = readSignals(value.signals);
  if (signals) kept.signals = signals;
  return Object.keys(kept).length > 0 ? kept : null;
}

/** A primary language subtag of 2–3 letters, then subtags of 2–8 letters or digits. */
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

/**
 * `value` as a language tag, canonical ("pt-br" → "pt-BR"), or null when it is
 * not one: not a string, too long, or not shaped as a tag.
 */
export function readMessageInputLanguage(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_MESSAGE_INPUT_LANGUAGE_CHARS) return null;
  if (!LANGUAGE_TAG.test(value)) return null;
  try {
    // Throws a RangeError for a tag that is shaped right but is not valid BCP 47.
    return Intl.getCanonicalLocales(value)[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * How a message was entered, when `value` says so in a way this runtime
 * knows; else null. An unknown mode, or a value that is not an object, is
 * null: the message is read as typed. A language that is not a language tag,
 * a confidence with no number in range (`readMessageInputConfidence`), or an
 * end of turn with nothing valid (`readMessageInputEndOfTurn`), is left out,
 * and the message is still read as spoken.
 */
export function readMessageInput(value: unknown): MessageInput | null {
  if (!isRecord(value)) return null;
  const mode = oneOf(value.mode, MESSAGE_INPUT_MODES);
  if (!mode) return null;
  const { language, confidence, endOfTurn } = value;
  const tag = readMessageInputLanguage(language);
  const sure = readMessageInputConfidence(confidence);
  const ended = readMessageInputEndOfTurn(endOfTurn);
  return {
    mode,
    ...(tag ? { language: tag } : {}),
    ...(sure ? { confidence: sure } : {}),
    ...(ended ? { endOfTurn: ended } : {}),
  };
}

/** The key under a turn's context that carries how its reply reaches the person. */
export const REPLY_OUTPUT_CONTEXT_KEY = 'output';

/** The ways a reply can reach the person besides being shown as text. A shown reply carries no `output`. */
export const REPLY_OUTPUT_MODES = ['voice'] as const;

export type ReplyOutputMode = (typeof REPLY_OUTPUT_MODES)[number];

/**
 * What the voice that reads a spoken reply can be directed with: the inline
 * tags its speech engine honours (`[laughs]`, `[whispering]`), and how to use
 * them. The service that speaks the reply sends it, since only it knows which
 * engine will read the reply; the model is told it may use those tags.
 */
export interface VoiceDirections {
  /** The speech engine the tags are for, as the service names it. */
  engine: string;
  /** The tags the engine honours, each exactly as it is written in the text. */
  tags: string[];
  /** How and when to use them, in the service's words. */
  guidance: string;
}

/** Limits on `VoiceDirections`: longer is not a direction contract, and is left out. */
export const VOICE_DIRECTIONS_LIMITS = {
  engineChars: 64,
  tags: 64,
  tagChars: 64,
  guidanceChars: 2_000,
} as const;

/** A reply that will be spoken: a voice reads its text out, and nothing of it is shown. */
export interface ReplyOutput {
  mode: ReplyOutputMode;
  /** The voice's direction tags, when the speaking service offers them. */
  voiceDirections?: VoiceDirections;
}

/** Any control character but none of the ordinary whitespace a guidance paragraph may hold. */
// eslint-disable-next-line no-control-regex
const DIRECTION_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const LINE_CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * `value` as voice directions, or null when it is not one: an engine, a list
 * of tags and guidance, each a non-blank string within `VOICE_DIRECTIONS_LIMITS`
 * and free of control characters (guidance may break lines). Tags are kept
 * once each, in order.
 */
export function readVoiceDirections(value: unknown): VoiceDirections | null {
  if (!isRecord(value)) return null;
  const { engine, tags, guidance } = value;
  const line = (s: unknown, max: number): s is string => typeof s === 'string' && s.trim().length > 0 && s.length <= max && !LINE_CONTROL.test(s);
  if (!line(engine, VOICE_DIRECTIONS_LIMITS.engineChars)) return null;
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > VOICE_DIRECTIONS_LIMITS.tags) return null;
  if (!tags.every((t) => line(t, VOICE_DIRECTIONS_LIMITS.tagChars))) return null;
  if (typeof guidance !== 'string' || !guidance.trim() || guidance.length > VOICE_DIRECTIONS_LIMITS.guidanceChars || DIRECTION_CONTROL.test(guidance)) {
    return null;
  }
  return { engine: engine.trim(), tags: [...new Set((tags as string[]).map((t) => t.trim()))], guidance: guidance.trim() };
}

/**
 * How a reply reaches the person, when `value` says so in a way this runtime
 * knows; else null, and the reply is shown as text. Anything but the mode and
 * well-formed `voiceDirections` is left out; malformed directions are left
 * out and the reply is still spoken.
 */
export function readReplyOutput(value: unknown): ReplyOutput | null {
  if (!isRecord(value)) return null;
  const mode = oneOf(value.mode, REPLY_OUTPUT_MODES);
  if (!mode) return null;
  const directions = readVoiceDirections(value.voiceDirections);
  return { mode, ...(directions ? { voiceDirections: directions } : {}) };
}
