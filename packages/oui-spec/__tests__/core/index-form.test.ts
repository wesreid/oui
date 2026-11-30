/**
 * The index form, definitions on demand, and frames that always fit
 * (§7.3.8, §7.3.9, §7.3.10).
 *
 * On a studio page a client's action definitions weighed 604 KB: more than a
 * relay's 512 KB frame, and about 154,000 tokens for an agent's model on every
 * call. An answer carrying them was refused, and sent again without the page's
 * state, so the agent worked blind. Now a client sends an index of its actions,
 * an agent runtime fetches the definition it needs, and what a client sends is
 * shortened to a byte budget before it is sent, saying where.
 */
import { describe, expect, it } from "vitest";
import { createSurfaceRuntime } from "../../src/core/surface-runtime.js";
import { defineSurface } from "../../src/core/define-surface.js";
import {
  firstSentence,
  indexEntry,
  jsonBytes,
  summarizeInput,
  observationIndexEntry,
  surfaceIndex,
  withoutTitleLeadIn,
  INDEX_DESCRIPTION_CHARS,
  INDEX_INPUT_CHARS,
  OUI_RUNTIME_SURFACE,
  sharedIdPrefix,
  choiceOptions,
  indexChoicesLine,
  inputChoices,
  INDEX_CHOICE_OPTIONS,
  INDEX_CHOICE_TITLE_CHARS,
  INDEX_WHOLE_INPUT_CHARS,
  summarizeInputWhole,
  titleSaysMore,
} from "../../src/spec/index-form.js";
import { atPointer, fitObservations } from "../../src/spec/fit.js";
import { fnv1a64, sortedJson, surfacesHash } from "../../src/spec/surfaces-hash.js";
import type {
  JSONSchema,
  OUIAction,
  OUIActionRequest,
  OUIActionResult,
} from "../../src/spec/types.js";
import { createMockSocket, wait } from "../helpers/mock-socket.js";

const FAST = { quietMs: 20, timeoutMs: 400 };

function request(
  surfaceId: string,
  actionId: string,
  extra: Partial<OUIActionRequest> = {},
  requestId = `req-${Math.random()}`,
): OUIActionRequest {
  return {
    requestId,
    surfaceId,
    actionId,
    params: {},
    timestamp: Date.now(),
    ...extra,
  };
}

/** An effect catalogue as a room declares it: one member per effect, told apart by `effect`. */
function effectUnion(effects: number, paramsEach: number): JSONSchema {
  return {
    oneOf: Array.from({ length: effects }, (_, e) => ({
      type: "object",
      required: ["effect", "layerId"],
      properties: {
        effect: { const: `effect-${e}` },
        layerId: {
          type: "string",
          description: "The layer the effect is added to.",
        },
        ...Object.fromEntries(
          Array.from({ length: paramsEach }, (_, p) => [
            `param_${p}`,
            {
              type: "number",
              minimum: 0,
              maximum: 100,
              "x-unit": "px",
              description: `Parameter ${p} of effect ${e}: how far it reaches at the playhead, in the document's unit.`,
            },
          ]),
        ),
      },
    })),
  };
}

/** A studio room: `actions` plain actions, and one that takes a whole catalogue. */
function studioRoom(id: string, actions: number, effects = 60) {
  return defineSurface<{ ran: (id: string) => void }>({
    id,
    name: `Studio ${id}`,
    description: "A room with a large catalogue of actions.",
    observations: [
      {
        id: "layers",
        description: "The layers of the document.",
        schema: { type: "array" },
      },
    ],
    actions: [
      {
        id: `${id}_effect_add`,
        title: "Add an effect",
        description:
          "Adds an effect to a layer. Each effect takes its own parameters. The stack draws top to bottom.",
        effect: "edit",
        input: effectUnion(effects, 12),
        handler: async (_p, ctx) => {
          ctx.ran("effect_add");
          return { success: true };
        },
      },
      ...Array.from({ length: actions }, (_, a) => ({
        id: `${id}_action_${a}`,
        title: `Action ${a}`,
        description: `Sets property ${a} of the selection. It is one undo step.`,
        input: {
          type: "object",
          required: ["value"],
          properties: {
            value: {
              type: "number",
              minimum: 0,
              maximum: 1000,
              "x-unit": "px",
            },
          },
        } as JSONSchema,
        handler: async (
          _p: Record<string, unknown>,
          ctx: { ran: (id: string) => void },
        ) => {
          ctx.ran(`action_${a}`);
          return { success: true, data: { applied: a } };
        },
      })),
    ],
  });
}

