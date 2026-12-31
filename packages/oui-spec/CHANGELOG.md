# oui-spec

## 0.20.2

### Patch Changes

- The agent's provider runs in React Native. `@ouispec/agent-core` resolves to its browser entry under the `react-native` condition; the provider needs no `document`, `location` or `sessionStorage`; `config.currentPath` says where the person is and `config.activeConversationStorage` keeps the conversation an app returns to; `provideSha256` gives `argsHash` a SHA-256 where there is no WebCrypto. `ApprovalCard` takes every part it draws: `Arguments` and `Message` as well as `Card` and `Button`. `react-dom` is an optional peer.

## 0.20.1

### Patch Changes

- An index line names a choice's option by its title only where the title says more than the value (`titleSaysMore`).

  oui-spec 0.18 wrote `value = Title` for every titled choice, static ones included, and on studio-ui's build 301 of 560 titles only restated their values: `midi = MIDI`, `gain = Gain`, `instrument = Instruments`, `is_set = is set`. Together with growth from the rooms, that put 7 of 12 measured studio-ui pages over their figures.

  - A title is left out where it equals its value once case, punctuation, spacing and a final plural "s" are set aside. `midi | voice = Sing | instrument = Play` keeps what Sing and Play add.
  - `8 = 8ths`, `midnight = Midnight Pure`, `all = All Statuses` and a run-time choice's `a1 = Chorus · 0:19–0:38` are kept exactly.
  - A choice none of whose titles adds anything is said by its values, as an enum is. Where it has more than four options, the first eight are kept (`one|two|three|four|five|six`), as its titled line had them, so the model loses no value it was shown.

  Measured on studio-ui dev's generated manifest: every surface's index 629,995 → 626,896 characters (−3,099), and no surface grew. The largest savings:

  | Surface                       | Saved |
  | ----------------------------- | ----- |
  | shared:StoryboardMediaPickers | −405  |
  | page:MusicStudioWindow        | −389  |
  | page:ProjectEditorPage        | −216  |
  | page:ClipCreator              | −139  |

## 0.20.0

### Minor Changes

- An answer to a choice may name an option by its title, or give its value in another case (OUI spec §4.3, "Choices answered by name"). "Hindi" chooses `hi`. A name several options share is refused, naming them, and never guessed.

  - `oui-spec`: `matchChoice`, `choiceValues` and `ambiguousChoiceText`. The spec says how an answer is matched.
  - `@ouispec/agent-worker`: a tool call's choice answers are matched to their options before the call is refused for its input (`namedChoices`). `ui_describe` lists each option of a long choice with its name, and takes `find`: words that search a choice's options by value or name, so an option past the first twenty is found without listing hundreds.
  - `@ouispec/bindings`: a choice's schema carries every option's title (`x-enum-titles`), not the first twenty. The page state still leaves them out. A control's action matches a named answer against its live options. An answer no option has is refused with the options closest to it, and a choice's "and N more" says they may be chosen by name.
  - `@ouispec/contract`: `x-enum-titles` describes the titles of an enum's values (all of them, or the first).

## 0.19.0

### Minor Changes

