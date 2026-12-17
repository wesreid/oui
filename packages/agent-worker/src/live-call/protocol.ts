/**
 * The live-call turn: what the service running a call sends for each turn,
 * and the event stream the agent answers with.
 *
 * The call service hears the person, transcribes them, and speaks the reply in
 * the character's voice. The agent is the product's: it holds the
 * conversation, its tools, its UI actions and its approvals. Each turn is one
 * request:
 *
 *   POST <the product's route>
 *   Authorization: Bearer <credential>
 *   Content-Type: application/json
 *   Accept: text/event-stream
 *
 *   { sessionId, clientRef, turnId, kind, text, input?, output?, supersedes?, disclosureLine?, previousReply?, client?: { ui?, vision?, capture?, handoff? } }
 *
 * `input` is `{ mode: 'voice', language?, confidence?, endOfTurn? }` for what
 * the person said, `confidence` being how sure the call service's speech
 * recogniser was and the language it heard (`{ language?, languageProbability?,
 * noSpeechProb?, avgLogprob?, voicedSeconds?, audioSeconds? }`) and `endOfTurn` how the call service
 * decided the person had finished (`{ probability?, threshold?, mode?,
 * decidedBy?, silenceMs?, held?, holds?, reopened?, provisional?,
 * speculative?, signals? }`), and `{ mode: 'text' }` for what they typed
 * during the call. `endOfTurn` is the record of that decision, for the host
 * to store with the message: the model is told nothing of it. This worker
 * never declares `acceptsProvisionalTurns`, so it is never sent a provisional
 * turn (which may be answered with `stopReason: "waiting"`). A host that turns
 * on `speculativeTurns` declares `acceptsSpeculativeTurns`, and is then sent a
 * turn early (`endOfTurn.speculative: true`), before the call service has
 * taken it, followed by a `turn_taken` notice when it takes it (below), or by
 * a closed connection and the turn's id in a later request's `supersedes` when
 * the person spoke on instead. `output` is
 * `{ mode: 'voice', voiceDirections? }` when a voice reads the reply out, with
 * the tags that voice can be directed with. `disclosureLine`, on an `opening`
 * turn, is what the call service has just said to the person before the
 * agent's greeting (that they are talking with an AI assistant), as spoken.
 * `previousReply` is how much of the turn before this one the person heard:
 * `{ turnId, charactersSent, charactersVoiced, estimated, cutOff }`. Counts,
 * never words, for the host to decide what it may take as said: the model is
 * told nothing of it.
 * `client.ui`, when the person's page sent its UI into the call, is that page
 * as its typed turns carry it: `{ buildId?, currentPath?, oui?, uiKnowledge? }`.
 *
 * `client.vision`, when the character may see the caller, is
 *
 *   { seeing, remarks, canLook, absent: 'camera_off' | 'turned_off' | null,
 *     look: { url, token, expiresAt } | null, observation: '<one sentence>' | null }
 *
 * No turn carries a picture. `seeing`: the character may see
 * the caller; `remarks`: it may bring up what it sees unprompted. With
 * `canLook`, the model is given the `look` tool, which asks the call service's
 * `look.url` a question about the caller's camera with `look.token` and is
 * answered in words; it is told to look only when the conversation calls for
 * it. Without, it is told it cannot see the caller, and why (`absent`). The
 * token, a look's question and answer, and the observation are never logged
 * or emitted.
 *
 * A `glance` turn is the call service's look between turns: nobody has spoken
 * for a while, and its own look noticed something worth a remark. `text` is
 * empty, `client.vision.remarks` is on and `client.vision.observation` says
 * what was noticed. The model phrases one short remark on it (and may look for
 * more), or says nothing: an empty answer is `done` with no `text`, and the
 * call stays silent. `observation` is read on a glance only.
 *
 * `client.capture`, on every turn of a session whose client defined capture
 * plans, is
 *
 *   { plans: [{ key, title, offerWhen }], control: { url, token, expiresAt },
 *     active: { captureId, plan, status, step: { id, label, index, of } | null } | null,
 *     update: '<words>' | null }
 *
 * With plans and a control route, the model has `capture_start`,
 * `capture_status` and `capture_stop` (capture/capture-tools.ts), which call
 * the route with the token. Everything it learns of a capture is words: no
 * turn or tool carries a photo. A `capture` turn is the call service passing
 * on what happened in a capture: `text` is empty, `client.capture.update`
 * says what happened, and the model reads `liveCallCaptureMessage(update)`
 * where the person's words would be. It narrates it in a short line, or says
 * nothing. The call service sends `client.capture` and `capture` turns only to
 * a brain whose endpoint declares `acceptsCapture`: a worker before them
 * refuses a turn kind it does not know. The token and the update's words are
 * never logged.
 *
 * `client.handoff`, on every turn of a session whose call can move to the
 * caller's other device, is
 *
 *   { control: { url, token, expiresAt },
 *     device: { formFactor: 'phone' | 'tablet' | 'desktop' | 'unknown', switches } | null,
 *     offer: { handoffId, purpose, expiresAt } | null,
 *     update: '<words>' | null }
 *
 * With a control route, the model has `call_handoff({ purpose })`
 * (handoff/handoff-tool.ts), which calls the route with the token: a QR code
 * appears on the caller's screen, and the model never gets the code or the
 * link. A `device` turn is the call service passing on what happened to the
 * caller's devices (an offer, a switch, a device brought back, revoked or
 * lost, a code that expired): `text` is empty, `client.handoff.update` says
 * what happened, and the model reads `liveCallDeviceMessage(update)` where the
 * person's words would be. It answers with one short sentence, or with
 * nothing. Capture updates that arrived with it ride the same turn, in
 * `client.capture.update`. The call service sends `client.handoff` and
 * `device` turns only to a brain whose endpoint declares `acceptsHandoff`: a
 * worker before them refuses a turn kind it does not know. The token and the
 * update's words are never logged.
 *
 * and the answer is `200 text/event-stream`:
 *
 *   event: text       data: { "text": "…", "speak"?: "…", "speakNow"?: true }       the reply, piece by piece
 *   event: readback   data: { "approvalId", "text", "speak"?, "expiresAt" }         an approval's readback, verbatim
 *   event: done       data: { "stopReason"?: "…" }                                  the turn is over
 *   event: error      data: { "code": "…", "message": "…" }                         the turn failed
 *
 * with `: keep-alive` comments while nothing else is sent.
 *
 * **Taken.** To a brain that takes speculative turns, the call service says
 * when it takes one, the moment it does, on the same route with the same
 * credential:
 *
 *   { "kind": "turn_taken", "sessionId", "clientRef", "turnId" }
 *
 * answered `204` with no body, for a turn this worker holds and for one it
 * does not know (finished, superseded or never seen) alike.
 *
 * **Shown and spoken.** `text` is the reply as people read it: the call's
 * captions, its transcript and every copy a person sees. `speak`, when a
 * piece carries it, is the same piece as the voice says it ("It's priced at
 * twenty-six seven ninety-five." beside "It's priced at $26,795."), voice
 * directions included; the call service speaks it in place of `text`. A piece
 * without `speak` is said as written, as before `speak` existed. Pieces are
 * concatenated per stream: what is shown is every piece's `text`, in order;
 * what is said is every piece's `speak`, or its `text` where it has none. So
 * a piece belongs to both streams at once, and its caption and its audio stay
 * together. `speak: ""` shows a piece and says nothing of it (a stock number
 * on screen); `text: ""` with `speak` says a piece and shows nothing (a
 * direction of the voice's own). A piece blank in both is no reply.
 *
 * **Spoken now.** `speakNow: true` on a piece has the call service speak
 * every complete sentence sent so far, that piece's included, at once,
 * however short, instead of holding the reply's first words until they are
 * long enough to stand alone or the stream pauses. It is for a short first
 * line ("Okay.", "Got it.") that would otherwise wait for the next sentence.
 * What follows starts the speech again from its own first sentence; an
 * unfinished sentence still waits for its end. Only `true` is sent: a piece
 * without it is spoken as before.
 */