describe("an action’s index entry", () => {
  it("says what an action takes in one line, by rule", () => {
    expect(summarizeInput(undefined)).toBe("none");
    expect(summarizeInput({ type: "object" })).toBe("none");
    expect(summarizeInput({ type: "object", properties: {} })).toBe("none");
    expect(
      summarizeInput({
        type: "object",
        required: ["value"],
        properties: {
          value: { type: "number", minimum: 0, maximum: 100, "x-unit": "px" },
        },
      }),
    ).toBe("value: number 0–100 px");
    // Required first, optional marked, enums shown up to four, the rest counted.
    expect(
      summarizeInput({
        type: "object",
        required: ["clipId"],
        properties: {
          start: { type: "number", minimum: 0 },
          clipId: { type: "string" },
          mode: { enum: ["a", "b", "c", "d", "e", "f"] },
          when: { type: "string", format: "date" },
          tags: { type: "array", items: { type: "string" } },
          style: { type: "object", properties: { fill: {}, stroke: {} } },
          extra1: { type: "boolean" },
          extra2: { type: "boolean" },
        },
      }),
    ).toBe(
      "clipId: string, start?: number ≥0, mode?: a|b|c|d|…(6), when?: string(date), tags?: list of string, +3 more",
    );
    expect(summarizeInput(effectUnion(60, 12))).toBe(
      "one of 60 shapes by effect",
    );
    expect(
      summarizeInput({ anyOf: [{ type: "string" }, { type: "number" }] }),
    ).toBe("one of 2 shapes");
    for (const schema of [
      effectUnion(60, 12),
      {
        type: "object",
        properties: Object.fromEntries(
          Array.from({ length: 40 }, (_, i) => [
            `a_long_property_name_${i}`,
            { type: "string" },
          ]),
        ),
      },
    ]) {
      expect(summarizeInput(schema as JSONSchema).length).toBeLessThanOrEqual(
        INDEX_INPUT_CHARS,
      );
    }
  });

  it("says which list a row it takes comes from, whatever rows there are now", () => {
    // A control's rows (`x-row-of`), with the live keys an enum would otherwise preview: the list's name
    // reads the same however many rows show, and its keys and titles are in the page state under it.
    const item = (keys?: string[]) => ({
      type: "string" as const,
      "x-row-of": "state/lists/editor.storyboard.overlay.anchor",
      ...(keys ? { enum: keys } : {}),
    });
    const input = (keys?: string[]) => ({
      type: "object" as const,
      required: ["item", "value"],
      properties: { item: item(keys), value: { type: "string" as const } },
    });
    expect(summarizeInput(input())).toBe(
      "item: row of state/lists/editor.storyboard.overlay.anchor, value: string",
    );
    expect(summarizeInput(input(["feature-2"]))).toBe(summarizeInput(input()));
    expect(summarizeInput(input(["a", "b", "c", "d", "e"]))).toBe(summarizeInput(input()));
    // An `x-rows` list (`x-ref`), one or several, and a list of rows.
    expect(
      summarizeInput({
        type: "object",
        required: ["layer_id"],
        properties: {
          layer_id: { type: "string", "x-ref": ["document/layers"] },
          among: { type: "string", "x-ref": ["document/layers", "document/artboards"] },
          ids: { type: "array", items: { type: "string", "x-ref": ["document/layers"] } },
        },
      }),
    ).toBe("layer_id: row of document/layers, among?: row of document/layers|document/artboards, ids?: rows of document/layers");
    // `x-ref` on the array itself addresses its items.
    expect(
      summarizeInput({
        type: "object",
        required: ["ids"],
        properties: { ids: { type: "array", "x-ref": ["document/layers"], items: { type: "string" } } },
      }),
    ).toBe("ids: rows of document/layers");
    // A line too long keeps whole properties and counts the rest: a list's name is never cut.
    const long = summarizeInput({
      type: "object",
      required: ["a_rather_long_name", "another_long_name", "item"],
      properties: {
        a_rather_long_name: { type: "string", "x-ref": ["document/layers", "document/artboards"] },
        another_long_name: { type: "string", "x-ref": ["document/layers", "document/artboards"] },
        item: { type: "string", "x-row-of": "state/lists/editor.storyboard.shot.points.add-region" },
      },
    });
    expect(long).toBe(
      "a_rather_long_name: row of document/layers|document/artboards, +2 more",
    );
  });

  it("says a small object's fields and a value that may be left empty, so the line is all a model needs", () => {
    // A Storyboard's "Mark a region" box (measured 2026-11-28): its line said "value: one of 2", and every model that
    // drew one described it first.
    const fraction = (minimum: number) => ({ type: "number" as const, minimum, maximum: 1, "x-unit": "fraction" });
    const box = {
      type: "object" as const,
      additionalProperties: false,
      required: ["x", "y", "w", "h"],
      properties: { x: fraction(0), y: fraction(0), w: fraction(0.01), h: fraction(0.01) },
    };
    expect(
      summarizeInput({
        type: "object",
        required: ["item", "value"],
        properties: {
          item: { type: "string", "x-row-of": "state/lists/editor.storyboard.shot.points.add-box" },
          value: { anyOf: [box, { type: "null" }] },
        },
      }),
    ).toBe("item: row of state/lists/editor.storyboard.shot.points.add-box, value: null|{x y w h: 0–1 fraction}");
    // Fields of different types or units are each said, an optional one marked, parted by ";", never ", ".
    expect(
      summarizeInput({
        type: "object",
        required: ["at"],
        properties: {
          at: {
            type: "object",
            required: ["name"],
            properties: { name: { type: "string" }, size: { type: "integer", minimum: 1, maximum: 9 }, bold: { type: "boolean" } },
          },
        },
      }),
    ).toBe("at: {name; size?: integer 1–9; bold?: boolean}");
    // An object with more fields, or a field that is itself an object, list or union, stays counted.
    const many = Object.fromEntries(["a", "b", "c", "d", "e"].map((n) => [n, { type: "number" as const }]));
    expect(summarizeInput({ type: "object", properties: { v: { type: "object", properties: many } } })).toBe(
      "v?: object(5)",
    );
    expect(
      summarizeInput({
        type: "object",
        properties: { v: { type: "object", properties: { pts: { type: "array", items: { type: "number" } } } } },
      }),
    ).toBe("v?: object(1)");
    // A union of more than a value and null is still counted.
    expect(
      summarizeInput({
        type: "object",
        properties: { v: { anyOf: [{ type: "string" }, { type: "number" }, { type: "null" }] } },
      }),
    ).toBe("v?: one of 3");
    expect(summarizeInput({ type: "object", properties: { v: { anyOf: [{ type: "number", minimum: 0 }, { type: "null" }] } } })).toBe(
      "v?: null|number ≥0",
    );
  });

  it("says a value in full only where the line still shows every property it showed, and never inside a list", () => {
    const ref = {
      type: "object" as const,
      properties: { assetId: { type: "string" as const }, characterId: { type: "string" as const }, layerId: { type: "string" as const } },
    };
    const px = { type: "number" as const, minimum: 64, maximum: 4096, "x-unit": "px" };
    // An image generation: saying a reference's fields would push the seed and the width off the line.
    expect(
      summarizeInput({
        type: "object",
        required: ["prompt"],
        properties: { prompt: { type: "string" }, height: px, references: { type: "array", items: ref }, seed: { type: "integer" }, width: px },
      }),
    ).toBe("prompt: string, height?: number 64–4096 px, references?: list of object(3), seed?: integer, width?: number 64–4096 px");
    // A value that may be empty, on a line with no room for its fields, is counted as before.
    const box = {
      anyOf: [
        { type: "object" as const, required: ["x", "y"], properties: { x: { type: "number" as const }, y: { type: "number" as const } } },
        { type: "null" as const },
      ],
    };
    const wide = Object.fromEntries(
      ["first_property_name", "second_property_name", "third_property_nm", "fourth_nm"].map((n) => [n, { type: "string" as const }]),
    );
    expect(summarizeInput({ type: "object", required: Object.keys(wide), properties: { ...wide, at: box } })).toBe(
      "first_property_name: string, second_property_name: string, third_property_nm: string, fourth_nm: string, at?: one of 2",
    );
    expect(summarizeInput({ type: "object", properties: { at: box } })).toBe("at?: null|{x y: number}");
  });

  it("keeps the first sentence of a description, on one line", () => {
    expect(
      firstSentence(
        "Adds an effect to a layer. Each effect takes its own parameters.",
      ),
    ).toBe("Adds an effect to a layer.");
    expect(firstSentence("Sets the opacity to 0.5 by default\nand more")).toBe(
      "Sets the opacity to 0.5 by default and more",
    );
    expect(firstSentence("x".repeat(500)).length).toBe(INDEX_DESCRIPTION_CHARS);
    expect(firstSentence("x".repeat(500)).endsWith("…")).toBe(true);
  });

  it("leaves out an opening that only repeats the title, which the entry already carries", () => {
    // A room's action, and each way a control's description leads in to its quoted title.
    expect(withoutTitleLeadIn("Add artboard: Adds an artboard beside the others.", "Add artboard")).toBe(
      "Adds an artboard beside the others.",
    );
    expect(withoutTitleLeadIn('Press "Save": Saves the project.', "Save")).toBe("Saves the project.");
    expect(withoutTitleLeadIn('Type into "Search assets...": Show only what matches.', "Search assets...")).toBe(
      "Show only what matches.",
    );
    expect(withoutTitleLeadIn('Turn on or off "Enabled": Whether the mask applies.', "Enabled")).toBe(
      "Whether the mask applies.",
    );
    expect(withoutTitleLeadIn('Choose the face of "Font":\n The face the text is set in.', "Font")).toBe(
      "The face the text is set in.",
    );

    // What is not such an opening is kept: no title, another title, the title later in a sentence,
    // a description that is only its title, and a lead-in that is a sentence of its own.
    const kept = [
      ["Saves the project.", undefined],
      ["Saves the project.", "Save"],
      ['Press "Save As": Saves a copy.', "Save"],
      ['Saves the project. Press "Save": again to overwrite.', "Save"],
      ["Save: ", "Save"],
      ['It is done. "Save": Saves.', "Save"],
    ] as const;
    for (const [description, title] of kept) {
      expect(withoutTitleLeadIn(description, title)).toBe(description.trim());
    }

    const entry = indexEntry({
      id: "editor_save",
      title: "Save",
      description: 'Press "Save": Saves the project. It is in the File menu.',
      input: { type: "object", properties: {} },
      handler: "save",
    } as unknown as OUIAction);
    expect(entry).toMatchObject({ title: "Save", description: "Saves the project." });
  });

  it("carries what choosing the action needs, and names its definition without carrying it", () => {
    const room = studioRoom("room", 2);
    const action = room.toManifest().actions[0] as OUIAction;
    const entry = indexEntry(JSON.parse(JSON.stringify(action)));
    expect(entry).toEqual({
      id: "room_effect_add",
      title: "Add an effect",
      description: "Adds an effect to a layer.",
      effect: "edit",
      input: "one of 60 shapes by effect",
      // 32 bits: it is only ever compared with this action's own earlier hash.
      definitionHash: expect.stringMatching(/^[0-9a-f]{8}$/),
    });
    // The entry stands for a definition of 90 KB, and says nothing of its size: a reader asks for it.
    expect(jsonBytes(JSON.parse(JSON.stringify(action)))).toBeGreaterThan(90_000);
    expect(entry).not.toHaveProperty("definitionBytes");
    expect(jsonBytes(entry)).toBeLessThan(200);
    // The first 32 bits of the definition's 64-bit hash.
    expect(fnv1a64(sortedJson(JSON.parse(JSON.stringify(action)))).startsWith(entry.definitionHash)).toBe(true);
    // The hash is the definition's: any change to it is another hash.
    const changed = {
      ...JSON.parse(JSON.stringify(action)),
      description: "Adds an effect to a layer! Now.",
    };
    expect(indexEntry(changed).definitionHash).not.toBe(entry.definitionHash);
  });

  it("reports an async action’s limit, and that an action confirms", () => {
    const entry = indexEntry({
      id: "render",
      description: "Renders the clip.",
      input: { type: "object" },
      async: true,
      confirm: true,
      estimatedDuration: "30-120s",
      polling: { intervalMs: 1000, maxDurationMs: 300_000 },
    });
    expect(entry).toMatchObject({
      async: true,
      confirm: true,
      estimatedDuration: "30-120s",
      maxDurationMs: 300_000,
      input: "none",
    });
  });
});