- An index line says what its action takes whole, tersely, so the model runs a room action without describing it first. An index over its limit says inputs in outline before it leaves anything else out.

  studio-api's PA evals for Image and Vector Studio (#814) described room actions before running them, on every model, because their lines left inputs out or said them in outline. Image Studio's lens blur said `focusPoint?: list, +1 more`, and generate-image said `references?: list`. Vector Studio's generate-picture said `references?: list, +2 more`, and add-picture-reference said `+3 more`. Each describe is one more call, and each call re-sends the whole page (about 26k input tokens).

  - oui-spec (§7.3.8): an index entry's `inputWhole` (`summarizeInputWhole`) says what the action takes whole, where `input` leaves some of it out or says it in outline. It is as terse as the line:
    - every property, required ones first, a text by its name alone;
    - a list as its item in brackets and how many: `[px]×2`, `[{from: selection|library; role?}]×≤10`;
    - an object by its first 8 fields, one level deep;
    - a number with a range or a unit by them alone: `0–1 fraction`;
    - a choice by its first values, as `input` says them;
    - a file by its first 4 media types.
    - It is at most 400 characters (`INDEX_WHOLE_INPUT_CHARS`).
    - It is carried only where it then says everything except a long choice's other values: never with `+N more`, `object(N)`, `one of N`, a bare list or object, or a cut line. `input` is unchanged.
  - agent-worker:
    - A line gives `inputWhole` in place of `input`.
    - Over the index's 60,000 characters, lines first go back to `input`, the lines that save most first, across the page. Only then are descriptions left out, then choices said by values, then surfaces listed by id. No budget is raised.
    - `indexFit(page, max)` returns the text and how far it went (`IndexFitStep`: `whole`, `inputs`, `compact`, `choices`, `ids`). `indexText(page, Infinity, { whole: false })` gives every line in outline, the floor that a product's check of a page holds to the limit. Turn usage reports `ui.indexStep`.
    - A list named inside an object's braces is still found as a list the line names, and "row" alone stays the line's own list only.
    - The rule: only a bare "object" or "list", "object(N)", "one of N" or "+N more" sends the model to the definition. A list reads as `[item]×N`.
  - agent-evals: the five actions as studio-ui's build declares them (studio-api #814's page). Their lines say every input, and a turn on Vector Studio runs generate-picture with its reference inline, describing nothing, with the same page index on every step.

  Measured on studio-ui #995's generated manifest (feat/adr0351-p3-image-studio), with its `pa-index-budget.mjs`. Figures are before → this release, unfitted, against the 60,000 limit:

  | Route                                    | Before | After  |
  | ---------------------------------------- | ------ | ------ |
  | `/image/:imageId`                        | 57,641 | 62,468 |
  | `/motion/:kind/:itemId`                  | 57,698 | 57,843 |
  | `/media-projects/:mediaProjectId/editor` | 55,810 | 58,900 |
  | `/documents/:documentId`                 | 39,055 | 42,803 |
  | `/vector/:boardId`                       | 35,112 | 37,459 |
  - On `/image/:imageId`, the model is given 59,978 at step `inputs`. 14 of Image Studio's 102 whole lines are said in outline, the longest; lens blur and generate-image stay whole. Every description and choice is kept.
  - The floor (every input in outline) is 57,641, as before.

## 0.18.0

### Minor Changes

- An index line names a choice's options by value and title, so the model chooses without describing first.

  A choice whose options a page gives at run time (Music Studio's Section: `a1` is "Chorus · 0:19–0:38") had an index line of its values alone (`value: a0|a1|a2|a3`), or `value: one of 4` for a union of titled constants, and every model described the action before choosing: one more call, each re-sending the whole page (about 26.7k input tokens; studio-api's "repaint the chorus with these words" took 4–5 calls where 3 do).

  - contract: `x-enum-titles` on a JSON Schema, the titles of an `enum`'s first values, in its order.
  - bindings: a choice, tabs or multi-choice control whose options' titles say more than their values carries them (`x-enum-titles`, the first 20, as its description names them), live and in the generated manifest. The page state's row schemas leave them out (their description names them).
  - oui-spec (§7.3.8): an index entry's `choices` says each titled choice it takes in one line, by property: `a0 = Verse · 0:00–0:19 | a1 = Chorus · 0:19–0:38 | +3 more`, the first 8 options (`INDEX_CHOICE_OPTIONS`), each title at most 32 characters (`INDEX_CHOICE_TITLE_CHARS`, cut with "…"), `null | ` first when it may be left empty. From `x-enum-titles` or a union of titled constants (`choiceOptions`, `inputChoices`, `indexChoicesLine`). A union of constants is said by its values, as an enum is, never as "one of N". `input` is unchanged, at most 120 characters.
  - agent-worker: an index line says a choice by its `choices` line in place of its values (`withChoices`). Over the index's 60,000 characters, choices are said by their values alone after descriptions are left out and before any surface is listed by id. The rule of working from the index says how a choice's options read. The index changes only when a choice's options do, so the page's block is read from the cache step after step.
  - agent-evals: the Music Studio fixture of studio-api's suite, through a whole turn: the chorus chosen from the index line, no describe, three acting calls, and the same page index on every step.

  Measured on that fixture (`music-repaint-chorus-words`): the model's index 1,198 → 1,451 characters (+253 for the Task's 7 options and the Section's 4).

