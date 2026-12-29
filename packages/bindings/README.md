# @ouispec/bindings

Every UI capability declared once, in the code that implements it. A design-system control carries a binding (an id, a label, a description, and an input schema derived from its props) and registers its real handler under it, so the agent and the person go through the same code path.

```sh
npm install @ouispec/bindings
```

| Entry | What it has |
|---|---|
| `@ouispec/bindings` | The binding and control-table types, action effects (`effectKind`, `effectAccess`, `requiresApproval`), the room catalog contract, the generated manifest and knowledge and how they're read, and the registry of what is mounted. No dependencies on React, so the build-time generator reads it in plain Node. |
| `@ouispec/bindings/react` | `AgentBindingProvider`, `useAgentBinding`, `useAgentBindings`, `useRoomRegistration`, `useAgentProblems`, `useAgentFacts`. |
| `@ouispec/bindings/oui` | `connectBindings`, which turns what is mounted into the tab's OUI surfaces (given the build's `knowledge`, it also answers the assistant's app-wide search and page guide, `oui.find` and `oui.guide`, in the tab), and `createDeclaredJobTracker`, which follows a job on the product's declared events. |

### One build, several brands

A build whose config names `routeGates` (`@ouispec/cli`) records each route's gates. The tab says which gates the session's person has, as a predicate, and everything the assistant is told of the app is the build as that person sees it:

```ts
const allows = (gate: string) => brand.features.has(gate);
connectBindings({ registry, runtime, manifest, knowledge, navigation, allows }); // app_navigate, ui_find, ui_guide { page }
const uiKnowledge = resolveKnowledge(knowledge, location.pathname, { allows }); // the map and the page's knowledge, sent with the turn
```

A route is open when every one of its gates is allowed, and a page when any of its routes is. A page the session may not see is then named nowhere the assistant reads: not in any surface's, action's or observation's description, not in the navigation action, not in a page's entries, relationships or recipes, not in the map, and not in what `oui.find` and `oui.guide` answer. A sentence that names it by its route or an address on it is left out, and a list of routes loses it (`scopeText`); a control that only goes to it is not offered. `scopeKnowledge` and `scopeManifest` give the whole build as a session sees it, and `appMapContent` renders the map's lines. A frame around some of the pages keeps its routes on its map line (`kind: "frame"`), so it is said around only the pages the session may see (`frameMapHead`: its routes when three or fewer, else how many pages and the sections they are under), and left out when it may see none. Without `allows`, or for a build with no gates, nothing changes.

### The app-wide search and the guide

`createKnowledgeLookup` (what `connectBindings({ knowledge })` answers `oui.find` and `oui.guide` with) ranks every action, field and command of the build, every page by its name and summary, and, when the build has an engine catalog (`models` in `@ouispec/cli`), every feature its controls run on (`engines`): BM25 over their words, with forms folded ("generator", "generation", "generate"; "editor", "edit"; "selection", "select"), a photo, picture or pic said as an image, and a source, base, original or input picture said as the reference picture it is. A control that declares a `capability` is found by its engine's words too, and its result says what it runs on (`runsOn`) and what it takes there (`takes`); a page or a feature whose whole name the query says counts double. `oui.guide { page }` reads a page by its route, an address, its title, or its title with its route as the map writes it ("Image Studio /image"); a title two pages share answers `AMBIGUOUS`, naming both by route; and a feature's name reads that feature whole, with where it is used.

When the query's words are about how to direct a feature ("no background noise", "a pause in the speech"), the answer also has `directing`: up to three of the features' directing rules, each with its feature and the variants it holds for. They come beside the results and never change them or their order. A page that runs on a feature has its rules already: `resolveKnowledge` gives it an entry `How to direct <feature>` (`kind: 'directing'`, `directingEntry`), with the rules of the variants that page uses.

Each action result says the kind of item it acts on (`actsOn`, from the build's `itemType`: a row's `AgentEntity` or named row type, the row that opens its dialog, or the item its page's address opens), and `from` says what the person's page lists (`lists`) or has open (`opens`). When that page lists items of a kind no result acts on, while some results act on another kind, the answer's `note` says so plainly: an action on another kind of item, whatever its words, is not a way to change the ones the person is looking at (`itemTypeWords`, `actionItemType` and `listedItemTypes` read the kinds).

A design system declares its control table in `package.json` under `oui.agentControls`; a room names its catalog under `oui.agentCatalog`. `@ouispec/cli` generates an app's surfaces and knowledge from them, and `@ouispec/testing` checks that a design system keeps the contract.

An app must have exactly one copy of this package and of `oui-spec`: two copies split the registry, and the agent sees no controls.

Start with [the integrator guide](https://github.com/wesreid/oui/blob/main/packages/contract/INTEGRATOR-GUIDE.md).