describe("a client sends its actions as an index", () => {
  it("snapshots without a definition, small enough for any frame, under a hash of the index", () => {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
    });
    const full = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
      form: "full",
    });
    // The editor with the vector studio docked: 427 actions.
    const rooms = [
      studioRoom("editor", 305, 50),
      studioRoom("vector", 120, 60),
    ];
    for (const room of rooms) {
      runtime.mount(room, () => ({ ran: () => {} }));
      full.mount(room, () => ({ ran: () => {} }));
    }
    const snap = runtime.snapshot();
    expect(snap).not.toHaveProperty("surfaces");
    expect(snap.index!.map((s) => [s.id, s.index.length])).toEqual([
      ["editor", 306],
      ["vector", 121],
    ]);
    expect(snap.index![0].observations).toEqual([{ id: "layers" }]);
    expect(JSON.stringify(snap)).not.toContain('"properties"');
    expect(snap.surfacesHash).toBe(surfacesHash(snap.index!));

    // What the same page weighs with its definitions, and without.
    expect(jsonBytes(full.snapshot())).toBeGreaterThan(200 * 1024);
    expect(jsonBytes(snap)).toBeLessThan(128 * 1024);
    runtime.dispose();
    full.dispose();
  });

  it("answers with the index only when the agent runtime does not hold it", async () => {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
    });
    runtime.mount(studioRoom("room", 3), () => ({ ran: () => {} }));
    const known = runtime.snapshot().surfacesHash!;

    const first = await runtime.execute(request("room", "room_action_0"));
    expect(first.index).toEqual(runtime.snapshot().index);
    expect(first).not.toHaveProperty("surfaces");

    const next = await runtime.execute(
      request("room", "room_action_1", { knownSurfaces: known }),
    );
    expect(next).not.toHaveProperty("index");
    expect(next).toMatchObject({
      success: true,
      data: { applied: 1 },
      surfacesHash: known,
    });
    runtime.dispose();
  });

  it("gives up the index first when an answer is refused, and keeps what the page shows", async () => {
    const socket = createMockSocket();
    const runtime = createSurfaceRuntime({
      form: "index",
      socket,
      announce: false,
      settle: FAST,
    });
    const mounted = runtime.mount(studioRoom("room", 2), () => ({
      ran: () => {},
    }));
    mounted.pushObservation("layers", [{ id: "l1" }]);
    socket.receive("oui:dispatch", request("room", "room_action_0", {}, "r-1"));
    await wait(FAST.quietMs + 80);
    const sent = () =>
      socket.emitted.filter((e) => e.event === "oui:action:result");
    sent()[0].ack!({ ok: false, error: "payload larger than 524288 bytes" });
    const second = sent()[1].data as OUIActionResult;
    expect(second.delivery).toEqual({
      trimmed: true,
      reason: "payload larger than 524288 bytes",
      omitted: ["index"],
    });
    expect(second).not.toHaveProperty("index");
    expect(second.observations).toEqual({ room: { layers: [{ id: "l1" }] } });
    runtime.dispose();
  });

  it("refuses a surface defined with the runtime’s own id", () => {
    expect(() =>
      defineSurface({
        id: OUI_RUNTIME_SURFACE,
        name: "x",
        description: "x",
        actions: [],
      }),
    ).toThrow(/surface runtime's own id/);
  });
});

