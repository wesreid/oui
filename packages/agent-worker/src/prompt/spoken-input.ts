/**
 * A message the person spoke says so.
 *
 * The tab transcribes speech and sends the words as the person's message, with
 * `context.input = { mode: 'voice', language }`. Speech recognition mis-hears:
 * a product name, a number, a word that sounds like another. Read as typed, a
 * mis-heard word is taken literally and acted on. Told the message was
 * spoken, the model reads an odd word as a likely mis-hearing, and asks when
 * one leaves the request ambiguous.
 *
 * - **What is read:** `readMessageInput` from `@ouispec/agent-core` keeps only
 *   a known mode, a well-formed language tag and the recogniser's confidence
 *   numbers in range; anything else is read as typed, and a typed message is
 *   given nothing.
 * - **Doubt:** a call service that transcribes the speech itself (a live call)
 *   says how sure the recogniser was (`input.confidence`). A recogniser writes
 *   words for background noise: on a live call on 2026-12-01, four scraps of
 *   very quiet audio came back as "Thank you." and "You", at a language
 *   probability of 0.21–0.43 where the person's real words scored 0.996–1.0.
 *   When any number crosses the recogniser's own bar for silence or a guess
 *   (`recognitionDoubted`), the line says the message may not be the person
 *   speaking, and the model asks rather than acts on it.
 * - **How the turn was ended** (`input.endOfTurn`, from a call service that
 *   decides when the person has finished) is kept on the turn's context for
 *   the host to store, and is not part of the line: the turn reaching the
 *   model at all means the call service judged it finished, and the model
 *   answers it the same whatever the probability or the pauses before it.
 * - **Where it goes:** in the turn's context, straight after the turn's
 *   message (step-messages.ts), never in the system prompt or in the
 *   message itself. The system prompt and the tools are a cached prefix, and
 *   the next turn sends the message as the host stored it, without this line:
 *   on the message, it made that turn write the conversation from there to the
 *   cache again.
 */
import { MESSAGE_INPUT_CONTEXT_KEY, readMessageInput, type MessageInput, type MessageInputConfidence } from '@ouispec/agent-core';

/**
 * The recogniser's bars, as Whisper sets them: less sure of the language than
 * this, it fell back to the caller's (`LANGUAGE_HINT_BELOW` in Closure Studio's
 * speech-to-text); a window more likely than this to hold no speech is silence
 * to it (`no_speech_threshold`); words decoded below this mean log-probability
 * are a guess (`log_prob_threshold`).
 */
export const DOUBTED_RECOGNITION = {
  languageProbabilityBelow: 0.5,
  noSpeechProbAbove: 0.6,
  avgLogprobBelow: -1.0,
} as const;

/** How the turn's message was entered, from the turn's context; null when typed. */
export function readClientMessageInput(context: Record<string, unknown> | null | undefined): MessageInput | null {
  return readMessageInput(context?.[MESSAGE_INPUT_CONTEXT_KEY]);
}

/** The language's English name ("French"), or null when this runtime has none for the tag. */
function languageName(tag: string): string | null {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(tag) ?? null;
  } catch {
    return null;
  }
}

/** Whether the recogniser's numbers say it may have heard words where there were none. A number not given raises no doubt. */
export function recognitionDoubted(confidence: MessageInputConfidence | undefined): boolean {
  if (!confidence) return false;
  const { languageProbability, noSpeechProb, avgLogprob } = confidence;
  return (
    (languageProbability !== undefined && languageProbability < DOUBTED_RECOGNITION.languageProbabilityBelow) ||
    (noSpeechProb !== undefined && noSpeechProb > DOUBTED_RECOGNITION.noSpeechProbAbove) ||
    (avgLogprob !== undefined && avgLogprob < DOUBTED_RECOGNITION.avgLogprobBelow)
  );
}

/**
 * What the model is told about a spoken message: one line. The language named is
 * the one the recogniser heard this message in (`confidence.language`), else the
 * call's (`language`).
 */
export function spokenInputText(input: MessageInput): string {
  const heard = input.confidence?.language ?? input.language;
  const name = heard ? languageName(heard) : null;
  const language = heard ? ` The language detected was ${name ? `${name} (${heard})` : heard}.` : '';
  const doubt = recognitionDoubted(input.confidence)
    ? ' Speech recognition was unsure it heard words at all, so this message may be background noise rather than the user speaking: ' +
      'if it does not fit the conversation, do not act on it; ask the user to say it again.'
    : '';
  return (
    `<input>The user spoke their newest message and speech recognition transcribed it, so it may contain recognition errors.${language} ` +
    `If a likely mis-hearing makes the request ambiguous, ask the user what they meant rather than guess.${doubt}</input>`
  );
}