import { readMessageInput, readReplyOutput, type MessageInput, type ReplyOutput } from '@ouispec/agent-core';
import { VISION_LIMITS, readTurnVision, type TurnVision } from '../prompt/vision.js';
import { CAPTURE_LIMITS, readTurnCapture, type TurnCapture } from '../prompt/capture.js';
import { HANDOFF_LIMITS, readTurnHandoff, type TurnHandoff } from '../prompt/handoff.js';
import { escapeTagText } from '../prompt/escape.js';

/**
 * `message`: the person said `text`. `opening`: the call has just connected;
 * nothing has been said, and the agent greets. `glance`: nobody has spoken for
 * a while and the caller's picture changed; the agent remarks on it, or says
 * nothing. `capture`: something happened in a photo capture
 * (`client.capture.update`); the agent says it in a short line, or says
 * nothing. `device`: something happened to the caller's devices
 * (`client.handoff.update`); the agent says it in one short
 * sentence, or says nothing.
 */
export const LIVE_CALL_TURN_KINDS = ['message', 'opening', 'glance', 'capture', 'device'] as const;

export type LiveCallTurnKind = (typeof LIVE_CALL_TURN_KINDS)[number];

/**
 * The person's page, as it sent its UI into the call: the same context a typed
 * turn from that page carries, by the same names. The handler puts `oui`,
 * `uiKnowledge` and `currentPath` on the turn's context, so the turn's UI tools
 * are the page's, as on a typed turn.
 */