describe("oui.describe: a definition when it is needed", () => {
  function mounted() {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: { quietMs: 400, timeoutMs: 2000 },
    });
    const ran: string[] = [];
    runtime.mount(studioRoom("room", 3), () => ({ ran: (id) => ran.push(id) }));
    return { runtime, ran };
  }

  it("returns the live definitions asked for, at once, with nothing of the page", async () => {
    const { runtime, ran } = mounted();
    const startedAt = Date.now();
    const result = await runtime.execute(
      request(OUI_RUNTIME_SURFACE, "describe", {
        params: {
          actions: [
            { surface: "room", action: "room_effect_add" },
            { surface: "room", action: "room_action_1" },
          ],
        },
      }),
    );
    // No waiting for the UI to settle: reading changes nothing.
    expect(Date.now() - startedAt).toBeLessThan(200);
    expect(result.success).toBe(true);
    const data = result.data as {
      definitions: Array<{ surface: string; action: OUIAction }>;
    };
    expect(data.definitions.map((d) => [d.surface, d.action.id])).toEqual([
      ["room", "room_effect_add"],
      ["room", "room_action_1"],
    ]);
    expect(data.definitions[0].action.input.oneOf).toHaveLength(60);
    expect(data.definitions[1].action.input).toEqual({
      type: "object",
      required: ["value"],
      properties: {
        value: { type: "number", minimum: 0, maximum: 1000, "x-unit": "px" },
      },
    });
    expect(result).not.toHaveProperty("index");
    expect(result).not.toHaveProperty("observations");
    expect(result.surfacesHash).toBe(runtime.snapshot().surfacesHash);
    expect(ran).toEqual([]);
    runtime.dispose();
  });

  it("names what is not on screen, and what must be asked for again", async () => {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
      budgets: { answerBytes: 150 * 1024 },
    });
    runtime.mount(studioRoom("a", 0), () => ({ ran: () => {} }));
    runtime.mount(studioRoom("b", 0), () => ({ ran: () => {} }));
    const result = await runtime.execute(
      request(OUI_RUNTIME_SURFACE, "describe", {
        params: {
          actions: [
            { surface: "a", action: "a_effect_add" },
            { surface: "gone", action: "x" },
            { surface: "a", action: "nope" },
            { surface: "b", action: "b_effect_add" },
          ],
        },
      }),
    );
    const data = result.data as Record<
      string,
      Array<{ surface: string; action: unknown }>
    >;
    // Two 90 KB definitions do not fit one 150 KB frame: the second waits.
    expect(data.definitions.map((d) => d.surface)).toEqual(["a"]);
    expect(data.missing).toEqual([
      { surface: "gone", action: "x" },
      { surface: "a", action: "nope" },
    ]);
    expect(data.deferred).toEqual([{ surface: "b", action: "b_effect_add" }]);
    runtime.dispose();
  });

  it("refuses a request that names no action", async () => {
    const { runtime } = mounted();
    for (const params of [
      {},
      { actions: [] },
      { actions: ["room_effect_add"] },
    ]) {
      const result = await runtime.execute(
        request(OUI_RUNTIME_SURFACE, "describe", { params }),
      );
      expect(result).toMatchObject({
        success: false,
        error: { code: "INVALID_PARAMS" },
      });
    }
    const unknown = await runtime.execute(request(OUI_RUNTIME_SURFACE, "nope"));
    expect(unknown).toMatchObject({
      success: false,
      error: { code: "ACTION_NOT_FOUND" },
    });
    runtime.dispose();
  });
});

