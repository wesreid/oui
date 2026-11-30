/**
 * An answer to a choice that names an option by its title, or by its value in another case, is
 * that option (OUI spec §4.3, choices answered by name). An assistant reads a choice by the titles
 * a page shows and writes what it read: "Hindi" for `hi`. A name several options share is never
 * guessed.
 */
import { describe, expect, it } from "vitest";

import { ambiguousChoiceText, choiceValues, matchChoice } from "../../src/spec/index.js";

const LANGUAGES = [
  { value: "en", title: "English" },
  { value: "hi", title: "Hindi" },
  { value: "tr", title: "Turkish" },
  { value: "pcm", title: "Nigerian Pidgin" },
];

describe("matchChoice", () => {
  it("takes an option's exact value as it is", () => {
    expect(matchChoice(LANGUAGES, "hi")).toEqual({ value: "hi" });
  });

  it("takes a value in another case, then a title, ignoring case and spacing", () => {
    expect(matchChoice(LANGUAGES, "HI")).toEqual({ value: "hi" });
    expect(matchChoice(LANGUAGES, "hindi")).toEqual({ value: "hi" });
    expect(matchChoice(LANGUAGES, "  nigerian   PIDGIN ")).toEqual({ value: "pcm" });
  });

  it("prefers a value over a title that reads the same", () => {
    const options = [
      { value: "Draft", title: "Final" },
      { value: "final", title: "Draft copy" },
    ];
    expect(matchChoice(options, "final")).toEqual({ value: "final" });
    expect(matchChoice(options, "FINAL")).toEqual({ value: "final" });
  });

  it("never guesses between options that share a name", () => {
    const options = [
      { value: "b1", title: "Liftoff" },
      { value: "b2", title: "liftoff" },
    ];
    const match = matchChoice(options, "LIFTOFF");
    expect(match).toEqual({ ambiguous: options });
    expect(ambiguousChoiceText(options)).toBe("b1 = Liftoff; b2 = liftoff");
  });

  it("is null for an answer no option names, and for an answer that is no string", () => {
    expect(matchChoice(LANGUAGES, "Klingon")).toBeNull();
    expect(matchChoice(LANGUAGES, 3)).toBeNull();
    expect(matchChoice(LANGUAGES, "")).toBeNull();
  });
});

describe("choiceValues", () => {
  it("reads an enum with every title, an enum without, and a union of titled constants", () => {
    expect(choiceValues({ enum: ["en", "hi", null], "x-enum-titles": ["English", "Hindi"] })).toEqual([
      { value: "en", title: "English" },
      { value: "hi", title: "Hindi" },
    ]);
    expect(choiceValues({ enum: ["16:9", "1:1"] })).toEqual([{ value: "16:9" }, { value: "1:1" }]);
    expect(choiceValues({ oneOf: [{ const: "a1", title: "Chorus" }, { const: "a0" }] })).toEqual([
      { value: "a1", title: "Chorus" },
      { value: "a0" },
    ]);
    expect(choiceValues({ type: "string" })).toBeNull();
  });
});
