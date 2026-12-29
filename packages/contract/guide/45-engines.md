## Engines: what the app's features run on

An app whose features run on engines (the models behind a picture generator, an editor's generative tools, a voice) names its engine catalog in `oui.config.json`:

```json
{
  "models": "src/agent/engines.json"
}
```

The catalog is an input the app's own build emits from wherever its engines are declared, never written by hand for the assistant: each engine's customer name (`feature`, and `variant` when a feature has several), what it does, its tasks, what it takes, its settings with their ranges and options, its limits and how to write its prompt. An engine's `id` is a stable key the knowledge never shows, so an app that keeps its engines' own names out of what people see keeps them out of the assistant's knowledge too. An `unavailable` engine is left out.

A control or room action says which engine it runs on with `capability`, and which of its tasks with `task`:

```tsx
<Button agent={{ id: 'images.create.generate', description: 'Make pictures from the prompt.', capability: 'image', task: 'generate' }} onClick={generate}>Generate</Button>
```

A room action declares the same two in its catalog entry. A field that sets one of the engine's settings names it with `parameter` (a room action's input property with `x-engine-parameter`), and its input schema gets the setting's range, narrowed to the control's own, its unit, options, default and words. With a catalog, the build refuses a `capability` it does not name, a `task` none of that capability's engines does, and a setting none of them has or of another type than the field's; without one, every declaration is carried into the manifest as written.

What the generator emits from it, in the knowledge's `engines`, a feature each:

- **summary**: one paragraph, what the feature does and its tasks. A page whose controls or rooms run on it lists it (`PageKnowledge.engines`), and `resolveKnowledge` carries the summary with that page's knowledge.
- **detail**: each variant in full, a section each: each task with the inputs it takes and its limits, each input with its kind and how many, each setting with its range, unit, options and default, the limits, and the prompting rules.
- **directing**: the prompting rules again, each said once under the variants it holds for: a rule several variants share word for word names them all.
- **usedBy**: every control and room action that runs on it, with its page and where on the page it is.

A page's knowledge names the feature beside each control that runs on it, and the app's map lists every feature by name. How to direct a feature is read where the work is done, without asking: `resolveKnowledge` gives a page one entry for each feature it runs on (`kind: 'directing'`), with the rules of the variants the page's own controls and rooms run on and no others. The agent worker shows those entries whole, in a section of their own, whatever else of the page's knowledge it cuts. They may take 24,000 characters a page (`PAGE_DIRECTING_CHARS`): a build whose page needs more fails, naming what each feature takes, so rules are kept short and never dropped. `oui.find` gives the rules its words ask about beside its results (`directing`, up to three).

No engine is stuffed into every page: the whole of one is read by its name with `oui.guide` (`page` set to the feature's name, as for a page), which adds where it is used, scoped to the pages the session may see; and `oui.find` ranks engines with the actions, a control that runs on one found by its engine's words too ("does the picture generator take a reference picture?").

<!-- schema: engine-catalog.json -->

<!-- schema: engine-catalog.json#/$defs/Engine -->

<!-- schema: engine-catalog.json#/$defs/EngineTask -->

<!-- schema: engine-catalog.json#/$defs/EngineInput -->

<!-- schema: engine-catalog.json#/$defs/EngineParameter -->

<!-- schema: generated-knowledge.json#/$defs/EngineKnowledge -->

<!-- schema: generated-knowledge.json#/$defs/EngineDirecting -->