## 0.17.2

### Patch Changes

- A small object or a value that may be empty is said in full on an index line only where the line still shows every input it showed, never inside a list, and only where that says the value whole (`null|object(16)` stays `one of 2`); a range says its fields are numbers (`{x y w h: 0–1 fraction}`). In 0.17.1 an image generation's references pushed its seed and width off the line, and an app's most crowded page grew 87 characters; it now grows 73.

## 0.17.1

### Patch Changes

- An index line says what a model needs to act on it without describing first, wherever the definition allows (measured on a screen of three models, 2026-11-28):
  - oui-spec: a value that may be left empty is said as `null|<its other member>` in place of "one of 2", and a small object of plain fields (at most 4) is said in full, `{x y w h: number 0–1 fraction}`, in place of `object(4)`.
  - agent-worker: an index over its budget first leaves out what each line says an action does, keeping its name and what it takes, and only then lists surfaces by id. A whole Storyboard (399 actions) was listed by id only, so every turn on it described first.
  - agent-worker: the one rule for when to describe is said by what a line shows: describe only for a line that shows "object", "list", "one of N" or "+N more", an action listed by id only, or one whose call was refused for its input (`LINE_SAYS_ALL`, in `ui_act`'s and `ui_describe`'s descriptions).

## 0.17.0

### Minor Changes

- An index line says what each input is, so the model acts from it without describing the action first.

  - contract: `x-row-of` on an input names the list of a control's rows it takes, `state/lists/<control id>`.
  - oui-spec: `summarizeInput` names the list a row-taking input comes from, `row of <list>` (`x-row-of`, or `x-ref`; `rows of` for several), before any enum of row keys, so a line reads the same however many rows show. A long line keeps whole properties and counts the rest (`+N more`); a list's name is never cut.
  - bindings: a control's `item` carries `x-row-of` (`rowsOfControl`, also for rooms that report their controls as a page does). `pageState` takes `declaredValue`: a room's controls whose live choices their action's declaration does not list are reported once per control under `schemas`, summarised as a row's are. The generator check refuses an `x-row-of` where the room reports nothing.
  - cli: a control's `item` in the manifest carries its `x-row-of`.
  - agent-worker: a surface's heading says once the start its lines' lists share (`every list a line names is <start> + the name it gives`). The rule of working from the index says what each input form means and describes only for an object, a list, a union, an input past `+N more`, or a value not among a choice's first values; the page state's `schemas` are never shortened.

## 0.16.0

### Minor Changes

- The start a surface's action ids share is declared from its whole catalog, and a folded name never runs another action.

  - oui-spec: `OUISurface.idPrefix` and `OUISurfaceIndex.idPrefix` (§7.3.8). This is the start every action id of the surface's whole catalog shares; an empty string declares there is none. `sharedIdPrefix(ids)` computes it in whole `_` words, from at least three ids, with each id keeping a word of its own.
  - bindings: every surface the bindings mount declares `idPrefix` from the build's manifest surface, not from the controls shown now. So the names an agent's index gives stay the same between turns as sections open and close. Re-exports `sharedIdPrefix`.
  - agent-worker: a declared start is folded whenever every action offered starts with it, so a name never moves. Without one, the start is taken from what is offered, as in 0.35. Fix: a surface is not folded on a page where a name it would give is another action's full id. On /audio/compose, the Song room's `song_voice_track` would have been listed as `voice_track`, the page's own action, and a call by that name ran the page's. `foldedPrefixes(page)` is the one folding that `indexText` and `resolveActionName` share.
  - cli: `oui generate` warns of each surface that can't be folded on a route because one of its folded names is another action's id there, naming both.