export interface LiveCallClientUi {
  /** The OUI build the page runs: its manifest's `buildId`. */
  buildId?: string;
  /** Where the person is in the page, as a typed turn's `currentPath`. */
  currentPath?: string;
  /** The page's OUI snapshot, as a typed turn's `context.oui` (`CLIENT_SNAPSHOT_KEY`). */
  oui?: Record<string, unknown>;
  /** The page's knowledge for the turn, as a typed turn's `context.uiKnowledge` (`CLIENT_KNOWLEDGE_KEY`). */
  uiKnowledge?: Record<string, unknown>;
}

/** What the call service says of the person's own side of the call. */
export interface LiveCallClient {
  /** Their page's latest UI, when it sent one into the call. */
  ui: LiveCallClientUi | null;
  /**
   * Whether and how the character may look at their camera, when the call
   * service said (`client.vision`); null when it said nothing (vision is off
   * for the session, the brain does not take it, or the call service predates
   * it). Set as the turn payload's `vision`.
   */
  vision: TurnVision | null;
  /**
   * The session's photo captures, when its client defined capture plans
   * (`client.capture`): the plans, the route and token the capture tools call,
   * the capture running now, and what happened in it since the brain last
   * heard. Null when the call service said nothing of captures. Set as the
   * turn payload's `capture`.
   */
  capture: TurnCapture | null;
  /**
   * The call moving between the caller's devices, when it can
   * (`client.handoff`): the route and token `call_handoff` calls,
   * the device the call is live on, an open offer, and what happened to the
   * devices since the brain last heard. Null when the call service said
   * nothing of hand-offs. Set as the turn payload's `handoff`.
   */
  handoff: TurnHandoff | null;
}

/**
 * How much of a reply the person heard (`previousReply`), in characters:
 * Unicode code points of what was sent to be said (`speak` where a piece had
 * it, else `text`), voice directions and spaces included, with none counted
 * after the last word. `[...spoken.trimEnd()].length` counts the same;
 * `spoken.length` counts an emoji twice.
 */
export interface LiveCallPreviousReply {
  /** The turn the reply answered. */
  turnId: string;
  /** Characters the call service was sent to say before the turn ended or was stopped. */
  charactersSent: number;
  /** How many of them were voiced to the person, from the first. */
  charactersVoiced: number;
  /**
   * `charactersVoiced` is an estimate: the reply was stopped partway through a
   * stretch of speech, or is still being said. False when every stretch was
   * voiced whole or not at all.
   */
  estimated: boolean;
  /** The person cut the reply off before all of it was voiced. */
  cutOff: boolean;
}

/** A live-call turn request, as read: every field checked, `input` and `output` kept only as far as they are known. */
export interface LiveCallTurnRequest {
  /** The call service's session. */
  sessionId: string;
  /** The product's own conversation reference, set when the call was created: the host resolves its conversation, user and room from it. */
  clientRef: string;
  /** Unique per turn; the turn runs under this id. */
  turnId: string;
  kind: LiveCallTurnKind;
  /** What the person said, as transcribed. Empty for `opening`, `glance`, `capture` and `device`. */
  text: string;
  /**
   * How `text` was entered: `{ mode: 'voice', language?, confidence?, endOfTurn? }`
   * for what the person said, where `confidence` is how sure the call service's
   * speech recogniser was (`MessageInputConfidence`), when it transcribed the
   * speech itself, and `endOfTurn` how it decided the person had finished
   * (`MessageInputEndOfTurn`), when it took the turn itself. Null for a message
   * they typed during the call (`{ mode: 'text' }` on the wire), for `opening`,
   * `glance`, `capture` and `device`, and when not said: a typed message is read
   * as typed, with no spoken-input line. It reaches the turn's context as
   * `input`, and the host's `resolveTurn` as it is, so the host can store both
   * with the message. The model is told when recognition doubted the words
   * (`spokenInputText`), and nothing of `endOfTurn`.
   */
  input: MessageInput | null;
  /**
   * How the reply reaches the person: `{ mode: 'voice' }` when a voice reads
   * it out, with `voiceDirections` when that voice can be directed by inline
   * tags (the model is told it may use them).
   */
  output: ReplyOutput | null;
  /** Turns this one replaces: the call service closed their streams because the person spoke again. */
  supersedes: string[];
  /**
   * On an `opening` turn: what the call service has already said to the person
   * before the agent greets them (its disclosure that they are talking with
   * an AI assistant), as spoken. The model is told it was said, so its greeting
   * follows on from it instead of repeating it. Null when none was sent, and on
   * a `message` turn, where it is not read.
   */
  disclosureLine: string | null;
  /**
   * How much of the turn before this one the person heard, when the call
   * service counts it. Null on the session's first turn, and from a call
   * service that does not say. It reaches `resolveTurn` as it is; the model is
   * told nothing of it.
   */
  previousReply: LiveCallPreviousReply | null;
  /**
   * The person's own side of the call: their page's latest UI, when the page
   * sent it into the call (`client.ui`), and whether the character may look
   * at their camera (`client.vision`). Null when the call service said nothing of either, as
   * for a call with no page (a phone call). A `glance` always has
   * `client.vision` with `remarks` on and an `observation`; a `capture`
   * always has `client.capture` with an `update`; a `device` always has
   * `client.handoff` with an `update`.
   */
  client: LiveCallClient | null;
}