describe("a frame fits its byte budget, and says where it was cut (§7.3.9)", () => {
  const layers = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `layer-${i}`,
      name: `Layer ${i}`,
      x: i,
      y: i * 2,
      text: "Lorem ipsum dolor sit amet ".repeat(4),
    }));

  it("leaves observations that fit as they are", () => {
    const observations = { room: { layers: layers(3) } };
    const fitted = fitObservations(observations, 64 * 1024);
    expect(fitted.observations).toBe(observations);
    expect(fitted.cuts).toEqual([]);
  });

  it("cuts the long lists first, a step at a time, and reports each once with its full length", () => {
    const observations = {
      room: { layers: layers(1000), selection: ["layer-3"] },
      shell: { projects: layers(30) },
    };
    const before = JSON.stringify(observations);
    const fitted = fitObservations(observations, 24 * 1024);
    expect(jsonBytes(fitted.observations)).toBeLessThanOrEqual(24 * 1024);
    expect((fitted.observations.room.layers as unknown[]).length).toBe(50);
    expect(fitted.observations.shell.projects).toHaveLength(30);
    expect(fitted.observations.room.selection).toEqual(["layer-3"]);
    expect(fitted.cuts).toEqual([
      {
        surface: "room",
        observation: "layers",
        path: "",
        kind: "list",
        total: 1000,
        kept: 50,
      },
    ]);
    // The client's own state is never changed by fitting it.
    expect(JSON.stringify(observations)).toBe(before);
  });

  it("then cuts long texts, then leaves whole values out, the largest first", () => {
    const text = fitObservations(
      { doc: { body: "a".repeat(50_000), title: "T" } },
      8 * 1024,
    );
    expect(text.observations.doc).toEqual({
      body: "a".repeat(2000),
      title: "T",
    });
    expect(text.cuts).toEqual([
      {
        surface: "doc",
        observation: "body",
        path: "",
        kind: "text",
        total: 50_000,
        kept: 2000,
      },
    ]);

    const dense = Object.fromEntries(
      Array.from({ length: 400 }, (_, i) => [`k${i}`, "v".repeat(100)]),
    );
    const dropped = fitObservations(
      { doc: { big: dense, small: { a: 1 } } },
      1024,
    );
    expect(dropped.observations.doc).toEqual({ big: null, small: { a: 1 } });
    expect(dropped.cuts).toEqual([
      {
        surface: "doc",
        observation: "big",
        path: "",
        kind: "value",
        total: jsonBytes(dense),
        kept: 0,
      },
    ]);
  });

  it("reports a list inside a value by its JSON Pointer", () => {
    const fitted = fitObservations(
      {
        page: {
          state: { lists: { "clips/all": layers(300) }, values: { a: 1 } },
        },
      },
      20 * 1024,
    );
    expect(fitted.cuts).toEqual([
      {
        surface: "page",
        observation: "state",
        path: "/lists/clips~1all",
        kind: "list",
        total: 300,
        kept: 50,
      },
    ]);
    expect(
      atPointer({ lists: { "clips/all": [1, 2] } }, "/lists/clips~1all/1"),
    ).toBe(2);
  });

  it("an answer on a page with a thousand rows fits, keeps the action’s data whole, and says what to read", async () => {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
      budgets: { answerBytes: 64 * 1024 },
    });
    const mounted = runtime.mount(studioRoom("room", 3), () => ({
      ran: () => {},
    }));
    mounted.pushObservation("layers", layers(1000));
    const known = runtime.snapshot().surfacesHash!;
    const result = await runtime.execute(
      request("room", "room_action_2", { knownSurfaces: known }),
    );
    expect(jsonBytes(result)).toBeLessThanOrEqual(64 * 1024);
    expect(result.data).toEqual({ applied: 2 });
    expect(result.fit).toEqual({
      observations: [
        {
          surface: "room",
          observation: "layers",
          path: "",
          kind: "list",
          total: 1000,
          kept: 200,
        },
      ],
    });
    expect((result.observations!.room.layers as unknown[]).length).toBe(200);
    runtime.dispose();
  });

  it("leaves out data that alone outweighs the frame, and says how large it was", async () => {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
      budgets: { answerBytes: 64 * 1024 },
    });
    const surface = defineSurface({
      id: "export",
      name: "Export",
      description: "e",
      actions: [
        {
          id: "dump",
          description: "Returns the whole document.",
          input: { type: "object" },
          handler: async () => ({
            success: true,
            data: { document: "d".repeat(200_000) },
          }),
        },
      ],
    });
    const mounted = runtime.mount(surface, () => ({}));
    mounted.pushObservation("status", { ready: true });
    const result = await runtime.execute(request("export", "dump"));
    expect(result.success).toBe(true);
    expect(result).not.toHaveProperty("data");
    expect(result.fit!.data!.bytes).toBeGreaterThan(200_000);
    expect(result.fit!.data!.limit).toBeLessThan(64 * 1024);
    expect(result.observations).toEqual({
      export: { status: { ready: true } },
    });
    expect(jsonBytes(result)).toBeLessThanOrEqual(64 * 1024);
    runtime.dispose();
  });

  it("a snapshot fits its own budget", () => {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
      budgets: { snapshotBytes: 48 * 1024 },
    });
    const mounted = runtime.mount(studioRoom("room", 3), () => ({
      ran: () => {},
    }));
    mounted.pushObservation("layers", layers(1000));
    const snap = runtime.snapshot();
    expect(jsonBytes(snap)).toBeLessThanOrEqual(48 * 1024 + 512);
    expect(snap.fit!.observations![0]).toMatchObject({
      surface: "room",
      observation: "layers",
      kind: "list",
      total: 1000,
    });
    runtime.dispose();
  });
});

describe("a full-form page whose definitions outweigh the frame", () => {
  it("keeps what the page shows once its definitions are left out, where it used to lose both", async () => {
    const socket = createMockSocket();
    // Two rooms' definitions, about 200 KB, against a 128 KB frame.
    const runtime = createSurfaceRuntime({
      socket,
      announce: false,
      settle: FAST,
      budgets: { answerBytes: 128 * 1024 },
    });
    const editor = runtime.mount(studioRoom("editor", 5, 60), () => ({
      ran: () => {},
    }));
    runtime.mount(studioRoom("vector", 5, 60), () => ({ ran: () => {} }));
    editor.pushObservation("layers", [{ id: "clip-1", kind: "graphic" }]);

    socket.receive(
      "oui:dispatch",
      request("editor", "editor_action_0", {}, "insert"),
    );
    await wait(FAST.quietMs + 80);
    const sent = () =>
      socket.emitted.filter((e) => e.event === "oui:action:result");
    const first = sent()[0].data as OUIActionResult;
    expect(jsonBytes(first)).toBeGreaterThan(128 * 1024);
    // The relay refuses it; the client sends it again without the definitions.
    sent()[0].ack!({ ok: false, error: "payload larger than 131072 bytes" });
    const second = sent()[1].data as OUIActionResult;
    expect(second.delivery!.omitted).toEqual(["surfaces"]);
    expect(second.observations).toEqual({
      editor: { layers: [{ id: "clip-1", kind: "graphic" }] },
    });
    expect(second.data).toEqual({ applied: 0 });
    expect(jsonBytes(second)).toBeLessThan(128 * 1024);
    runtime.dispose();
  });
});