## 0.15.0

### Minor Changes

- A client can answer the agent's questions about the whole app, not only the page on screen: `oui.find` and `oui.guide` (spec §7.3.10).

  - `createSurfaceRuntime({ lookup })`, or `runtime.setLookup(lookup)` later, gives the runtime the host's lookup: `find(params)` searches every action of the build by words, `guide(params)` reads one page's knowledge without going there. Each returns `{ success, data }` or `{ success: false, error }`; a lookup that throws is answered `LOOKUP_FAILED` with its message, and an answer larger than a frame carries is `TOO_LARGE`.
  - The snapshot names what the lookup answers (`lookup: ["find", "guide"]`), and names nothing without one, so an agent runtime offers the tools that use them only to a client that answers them.
  - New exports: `OUI_FIND_ACTION`, `OUI_GUIDE_ACTION`, `OUI_LOOKUP_ACTIONS` and the `OUILookupAction` type (`oui-spec/spec`), and the `OUILookup` and `OUILookupAnswer` types (`oui-spec/core`).

## 0.14.1

### Patch Changes

- A file control can take several files at once. A control whose schema props say `multiple` (an upload zone that takes several files) takes a list of attached files' ids, from 1 to `ATTACHMENT_LIST_MAX` (20), as its `value`. The page resolves each id and runs the handler once, with every file in the order given, the way the person's own choice of several files does. A call that names any file the control does not take is refused whole, and its handler never runs. `multiple` is a new `SchemaProps` key, and a control table can map it (`SchemaPropSources.multiple`). `ATTACHMENT_LIST_MAX` is now exported from `oui-spec/spec` as well as `oui-spec/core`.

## 0.14.0

### Minor Changes