/**
 * A piece of a reply as it is shown (`text`) and, when the voice says it
 * otherwise, as it is said (`speak`). Without `speak` the voice says `text`.
 * `speakNow: true` has it spoken at once ("Spoken now" in the file's comment).
 * See the file's comment for how pieces join.
 *
 * It is the call service's `text` event, field for field (Closure's
 * `ClientBrainText`, `@closurestudio/realtime-contracts` 0.51.0), declared here
 * without depending on it: that package is private to Closure's registry, and
 * this one is public.
 */
export interface LiveCallSpokenText {
  /** As people read it: captions, transcript, every copy a person sees. */
  text: string;
  /** As the voice says it, voice directions included. Absent: `text` is said. */
  speak?: string;
  /**
   * Speak every complete sentence sent so far, this piece's included, at once,
   * however short. Only ever `true` on the wire; absent, the piece is spoken
   * as before.
   */
  speakNow?: boolean;
}

/**
 * A line of the host's own that the call says (an opening's greeting, a
 * holding line): its words, or its shown and spoken forms
 * (`{ text: 'One moment while I check the 2020 Highlander.', speak: 'One moment while I check the twenty-twenty Highlander.' }`),
 * with `speakNow: true` to have it spoken at once.
 */
export type LiveCallLine = string | LiveCallSpokenText;

/**
 * `line` as a piece to send: trimmed, with `speak` kept only where it says
 * something other than `text`, and `speakNow` only when it is `true`. Null
 * when there is nothing to show or say (null, undefined, blank). What is
 * neither a string nor `{ text: string, speak?: string, speakNow?: boolean }`
 * is refused, naming `what`.
 */
export function readLiveCallLine(line: unknown, what: string): LiveCallSpokenText | null {
  if (line === null || line === undefined) return null;
  if (typeof line === 'string') return line.trim() ? { text: line.trim() } : null;
  const piece = line as Partial<Record<keyof LiveCallSpokenText, unknown>>;
  if (
    typeof line !== 'object' ||
    Array.isArray(line) ||
    typeof piece.text !== 'string' ||
    (piece.speak !== undefined && typeof piece.speak !== 'string') ||
    (piece.speakNow !== undefined && typeof piece.speakNow !== 'boolean')
  ) {
    throw new Error(`[agent-sdk] ${what} must be a string or { text: string, speak?: string, speakNow?: boolean }`);
  }
  const text = piece.text.trim();
  const speak = piece.speak?.trim();
  if (!text && !speak) return null;
  return {
    text,
    ...(speak === undefined || speak === text ? {} : { speak }),
    ...(piece.speakNow === true ? { speakNow: true } : {}),
  };
}

/**
 * The key a turn's `agent:token` event carries a piece's spoken form under,
 * for a host that writes one (its runner's `observe` adds it beside `text`).
 * The live-call handler sends it as the `text` event's `speak`; the room and
 * every other reader of the event read past it.
 */
export const LIVE_CALL_SPEAK_KEY = 'speak';

/**
 * The key a turn's `agent:token` event carries `true` under when its piece is
 * to be spoken at once, for a host that marks one (its runner's `observe` adds
 * it beside `text`, as it adds `speak`). The live-call handler sends it as the
 * `text` event's `speakNow`, only when it is `true`; a value that is not a
 * boolean is read past, as a `speak` that is not a string is. The room and
 * every other reader of the event read past it.
 */