describe("oui.read: the part of the page that did not fit", () => {
  function page() {
    const runtime = createSurfaceRuntime({
      form: "index",
      announce: false,
      settle: FAST,
    });
    const mounted = runtime.mount(studioRoom("room", 1), () => ({
      ran: () => {},
    }));
    mounted.pushObservation(
      "layers",
      Array.from({ length: 500 }, (_, i) => ({ id: `layer-${i}` })),
    );
    mounted.pushObservation("state", {
      lists: { clips: [{ id: "c1" }, { id: "c2" }, { id: "c3" }] },
      values: { title: "Intro" },
    });
    const read = (params: Record<string, unknown>) =>
      runtime.execute(request(OUI_RUNTIME_SURFACE, "read", { params }));
    return { runtime, read };
  }

  it("returns a page of a list, with where the next begins", async () => {
    const { runtime, read } = page();
    const first = await read({
      surface: "room",
      observation: "layers",
      offset: 200,
      limit: 3,
    });
    expect(first).toMatchObject({
      success: true,
      data: {
        rows: [{ id: "layer-200" }, { id: "layer-201" }, { id: "layer-202" }],
        total: 500,
        offset: 200,
        more: true,
        next: 203,
      },
    });
    expect(first).not.toHaveProperty("observations");
    const last = await read({
      surface: "room",
      observation: "layers",
      offset: 498,
    });
    expect(last.data).toEqual({
      rows: [{ id: "layer-498" }, { id: "layer-499" }],
      total: 500,
      offset: 498,
    });
    const byDefault = await read({ surface: "room", observation: "layers" });
    expect((byDefault.data as { rows: unknown[] }).rows).toHaveLength(50);
    runtime.dispose();
  });

  it("reads inside a value by JSON Pointer", async () => {
    const { runtime, read } = page();
    expect(
      (
        await read({
          surface: "room",
          observation: "state",
          path: "/values/title",
        })
      ).data,
    ).toEqual({ value: "Intro" });
    expect(
      (
        await read({
          surface: "room",
          observation: "state",
          path: "/lists/clips",
          limit: 2,
        })
      ).data,
    ).toEqual({
      rows: [{ id: "c1" }, { id: "c2" }],
      total: 3,
      offset: 0,
      more: true,
      next: 2,
    });
    runtime.dispose();
  });

  it("says what is not there, and what it was asked wrongly", async () => {
    const { runtime, read } = page();
    expect(await read({ surface: "gone", observation: "x" })).toMatchObject({
      success: false,
      error: { code: "NOT_FOUND" },
    });
    const unknown = await read({ surface: "room", observation: "nope" });
    expect(unknown).toMatchObject({
      success: false,
      error: { code: "NOT_FOUND" },
    });
    expect(unknown.error!.message).toContain("layers, state");
    expect(
      await read({
        surface: "room",
        observation: "state",
        path: "/values/missing",
      }),
    ).toMatchObject({ success: false, error: { code: "NOT_FOUND" } });
    expect(
      await read({ surface: "room", observation: "state", path: "values" }),
    ).toMatchObject({ success: false, error: { code: "INVALID_PARAMS" } });
    expect(
      await read({ surface: "room", observation: "layers", limit: 0 }),
    ).toMatchObject({ success: false, error: { code: "INVALID_PARAMS" } });
    expect(await read({ surface: "room" })).toMatchObject({
      success: false,
      error: { code: "INVALID_PARAMS" },
    });
    runtime.dispose();
  });
});

describe("the index of a surface", () => {
  it("is the same wherever it is derived from the same manifest", () => {
    const manifest = JSON.parse(
      JSON.stringify(studioRoom("room", 4).toManifest()),
    );
    expect(surfaceIndex(manifest)).toEqual(
      surfaceIndex(JSON.parse(JSON.stringify(manifest))),
    );
    expect(surfacesHash([surfaceIndex(manifest)])).toMatch(
      /^fnv1a64:[0-9a-f]{16}$/,
    );
  });
});

describe("an observation in index form", () => {
  const rows = { ref: "id", title: "name", index: ["id", "name"] };
  const observation = {
    id: "document",
    description: "The whole document, with every layer and what each field means.",
    schema: {
      type: "object",
      description: "A long account of the document.",
      properties: {
        name: { type: "string", description: "What it is called." },
        layers: {
          type: "array",
          description: "Its layers.",
          "x-rows": rows,
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              children: { type: "array", "x-rows": rows },
            },
          },
        },
      },
    },
  };
  const surface = (observations: typeof observation[]) => ({
    id: "room",
    name: "Room",
    description: "A room.",
    observations,
    actions: [],
  });

  it("keeps its id and what leads to a list of rows, and nothing else", () => {
    expect(surfaceIndex(surface([observation])).observations).toEqual([
      {
        id: "document",
        schema: {
          properties: {
            layers: {
              "x-rows": rows,
              items: { properties: { children: { "x-rows": rows } } },
            },
          },
        },
      },
    ]);
  });

  it("is its id alone when it declares no rows", () => {
    const plain = {
      id: "theme",
      description: "The theme.",
      schema: { type: "string", enum: ["dark", "light"] },
    };
    expect(observationIndexEntry(plain)).toEqual({ id: "theme" });
  });

  it("stays whole in a full-form surface", () => {
    expect(surface([observation]).observations[0]).toBe(observation);
  });
});

describe("the start a surface's whole catalog's ids share", () => {
  it("is the longest start of whole words, each id keeping one of its own", () => {
    expect(
      sharedIdPrefix(["vector_studio_add_text", "vector_studio_add_shape", "vector_studio_export"]),
    ).toBe("vector_studio_");
    expect(
      sharedIdPrefix(["storyboard_editor_storyboard_a", "storyboard_editor_storyboard_b_c", "storyboard_editor_storyboard_d"]),
    ).toBe("storyboard_editor_storyboard_");
    // Each id keeps a word of its own.
    expect(sharedIdPrefix(["a_b_x", "a_b_y", "a_b_z"])).toBe("a_b_");
    expect(sharedIdPrefix(["a_b", "a_b_c", "a_b_d"])).toBe("a_");
    // Too few to be more than a coincidence, or nothing shared.
    expect(sharedIdPrefix(["a_x", "a_y"])).toBe("");
    expect(sharedIdPrefix(["a_x", "b_y", "c_z"])).toBe("");
    expect(sharedIdPrefix([])).toBe("");
  });

  it("travels from a surface's definition to its index, declared empty too", () => {
    const action = { id: "studio_a", description: "Does a.", input: { type: "object" as const, properties: {} } };
    const declared = defineSurface({ id: "s", name: "S", description: "s", idPrefix: "studio_", actions: [{ ...action, handler: async () => ({ success: true }) }] });
    expect(declared.toManifest().idPrefix).toBe("studio_");
    expect(surfaceIndex(declared.toManifest()).idPrefix).toBe("studio_");
    const none = defineSurface({ id: "t", name: "T", description: "t", idPrefix: "", actions: [{ ...action, handler: async () => ({ success: true }) }] });
    expect(surfaceIndex(none.toManifest())).toHaveProperty("idPrefix", "");
    const silent = defineSurface({ id: "u", name: "U", description: "u", actions: [{ ...action, handler: async () => ({ success: true }) }] });
    expect(surfaceIndex(silent.toManifest())).not.toHaveProperty("idPrefix");
  });
});