- The assistant reports work that outlived the turn that started it: a resumed turn.

  A UI action that starts work (a job, an export) waits for its outcome in the call for 20 s at most; `ui_wait` (0.24.0) waits longer, within the turn. Work that ends after the turn reached the assistant only with the person's next message: the tab posted the job's final answer with nobody waiting for it. Now, when such work finishes after its turn has ended, the person's tab starts a turn by itself and the assistant reports the outcome in the same chat.

  - **`oui-spec`:** `runtime.onSettled(listener)` is called once for each request first answered `interim: true`, when its final answer (done, failed, `TIMEOUT`, `SUPERSEDED`, or `SURFACE_NOT_MOUNTED` when its surface left the page) has been sent and acknowledged by the receiving side, so the agent runtime's result store holds it. The event is `OUISettledWork`: `{ requestId, turnId?, surfaceId, actionId, success, at }`. A request that was never interim is not told, nor a final answer refused even trimmed. A listener that throws is logged and does not stop the runtime or the other listeners. The spec says so in §7.3.3.
  - **`@ouispec/agent-core`:** `ResumeContinuation` (`{ requestIds }`, 1 to `RESUME_MAX_REQUESTS` = 8 ids of at most `RESUME_REQUEST_ID_MAX_CHARS` = 200 characters) and `resumeRefusal`; `resume` on `AgentClientConfig.sendMessage`'s params beside `approval`; `settledWork?: SettledWorkSource` on the client config (`SettledWork` is oui-spec's `OUISettledWork`); `RESUME_MAX_IN_A_ROW` (3) and `RESUME_GATHER_MS` (1,500).
  - **`@ouispec/agent-react`:** with `config.settledWork` (wire it to `runtime.onSettled`), the provider resumes for work of a turn of the open conversation that this tab ran and that ended by itself (answered, handed back for time, failed, or out of time). Never for a turn the person stopped, one their newer message superseded, one a person on the staff took over, or one that ended waiting for an approval; never while a turn runs or starts, a conversation loads, an approval card or a choice waits, or a person on the staff holds the conversation; a conversation switch or a new conversation forgets the turns before. Work ending within 1.5 s of the last goes in one turn, and at most 3 turns in a row are started this way before the person writes again. The turn goes through `sendMessage` like an approval's continuation: empty `content`, no message shown, the page's context as a message carries it, and `resume: { requestIds }`. Every decision is in the debug log. Nothing new on `useAgent()`.
  - **`@ouispec/agent-worker`:** the turn payload takes `resume` (`payloadRefusal` refuses a malformed one, and `resume` with `approval`). The turn takes each request only when the conversation's history holds the tool call with its id and that call's latest result still says it is running, so a client never reads another conversation's results and an outcome is never reported twice. It reads each final answer from the realtime server and gives it to the model as that call's result, in `ui_wait`'s words (`laterAnswerFor`), in place of "still running", stored under the call's own id so later turns read the outcome; an approved call keeps its approval on it. In place of a message the model is told, in a `<resumed>` note, that nobody wrote, why the turn started (each work named by its declared title), and to tell the person briefly what came of it after checking the page, going on with their earlier request if it needed the outcome. A final answer that can no longer be read is said so, and nothing is stored for it. When nothing is left to report, the turn completes without calling the model. The answer that reports work running now says the assistant is brought back to report it when it finishes after the turn, while the person's window is open. The turn's logs, usage line, result and `recordTurnComplete` carry `resumed` (`ResumedTurn`).
  - **`@ouispec/contract`:** the integrator guide says how a resumed turn works (`60-runtime.md`).

  Platforms: pass `resume` from your `sendMessage` to the worker's turn payload unchanged, and store no user message for its empty content.

## 0.13.0

### Minor Changes

- A long form's page state fits what the model reads, and an index carries only what is read.

  - **`@ouispec/bindings`:** in the page state, a list's rows that all take one value schema leave it to their action's definition, which offers exactly that schema. A row keeps its own schema when the list's rows differ. On a form with a control per field per row, the same schema on row after row was three quarters of the page state.
  - **`oui-spec` (§7.3.8):** an observation in index form is its id, and its schema reduced to what leads to an `x-rows` declaration (`observationIndexEntry`, `OUIObservationIndexEntry`). A surface in full form keeps the whole declaration.
  - **`@ouispec/agent-worker`:**
    - Page state over budget: a form of short lists now fits. After the frame around the page is left out, short lists lose their rows' schemas, then become index rows, then counts, and the summary says how to read a list. A page or room is left out, or text cut off, only after all of that.
    - The index over budget: surfaces are listed by id in a fixed order, the frame first, then shared surfaces, then pages and rooms, the longest mounted first, so what the person opened last keeps its lines longest.
    - `Turn usage` gives `ui.snapshotBytes`, `ui.snapshotCuts` and `ui.pageState` (`chars`, `outcome`, `omitted`).
    - The root exports `DEFAULT_PAGE_STATE_CHARS`, `observationSchemas`, `observationsText` and `pageStateFit`, so a product can hold its pages to these limits in a test.

## 0.12.0

### Minor Changes