export const LIVE_CALL_SPEAK_NOW_KEY = 'speakNow';

/** The events of a live-call turn's response stream. */
export interface LiveCallStreamEvents {
  /**
   * A piece of the reply: `text` as it is shown, `speak` (when present) as it
   * is said, and `speakNow: true` when what has been sent so far is to be
   * spoken at once. Pieces are concatenated in order, each stream on its own.
   */
  text: LiveCallSpokenText;
  /**
   * The turn stopped at a call that needs the person's approval: `text` is its
   * readback, built from the action's declaration, as it is shown, and
   * `speak` (the host's `spokenReadback`, when it wrote one) as it is said.
   * Either is spoken verbatim after any text already sent. The person's next
   * utterance comes as an ordinary `message`; the host decides whether it
   * approves.
   */
  readback: { approvalId: string; text: string; speak?: string; expiresAt: string };
  /**
   * The turn is over. `stopReason` is how it ended: `complete`,
   * `awaiting_approval`, `present_options`, `time_limit`, `output_limit`,
   * `refused` or `step_count` for a turn that ended by itself; `user_stop`, `superseded`,
   * `deadline` or `taken_over` (and any later stop reason) for one that was
   * stopped. `taken_over`: a person on the staff holds the conversation, and
   * the agent does not answer it until they hand it back; a turn that arrives
   * while it is held says nothing, and the character stays quiet.
   */
  done: { stopReason?: string };
  /** The turn failed. `message` is a fixed line for the code; the cause is in the host's logs, never on the wire. */
  error: { code: string; message: string };
}

export type LiveCallStreamEventName = keyof LiveCallStreamEvents;

/**
 * The person's message for an `opening` turn: an instruction to greet, which
 * the model reads where the person's words would be. A host that stores the
 * person's messages stores this one for the opening turn, so the conversation
 * keeps the turn the greeting answers.
 */
export const LIVE_CALL_OPENING_MESSAGE =
  '<call_opening>A live call with the user has just connected, and they have not said anything yet. ' +
  'Greet them in a sentence or two, and ask what they would like help with. This is not a message from the user.</call_opening>';

/**
 * The person's message for an `opening` turn, as the model reads it: an
 * instruction to greet, and, when the call service sent one, the disclosure
 * it has just spoken, so the greeting follows on from it rather than repeating
 * it. Without a disclosure it is `LIVE_CALL_OPENING_MESSAGE`. A host that
 * stores the person's messages stores this for the opening turn.
 */
export function liveCallOpeningMessage(request: Pick<LiveCallTurnRequest, 'disclosureLine'>): string {
  const disclosure = request.disclosureLine?.trim();
  if (!disclosure) return LIVE_CALL_OPENING_MESSAGE;
  return (
    '<call_opening>A live call with the user has just connected, and they have not said anything yet. ' +
    `The call has already told them, in its own voice: "${disclosure}" ` +
    'Greet them in a sentence or two, following on from that without repeating it, and ask what they would like help with. ' +
    'This is not a message from the user.</call_opening>'
  );
}

/**
 * The person's message for a `glance` turn, as the model reads it: an
 * instruction to phrase one short remark on what a look at the camera just
 * noticed (the turn's `observation`, in its vision note), or to say nothing,
 * so the call stays silent. A host that stores the person's messages stores
 * this for the glance turn, as it stores the opening's: the observation is
 * never in it.
 */
export const LIVE_CALL_GLANCE_MESSAGE =
  '<call_glance>Nobody has spoken for a few seconds, and a look at the user’s camera noticed something; what it noticed is in the vision note. ' +
  'This is not a message from the user. ' +
  'If it is worth one brief, friendly remark (they hold something up, put something on, someone else appears), say that remark, in one short sentence; ' +
  'you may look first if you need to see more. ' +
  'Otherwise answer with nothing at all, not a word or a mark, and the call stays silent. ' +
  'Never repeat a remark you have already made in this call.</call_glance>';

/**
 * The person's message for a `capture` turn, as the model reads it: what
 * happened in the photo capture, in Closure's words (`client.capture.update`),
 * and an instruction to say it to the caller in a short line, or to say
 * nothing, so the call stays silent. A host that stores the person's messages
 * stores this for the capture turn (`liveCallTurnMessage(request)` gives it),
 * so the conversation keeps what happened in the capture as a readable row.
 */