describe("a choice whose options have titles (§7.3.8 `choices`)", () => {
  // Music Studio's Section choice, its options the clip's sections as the analysis found them.
  const SECTIONS = [
    { value: "a0", title: "Verse · 0:00–0:19" },
    { value: "a1", title: "Chorus · 0:19–0:38" },
    { value: "a2", title: "Bridge · 0:38–0:57" },
  ];
  const asEnum: JSONSchema = {
    type: "string",
    enum: SECTIONS.map((o) => o.value),
    "x-enum-titles": SECTIONS.map((o) => o.title),
  };
  const asConstants: JSONSchema = {
    type: "string",
    oneOf: SECTIONS.map((o) => ({ const: o.value, title: o.title })),
  };
  const action = (value: JSONSchema): OUIAction => ({
    id: "daw_generate_section",
    description: "Put the range over one of the clip's sections.",
    input: { type: "object", properties: { value }, required: ["value"] },
  });

  it("takes its options from an enum's titles or from a union of titled constants, alike", () => {
    expect(choiceOptions(asEnum)).toEqual(SECTIONS);
    expect(choiceOptions(asConstants)).toEqual(SECTIONS);
    const line = "a0 = Verse · 0:00–0:19 | a1 = Chorus · 0:19–0:38 | a2 = Bridge · 0:38–0:57";
    expect(indexEntry(action(asEnum)).choices).toEqual({ value: line });
    expect(indexEntry(action(asConstants)).choices).toEqual({ value: line });
    // A list of choices gives its items'.
    expect(inputChoices({ type: "object", properties: { tags: { type: "array", items: asEnum } } })).toEqual({ tags: line });
  });

  it("says a union of constants by its values, as an enum is, never as a count", () => {
    expect(summarizeInput(action(asConstants).input)).toBe("value: a0|a1|a2");
    expect(
      summarizeInput({ type: "object", properties: { v: { anyOf: [...asConstants.oneOf!, { type: "null" }] } } }),
    ).toBe("v?: null|a0|a1|a2");
    expect(choiceOptions({ anyOf: [...asConstants.oneOf!, { type: "null" }] })).toEqual(SECTIONS);
    expect(inputChoices({ type: "object", properties: { v: { anyOf: [...asConstants.oneOf!, { type: "null" }] } } })).toEqual({
      v: "null | a0 = Verse · 0:00–0:19 | a1 = Chorus · 0:19–0:38 | a2 = Bridge · 0:38–0:57",
    });
  });

  it("carries none where no title says more than its value, or the schema is no choice", () => {
    expect(indexEntry(action({ type: "string", enum: ["bar", "beat"] })).choices).toBeUndefined();
    expect(indexEntry(action({ type: "string", enum: ["bar", "beat"], "x-enum-titles": ["bar", "beat"] })).choices).toBeUndefined();
    expect(indexEntry(action({ type: "string", oneOf: [{ const: "a" }, { const: "b" }] })).choices).toBeUndefined();
    expect(indexEntry(action({ type: "string" })).choices).toBeUndefined();
    expect(choiceOptions({ oneOf: [{ type: "string" }, { type: "number" }] })).toBeNull();
    expect(indexEntry({ id: "x", description: "x." }).choices).toBeUndefined();
  });

  it("names the first options, each title within its limit, then how many more", () => {
    const options = Array.from({ length: 12 }, (_, i) => ({
      value: `s${i}`,
      title: i === 1 ? "The long instrumental opening before the first verse" : `Part ${i}`,
    }));
    const said = indexChoicesLine(options).split(" | ");
    expect(said).toHaveLength(INDEX_CHOICE_OPTIONS + 1);
    expect(said.at(-1)).toBe(`+${12 - INDEX_CHOICE_OPTIONS} more`);
    const title = said[1].slice("s1 = ".length);
    expect(title).toHaveLength(INDEX_CHOICE_TITLE_CHARS);
    expect(title.endsWith("…")).toBe(true);
    // A title that is its value is said once; an enum's values past its titles are said by value.
    expect(
      inputChoices({ type: "object", properties: { v: { enum: ["a", "b", "c"], "x-enum-titles": ["A one"] } } }),
    ).toEqual({ v: "a = A one | b | c" });
  });

  it("is part of the definition, so the entry changes only when the options do", () => {
    const once = indexEntry(action(asEnum));
    expect(indexEntry(action(asEnum))).toEqual(once);
    const renamed = indexEntry(action({ ...asEnum, "x-enum-titles": ["Verse · 0:00–0:20", ...SECTIONS.slice(1).map((o) => o.title)] }));
    expect(renamed.choices).not.toEqual(once.choices);
    expect(renamed.definitionHash).not.toBe(once.definitionHash);
  });
});