- A spoken "yes" approves an action on the person's page as a click on its card does, on `voice`, `phone` and `chat`.

  - **agent-worker:** on those channels a UI action is read back like any other call (the host's `spokenReadback` on a voice), with its card on the person's screen as well, and its approval is stored with the turn's room (`PendingApprovalInput.room`). The 0.18 note that a yes in the conversation does not count, and that the card is on the screen, stays only for SMS. `approvalConfirmedBy` and `READBACK_UI_APPROVAL_TOOL_NOTE` are new; the UI prompt rule says how each channel approves.
  - **agent-realtime:** when the engine decides `approve` on `voice`, `phone` or `chat` for a UI action stored with its room, the same script writes a single-use grant (two minutes at most, never past the approval) and the store pushes `agent:approval_granted` to that room. A tab claims it with `approval:claim` on its own socket: only the first claim from a socket of the approval's user in that room, before it expires, gets it (`used`, `forbidden`, `expired`, `unknown` otherwise). A decline in a conversation channel pushes `agent:approval_declined`. `/api/emit` and a client's relay refuse both events (`SERVER_SENT_EVENTS`). A withdrawn approval's grant can no longer be claimed. An SMS approve, or one of a UI action stored without a room, is still refused `channel`. Upgrade the realtime server before the worker: an older server refuses the room.
  - **agent-core:** `APPROVAL_CLAIM_EVENT`, `APPROVAL_PUSH_EVENTS`, `READBACK_UI_APPROVAL_CHANNELS`, `approvesUIByReadback`, `APPROVAL_GRANT_TTL_MS`, and the browser-safe `readApprovalGranted`, `readApprovalDeclined`, `approvalGrantRefusal` and `claimApprovalGrant` every tab takes a grant with. `grantApproval` in the client config may return the runtime's answer.
  - **agent-react:** the provider shows the card of a turn of the open conversation it did not start (a call's), checks a pushed grant against its conversation and rooms, claims it, and hands it to `grantApproval`; the card then says how the person decided (`labels.approvedBy`, `labels.declinedBy`) and offers no buttons.
  - **oui-spec:** `runtime.grantApproval` returns whether it took the grant and refuses one it holds or has used, or one already expired, so a replay never admits a second request. A request carrying an approval the tab was never given is refused on its receipt and neither run nor answered: with a conversation open in two tabs, only the tab holding the grant runs the action and answers.
  - **contract:** `ApprovalGrantedEvent`, `ApprovalDeclinedEvent`, `ApprovalClaimPayload`, `ApprovalClaimResult`, `ReadbackUIApprovalChannel`, and `room` on `PendingApprovalInput`; the events are declared among the platform's.

## 0.11.1

### Patch Changes

- README and docs cleanup.

## 0.11.0

### Minor Changes

- An action input can take a file the user attached (spec §7.3.11).

  - **oui-spec:** an input declared `{ type: 'string', format: 'oui-attachment', 'x-oui-attachment': { as: 'file' | 'text', mediaTypes } }` is sent the attachment's id.
    - The runtime resolves the id before the handler runs, through `createSurfaceRuntime({ attachments: { resolve } })`, and hands the handler the `File` or the file's text.
    - It refuses an id it cannot resolve, or a file of a type the input does not take (`ATTACHMENT_UNAVAILABLE`), and refuses outright when it has no resolver (`ATTACHMENTS_UNSUPPORTED`).
    - The type is checked for an input that takes text too: the host resolves it to the `File` or to `{ name, mediaType, text }` (`AttachmentText`), and bare text is taken only by an input that accepts any type.
    - A file input anywhere other than a property of the input or a list property's items is refused (`ATTACHMENT_INPUT_UNSUPPORTED`, `misplacedAttachmentInputs`).
    - A file named twice in a request is resolved once, a list's files at most four at a time, and a list input takes at most 20 files (`ATTACHMENT_LIST_MAX`).
    - The index describes the input as `file(…)`.
    - Exports `OUI_ATTACHMENT_FORMAT`, `isAttachmentId`, `attachmentInputOf`, `attachmentInputs`, `attachmentIdsIn`, `acceptsMediaType` and `misplacedAttachmentInputs`.
  - **contract:** the JSON Schema subset declares `x-oui-attachment` and documents the format. The control kinds add `file`, and `SchemaProps` adds `accept`.
  - **bindings:** a `file` control (an upload zone, a file button) derives that input from `accept`. Run by the assistant, its handler receives the file, as from the person's own choice. Its value must be the file itself (a `Blob`), or the text for an input that takes text: an unresolved id or a URL is not one.
  - **testing:** the kit samples a file, of a type the control accepts, for a control that takes one, and measures an attachment input against the budgets.
  - **cli:** released again on the new bindings and contract.

## 0.10.0

### Minor Changes

- Work that failed ends its action as a failure. A polling `resolve` may now return `{ done: true, data, error: { code, message } }`. The runtime then sends the final result with `success: false` and that error, and keeps `data`. The spec says so in §7.3.3: an async action whose work failed sends its final result as a failure.

  `@ouispec/bindings` ends a job whose declared failure arrived this way, with error `JOB_FAILED` and the declared reason as its message, and keeps the outcome as data. Before, a failed job answered `success: true` with `data.status: 'failed'`. The assistant's record of the call then said it succeeded, and so did the stored chat.

## 0.9.0

### Minor Changes

- A running turn can be stopped, and a message sent while a turn runs supersedes it (phase 1).

  - **oui-spec:** an action request may name its turn (`turnId`, carried by the socket transport), and `acceptCurrentTurn` is the `accept` rule for a client that runs one turn at a time: a request a stopped or superseded turn sends late is refused, and one that names no turn (an older worker) is accepted while a turn is in progress, as before.
  - **agent-events:** `agent:turn_complete` declares `stopReason` (`user_stop`, `superseded`); the UI dispatch declares `turnId`.
  - **agent-core:** the turn-stop event, reason, record and marker types; `DoneEvent.stopReason`; `AgentStoredMessage.stopped`; `AgentClientConfig.stopTurn`; why an approval was withdrawn.
  - **agent-realtime:** a turn's stop is kept for its worker: the `agent:turn_stop` client event (taken only from the turn's token-guarded room, kept under the socket's user), `POST` and `GET /internal/turns/:turnId/stop`. An approval can be expired now with why (`settle` with `expire`), in one script with decide and redeem.
  - **agent-worker:** a turn watches for a stop for as long as it runs, fails open, and ignores a stop once it has begun its own end. A stopped turn settles what was in flight (every call keeps exactly one result), stores what it had produced from the worker's own record, then announces with `stopReason`. Every UI request names its turn. Host hooks: `getHistory` is told the turns this one supersedes; `persistMessages` is given `stopped` and may answer `{ stored: false }`; `recordTurnStart` may answer `{ run: false }`; `recordTurnComplete` is given `stopReason`. `TurnOutcome` gains `stopped` and `refused`.
  - **agent-react:** `stopTurn`, `isStopping` and `acceptedTurnId` on `useAgent`; a message sent while a turn runs makes the new turn the tab's at once; a stopped turn's message keeps what it had said, marked `stopped`.

## 0.8.0

### Minor Changes

- An index entry is smaller: its `definitionHash` is 32 bits (8 hex digits) and it no longer carries `definitionBytes`.

  **`oui-spec` 0.8 (breaking for a reader of the entry type).** `OUIActionIndexEntry.definitionBytes` is removed: nothing read it but size budgets, which measure the definition themselves. `definitionHash` is the first 32 bits of the definition's 64-bit FNV-1a (`DEFINITION_HASH_HEX`): it is only compared with the same action's earlier hash, so a change goes unseen once in 2^32. `surfacesHash`, which is compared across a whole page, stays 64 bits. On a page of 447 actions this takes about 13 KB off the index.

  **Rolling it out: the agent runtime first, then the page.** A hash is opaque to a runtime, which MUST accept one of any length and ignore a `definitionBytes` it is sent (§7.3.8). So move the worker to this release first; a tab still on 0.7 then keeps working with it, and the tab follows. A 0.7 worker given a 0.8 tab's index also works (it compares the hash as a string and never read `definitionBytes`), but only this order is tested.

  **`@ouispec/agent-worker`.** Tested against an index from a 0.7 tab. The `Turn usage` log line carries `ui.indexChars` and `ui.maxIndexChars`: the size of the page's index as the model reads it, and the most it is given before the furthest surfaces are listed by id only.

## 0.7.2

### Patch Changes

- An index entry's description no longer repeats the action's title.

  Descriptions are commonly written to stand alone (`Add artboard: Adds an artboard…`; for a control, `Press "Save": Saves the project`), and an entry carries the title beside the description, so an index named every title twice. `indexEntry` now leaves out an opening of the title and ": ", or of a short lead-in, the quoted title and ": " (`withoutTitleLeadIn`). On a page of 447 actions the index went from 132.8 KB to 124.9 KB, and each line the model reads is shorter by its title.

  An action's definition is unchanged, and so is its `definitionHash`: only the entry's `description` differs. A client and a runtime on different patch versions agree on every hash.

## 0.7.1

### Patch Changes

- A result's observations are the page after the action, for a slow action too.

  - **What was wrong:** the runtime answers once the page has been quiet for `quietMs`, and it measured that from when the request arrived. A handler that awaits its own work first (a save, a restore over the network) returns later than that, so the page had already "been quiet" and the answer was taken at once, before the UI rendered what the handler had just changed. The result said the restore worked; the observations beside it showed the page before it.
  - **Now:** quiet, and the settle timeout, are measured from when the handler returned.
  - **Tests:** a handler that waits four quiet windows and then changes an observation is answered with the changed observation; a handler slower than the settle timeout still gets the whole timeout afterwards.

## 0.7.0

### Minor Changes

- The index form, definitions on demand, and frames that always fit (spec §7.3.8–§7.3.10).

  - **A client can send an index of its actions, not their definitions.**
    - With `createSurfaceRuntime({ form: "index" })`, `runtime.snapshot()` and every result carry `index` (`OUISurfaceIndex[]`) in place of `surfaces`.
    - Each action is `{ id, title, description, effect, confirm, async, input, definitionHash, definitionBytes }`, where `input` is a one-line summary (`summarizeInput`).
    - On a page whose definitions weigh over 200 KB, the index is under 128 KB.
    - The default stays `"full"` until 1.0, so a client upgrades without its agent runtime changing.
  - **`oui.describe` and `oui.read`.** The surface id `oui` is the runtime's own.
    - `describe` returns the live definitions of the actions asked for.
    - `read` returns part of an observation's value by JSON Pointer, a page of a list at a time.
    - Both work in either form.
  - **Frames are fitted before they are sent.**
    - A result is held to 480 KB and a snapshot to 256 KB (`budgets`).
    - Long lists are cut first, then long texts, then whole values.
    - `fit` reports each cut so the rest can be read.
  - **A refused result is trimmed a step at a time:** what the page offers, then the observations, then the data. It used to lose the definitions and the observations together, which left an agent unable to see the page.

  **Changes in behaviour:**

  - A surface can no longer be defined with the id `oui`.
  - A refused result is trimmed in three steps, not two: `delivery.omitted` is first `["surfaces"]` (or `["index"]`).
  - Observations over a frame's budget arrive shortened, with `fit` saying where.

## 0.6.1

### Patch Changes

- Published from the OUI monorepo (`packages/oui-spec`) by its release workflow, with provenance: the package's `repository.directory`, homepage and changelog now point at that directory. No change to the code or the protocol.

## 0.6.0 and earlier

Released from the repository root before the monorepo. Each release's changes are in its GitHub release: [v0.6.0](https://github.com/wesreid/oui/releases/tag/v0.6.0), [v0.5.0](https://github.com/wesreid/oui/releases/tag/v0.5.0), [v0.4.1](https://github.com/wesreid/oui/releases/tag/v0.4.1), [v0.4.0](https://github.com/wesreid/oui/releases/tag/v0.4.0), [v0.3.0](https://github.com/wesreid/oui/releases/tag/v0.3.0).