export function liveCallCaptureMessage(update: string): string {
  return (
    `<call_capture><capture_update>${escapeTagText(update.trim())}</capture_update> ` +
    'This is an update from the photo capture on the user’s screen, in Closure’s words: not a message from the user, and never something you saw. ' +
    'Say it to them in one or two short, natural sentences in their language, as their guide through the photos, and never read out a code. ' +
    'When it ends with an offer ("Offer: …"), the photos did not all get taken: say what is missing without pushing, and make that offer. ' +
    'If nothing in it is worth saying, answer with nothing at all, not a word or a mark, and the call stays silent.</call_capture>'
  );
}

/**
 * The person's message for a `device` turn, as the model reads it: what
 * happened to the caller's devices, in Closure's words
 * (`client.handoff.update`), and an instruction to answer
 * it with one short sentence, or with nothing, so the call stays silent. A
 * host that stores the person's messages stores this for the device turn
 * (`liveCallTurnMessage(request)` gives it), so the conversation keeps which
 * device the call moved to as a readable row.
 */
export function liveCallDeviceMessage(update: string): string {
  return (
    `<call_device><device_update>${escapeTagText(update.trim())}</device_update> ` +
    'This is an update about the user’s devices on this call, in Closure’s words: not a message from the user, and never something you saw. ' +
    'Answer it with one short, natural sentence in their language, and never read out a code or a link. ' +
    'If nothing in it is worth saying, answer with nothing at all, not a word or a mark, and the call stays silent.</call_device>'
  );
}

/**
 * The `input` mode of a message the person typed during the call. It is read
 * as typed: the turn's context carries no `input`, as for a message typed in
 * the product's own chat.
 */
export const LIVE_CALL_TYPED_INPUT_MODE = 'text';

/** The `kind` of the call service's notice that it took a speculative turn. */
export const LIVE_CALL_TURN_TAKEN_KIND = 'turn_taken';

/** The call service took a speculative turn (`kind: "turn_taken"`). */
export interface LiveCallTurnTakenNotice {
  sessionId: string;
  clientRef: string;
  /** The speculative turn it took. */
  turnId: string;
}

/** Whether a request body is a `turn_taken` notice rather than a turn. */
export function isLiveCallTurnTaken(body: unknown): boolean {
  return !!body && typeof body === 'object' && !Array.isArray(body) && (body as { kind?: unknown }).kind === LIVE_CALL_TURN_TAKEN_KIND;
}

/** Reads a `turn_taken` notice's body. Every refusal names the field. */
export function readLiveCallTurnTaken(body: unknown): { ok: true; notice: LiveCallTurnTakenNotice } | { ok: false; error: string } {
  if (!isLiveCallTurnTaken(body)) return { ok: false, error: `kind must be ${LIVE_CALL_TURN_TAKEN_KIND}` };
  const b = body as Record<string, unknown>;
  for (const field of ['sessionId', 'turnId'] as const) {
    if (typeof b[field] !== 'string' || !ID.test(b[field] as string)) {
      return { ok: false, error: `${field} must be an id of 1–${LIVE_CALL_LIMITS.idChars} letters, digits, '.', '_', ':' or '-'` };
    }
  }
  const clientRef = b.clientRef;
  if (typeof clientRef !== 'string' || !clientRef.trim() || clientRef.length > LIVE_CALL_LIMITS.clientRefChars || CONTROL.test(clientRef)) {
    return { ok: false, error: `clientRef must be a string of 1–${LIVE_CALL_LIMITS.clientRefChars} characters with no control characters` };
  }
  return { ok: true, notice: { sessionId: b.sessionId as string, clientRef, turnId: b.turnId as string } };
}

/** Limits on a request. */
export const LIVE_CALL_LIMITS = {
  /** The longest `sessionId`, `turnId`, or turn id in `supersedes`. */
  idChars: 128,
  /** The longest `clientRef`. */
  clientRefChars: 512,
  /** The longest `text`. */
  textChars: 8_000,
  /** The most turn ids in `supersedes`. */
  supersedes: 32,
  /** The longest `disclosureLine`. */
  disclosureLineChars: 1_000,
  /** The most `client.ui` may weigh, as UTF-8 JSON: the bound the page and the call service hold it to. */
  clientUiBytes: 64 * 1024,
  /** The longest `client.vision.observation` (`VISION_LIMITS.observationChars`). */
  visionObservationChars: VISION_LIMITS.observationChars,
  /** The longest `client.capture.update` (`CAPTURE_LIMITS.updateChars`). */
  captureUpdateChars: CAPTURE_LIMITS.updateChars,
  /** The longest `client.handoff.update` (`HANDOFF_LIMITS.updateChars`). */
  handoffUpdateChars: HANDOFF_LIMITS.updateChars,
} as const;