describe("what an action takes, said whole (§7.3.8 `inputWhole`)", () => {
  // Image Studio's lens blur, as studio-ui's build declares it: its line counted one property and said a list in outline.
  const blur: JSONSchema = {
    type: "object",
    properties: {
      depthLayerId: { type: "string" },
      focus: { type: "number", minimum: 0, maximum: 1, "x-unit": "fraction" },
      focusPoint: { type: "array", items: { type: "number", "x-unit": "px" }, minItems: 2, maxItems: 2 },
      radius: { type: "number", minimum: 1, maximum: 200, "x-unit": "px" },
      range: { type: "number", minimum: 0, maximum: 1, "x-unit": "fraction" },
    },
  };

  it("says every property, a list by its length and items, a text by its name", () => {
    expect(summarizeInput(blur)).toBe(
      "depthLayerId?: string, focus?: number 0–1 fraction, focusPoint?: list of number px, radius?: number 1–200 px, +1 more",
    );
    expect(summarizeInputWhole(blur)).toBe(
      "depthLayerId?, focus?: 0–1 fraction, focusPoint?: [px]×2, radius?: 1–200 px, range?: 0–1 fraction",
    );
    expect(indexEntry({ id: "lens_blur", description: "Blurs by depth.", input: blur }).inputWhole).toBe(summarizeInputWhole(blur));
  });

  it("says a list of objects by its fields, required first, and a choice by its first values, as the line does", () => {
    const references: JSONSchema = {
      type: "object",
      required: ["prompt"],
      properties: {
        prompt: { type: "string" },
        references: {
          type: "array",
          maxItems: 10,
          items: {
            type: "object",
            required: ["from"],
            properties: {
              role: { type: "string", enum: ["character", "location", "style", "costume", "prop", "other"] },
              from: { type: "string", enum: ["selection", "artboard", "library", "character"] },
              artboard_id: { type: "string", "x-ref": ["document/artboards"] },
            },
          },
        },
      },
    };
    expect(summarizeInput(references)).toMatch(/^prompt: string, references\?: list of object/);
    expect(summarizeInputWhole(references)).toBe(
      "prompt, references?: [{from: selection|artboard|library|character; role?: character|location|style|costume|…(6); artboard_id?: row of document/artboards}]×≤10",
    );
  });

  it("is absent where the line says it all, or where the whole would still count or cut something", () => {
    expect(summarizeInputWhole({ type: "object", properties: { scale: { type: "integer", enum: [2, 4] }, model: { type: "string" } } })).toBeNull();
    expect(summarizeInputWhole(undefined)).toBeNull();
    expect(summarizeInputWhole({ oneOf: [{ type: "object" }, { type: "object" }] })).toBeNull();
    // An object inside an object is counted, so the whole would still send the model to the definition.
    const deep: JSONSchema = {
      type: "object",
      properties: { values: { type: "object", properties: { a: { type: "object", properties: { x: { type: "number" } } } } } },
    };
    expect(summarizeInput(deep)).toBe("values?: object(1)");
    expect(summarizeInputWhole(deep)).toBeNull();
    // A union it only counts, likewise.
    expect(summarizeInputWhole({ type: "object", properties: { v: { type: "array", items: { oneOf: [{ type: "string" }, { type: "number" }] } } } })).toBeNull();
  });

  it("stays within its bound: a property too long to say whole is said as the line says it, then the rest is counted", () => {
    const wide = (n: number): JSONSchema => ({
      type: "object",
      properties: Object.fromEntries(
        Array.from({ length: n }, (_, i) => [`property_with_a_long_name_${i}`, { type: "number", minimum: 0, maximum: 100, "x-unit": "%" }]),
      ),
    });
    // Twelve properties fit whole.
    expect(summarizeInputWhole(wide(8))!.length).toBeLessThanOrEqual(INDEX_WHOLE_INPUT_CHARS);
    expect(summarizeInputWhole(wide(8))).not.toContain("more");
    // Past the bound the whole would count what is left, so the line keeps `input`.
    expect(summarizeInputWhole(wide(30))).toBeNull();
    const longList: JSONSchema = {
      type: "object",
      properties: {
        id: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`field_number_${i}`, { type: "string", enum: ["alpha_value", "beta_value", "gamma_value", "delta_value", "epsilon_value"] }])),
          },
        },
        more: { type: "array", items: { type: "number" } },
      },
    };
    const said = summarizeInputWhole(longList);
    // The long list goes back to its outline ("list of object"), so nothing is said whole.
    expect(said).toBeNull();
  });
});

describe("a choice's title, said only where it says more than its value", () => {
  // Choices as studio-ui's build declares them (src/agent/generated/oui-manifest.json on dev, 2026-11-30).
  const choice = (options: [string, string][]): OUIAction => ({
    id: "c",
    description: "Choose.",
    input: {
      type: "object",
      required: ["value"],
      properties: { value: { type: "string", enum: options.map(([v]) => v), "x-enum-titles": options.map(([, t]) => t) } },
    },
  });

  it("leaves out a title that differs from its value only in case, punctuation, spacing or a plural s", () => {
    for (const [value, title] of [
      ["midi", "MIDI"],
      ["gain", "Gain"],
      ["instrument", "Instruments"],
      ["is_set", "is set"],
      ["firstName", "First Name"],
    ])
      expect(titleSaysMore({ value, title }), `${value} = ${title}`).toBe(false);
    for (const [value, title] of [
      ["8", "8ths"],
      ["midnight", "Midnight Pure"],
      ["voice", "Sing"],
      ["a1", "Chorus · 0:19–0:38"],
      ["all", "All Statuses"],
      ["not_equals", "does not equal"],
    ])
      expect(titleSaysMore({ value, title }), `${value} = ${title}`).toBe(true);
  });

  it("names each option by what it adds: Music Studio's Source keeps Sing and Play, not MIDI", () => {
    expect(indexEntry(choice([["midi", "MIDI"], ["voice", "Sing"], ["instrument", "Play"]])).choices).toEqual({
      value: "midi | voice = Sing | instrument = Play",
    });
    expect(indexEntry(choice([["8", "8ths"], ["16", "16ths"]])).choices).toEqual({ value: "8 = 8ths | 16 = 16ths" });
    // Templates' status: only "all" says more.
    expect(indexEntry(choice([["all", "All Statuses"], ["draft", "Draft"], ["published", "Published"], ["archived", "Archived"]])).choices).toEqual({
      value: "all = All Statuses | draft | published | archived",
    });
  });

  it("says a choice whose titles add nothing by its values, keeping as many as it did", () => {
    // Analytics' granularity: the line's own enum says it all.
    const granularity = indexEntry(choice([["day", "Day"], ["week", "Week"], ["month", "Month"]]));
    expect(granularity.choices).toBeUndefined();
    expect(granularity.input).toBe("value: day|week|month");
    // A longer one keeps its first eight values, as its titled line did, where the enum names four.
    const six = indexEntry(choice(["one", "two", "three", "four", "five", "six"].map((v) => [v, v.toUpperCase()] as [string, string])));
    expect(six.input).toBe("value: one|two|three|four|…(6)");
    expect(six.choices).toEqual({ value: "one|two|three|four|five|six" });
    const ten = indexEntry(choice(Array.from({ length: 10 }, (_, i) => [`v${i}`, `V${i}`] as [string, string])));
    expect(ten.choices).toEqual({ value: "v0|v1|v2|v3|v4|v5|v6|v7|…(10)" });
  });

  it("keeps a choice whose options a page gives at run time exactly as it was", () => {
    expect(
      indexEntry(choice([["a0", "Verse · 0:00–0:19"], ["a1", "Chorus · 0:19–0:38"]])).choices,
    ).toEqual({ value: "a0 = Verse · 0:00–0:19 | a1 = Chorus · 0:19–0:38" });
  });
});