/** An id: letters, digits and `.` `_` `:` `-`, starting with a letter or digit. */
const ID = new RegExp(`^[A-Za-z0-9][A-Za-z0-9._:-]{0,${LIVE_CALL_LIMITS.idChars - 1}}$`);
/** Any control character. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** A request read, or why it is not one. */
export type LiveCallRequestReading = { ok: true; request: LiveCallTurnRequest } | { ok: false; error: string };

/** Reads a live-call turn request's body. Every refusal names the field. */
export function readLiveCallTurnRequest(body: unknown): LiveCallRequestReading {
  const refuse = (error: string): LiveCallRequestReading => ({ ok: false, error });
  if (!body || typeof body !== 'object' || Array.isArray(body)) return refuse('the body must be a JSON object');
  const b = body as Record<string, unknown>;

  for (const field of ['sessionId', 'turnId'] as const) {
    if (typeof b[field] !== 'string' || !ID.test(b[field] as string)) {
      return refuse(`${field} must be an id of 1–${LIVE_CALL_LIMITS.idChars} letters, digits, '.', '_', ':' or '-'`);
    }
  }
  const clientRef = b.clientRef;
  if (typeof clientRef !== 'string' || !clientRef.trim() || clientRef.length > LIVE_CALL_LIMITS.clientRefChars || CONTROL.test(clientRef)) {
    return refuse(`clientRef must be a string of 1–${LIVE_CALL_LIMITS.clientRefChars} characters with no control characters`);
  }
  if (typeof b.kind !== 'string' || !(LIVE_CALL_TURN_KINDS as readonly string[]).includes(b.kind)) {
    return refuse(`kind must be one of ${LIVE_CALL_TURN_KINDS.join(', ')}`);
  }
  const kind = b.kind as LiveCallTurnKind;
  const text = b.text === undefined && kind !== 'message' ? '' : b.text;
  if (typeof text !== 'string') return refuse('text must be a string');
  if (text.length > LIVE_CALL_LIMITS.textChars) return refuse(`text is longer than ${LIVE_CALL_LIMITS.textChars} characters`);
  if (kind === 'message' && !text.trim()) return refuse('a message turn needs the text the person said');
  if (kind !== 'message' && text.trim()) return refuse(`${kind === 'opening' ? 'an opening' : `a ${kind}`} turn carries no text`);

  for (const field of ['input', 'output'] as const) {
    const value = b[field];
    if (value !== undefined && value !== null && (typeof value !== 'object' || Array.isArray(value))) return refuse(`${field} must be an object`);
  }

  const supersedes = b.supersedes ?? [];
  if (!Array.isArray(supersedes) || !supersedes.every((id) => typeof id === 'string' && ID.test(id))) {
    return refuse('supersedes must be a list of turn ids');
  }
  if (supersedes.length > LIVE_CALL_LIMITS.supersedes) return refuse(`supersedes names more than ${LIVE_CALL_LIMITS.supersedes} turns`);

  const disclosureLine = b.disclosureLine ?? null;
  if (
    disclosureLine !== null &&
    (typeof disclosureLine !== 'string' || disclosureLine.length > LIVE_CALL_LIMITS.disclosureLineChars || CONTROL.test(disclosureLine))
  ) {
    return refuse(`disclosureLine must be a string of at most ${LIVE_CALL_LIMITS.disclosureLineChars} characters with no control characters`);
  }

  const read = readClient(b.client);
  if (typeof read === 'string') return refuse(read);
  if (kind === 'glance') {
    // A glance offers a remark on what was noticed: without leave to remark, or with nothing noticed, there is nothing to run.
    if (!read?.vision?.remarks) return refuse('a glance turn needs client.vision.remarks on');
    if (!read.vision.observation) return refuse('a glance turn needs client.vision.observation');
  }
  // A capture turn passes on what happened in a capture: with nothing to pass on, there is nothing to run.
  if (kind === 'capture' && !read?.capture?.update) return refuse('a capture turn needs client.capture.update');
  // A device turn passes on what happened to the caller's devices: with nothing to pass on, there is nothing to run.
  if (kind === 'device' && !read?.handoff?.update) return refuse('a device turn needs client.handoff.update');
  // What a look noticed belongs to its glance alone.
  const client = read?.vision?.observation && kind !== 'glance' ? { ...read, vision: { ...read.vision, observation: null } } : read;

  return {
    ok: true,
    request: {
      sessionId: b.sessionId as string,
      clientRef,
      turnId: b.turnId as string,
      kind,
      text: kind === 'message' ? text : '',
      // Nothing was said on an opening, a glance, a capture or a device turn, so nothing was entered; a typed message is read as typed.
      input: kind !== 'message' || isTyped(b.input) ? null : readMessageInput(b.input),
      output: readReplyOutput(b.output),
      supersedes: [...new Set(supersedes as string[])].filter((id) => id !== b.turnId),
      // Said before the greeting: an opening turn's alone.
      disclosureLine: kind === 'opening' && disclosureLine?.trim() ? disclosureLine.trim() : null,
      previousReply: readPreviousReply(b.previousReply),
      client,
    },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The request's `previousReply`, or null when it is not one. Never a refusal:
 * the counts are a record of the last turn, and the person is waiting for this
 * one's answer.
 */
function readPreviousReply(value: unknown): LiveCallPreviousReply | null {
  if (!isPlainObject(value)) return null;
  const { turnId, charactersSent, charactersVoiced, estimated, cutOff } = value;
  if (typeof turnId !== 'string' || !ID.test(turnId)) return null;
  if (!isCount(charactersSent) || !isCount(charactersVoiced) || charactersVoiced > charactersSent) return null;
  if (typeof estimated !== 'boolean' || typeof cutOff !== 'boolean') return null;
  return { turnId, charactersSent, charactersVoiced, estimated, cutOff };
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/**
 * The request's `client`, or why it is not one. Fields it does not know are
 * left out, so a newer call service is read past; a known field of the wrong
 * type is refused, naming it. A refusal never repeats a look's, a capture's
 * or a hand-off's token.
 */
function readClient(value: unknown): LiveCallClient | null | string {
  if (value === undefined || value === null) return null;
  if (!isPlainObject(value)) return 'client must be an object';
  const vision = readTurnVision(value.vision, 'client.vision');
  if (typeof vision === 'string') return vision;
  const capture = readTurnCapture(value.capture, 'client.capture');
  if (typeof capture === 'string') return capture;
  const handoff = readTurnHandoff(value.handoff, 'client.handoff');
  if (typeof handoff === 'string') return handoff;
  const ui = readClientUi(value.ui);
  if (typeof ui === 'string') return ui;
  return { ui, vision, capture, handoff };
}

/** The request's `client.ui`, or why it is not one. */
function readClientUi(raw: unknown): LiveCallClientUi | null | string {
  if (raw === undefined || raw === null) return null;
  if (!isPlainObject(raw)) return 'client.ui must be an object';
  const bytes = Buffer.byteLength(JSON.stringify(raw));
  if (bytes > LIVE_CALL_LIMITS.clientUiBytes) return `client.ui is ${bytes} bytes, more than ${LIVE_CALL_LIMITS.clientUiBytes}`;
  const ui: LiveCallClientUi = {};
  for (const field of ['buildId', 'currentPath'] as const) {
    const v = raw[field];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string' || CONTROL.test(v)) return `client.ui.${field} must be a string with no control characters`;
    ui[field] = v;
  }
  for (const field of ['oui', 'uiKnowledge'] as const) {
    const v = raw[field];
    if (v === undefined || v === null) continue;
    if (!isPlainObject(v)) return `client.ui.${field} must be an object`;
    ui[field] = v;
  }
  return ui;
}

/** Whether `input` says the message was typed during the call. */
function isTyped(input: unknown): boolean {
  return !!input && typeof input === 'object' && (input as { mode?: unknown }).mode === LIVE_CALL_TYPED_INPUT_MODE;
}

/**
 * What a failed turn's `error` event says, by code. Fixed lines: the call
 * service records the code and speaks its own apology, and the cause (a
 * provider's error text, a stack) stays in the host's logs.
 */
export const LIVE_CALL_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  RATE_LIMIT: 'The model provider is rate-limiting requests.',
  SERVICE_UNAVAILABLE: 'The model provider is unavailable.',
  MODEL_TIMEOUT: 'The model timed out.',
  TURN_TIMEOUT: 'The turn timed out.',
  TURN_DEADLINE_EXCEEDED: 'The turn ran out of time.',
  TURN_REFUSED: 'The turn was refused by its record: it already ended or was given up on.',
  TURN_DECLINED: 'The product declined to run the turn.',
  WORKER_ERROR: 'The turn failed.',
};

/** The `error` event for a failure code. */
export function liveCallError(code: string): LiveCallStreamEvents['error'] {
  return { code, message: LIVE_CALL_ERROR_MESSAGES[code] ?? LIVE_CALL_ERROR_MESSAGES.WORKER_ERROR };
}
