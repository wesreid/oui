# @ouispec/cli

The assistant's surfaces and knowledge, generated from a React app's own code. A deterministic TypeScript pass (no LLM, no network, no clock) over the app's routes, its page component trees, its design system's bound controls, its room catalogs and its API's OpenAPI document.

```sh
oui generate            # writes <out>/oui-manifest.json and <out>/oui-knowledge.json
oui generate --check    # CI: fails if either is stale, or any declaration is invalid
oui generate --allow-non-agent   # also writes <out>/oui-non-agent.allow.json (below)
```

`--config <path>` names the settings file (default `./oui.config.json`). The same command is installed as `closure-oui`.

## `oui.config.json`

Required, and explicit: nothing an app depends on has a default, so a misconfigured app fails naming the setting instead of generating an assistant that can do nothing.

```json
{
  "tsconfig": "tsconfig.json",
  "routes": "src/routes.tsx",
  "routeWrappers": ["Suspense", "ErrorBoundary"],
  "nav": ["src/nav.ts"],
  "shell": [{ "module": "src/app/AppFrame.tsx", "export": "AppFrame" }],
  "designSystem": ["@acme/ui"],
  "mappings": ["oui/mantine-core.mapping.json"],
  "apiSpec": "@acme/api-client/openapi.json",
  "appCatalogs": [{ "module": "src/studio/catalog.ts", "export": "canvasCatalog", "hosts": ["Canvas"] }],
  "unbound": [],
  "outside": [
    { "component": "SignInPage", "reason": "before sign-in" },
    { "route": "/share/:token", "reason": "a public share link, opened signed out" }
  ],
  "out": "src/agent/generated"
}
```

| Setting | Required | Meaning |
|---|---|---|
| `tsconfig` | yes | The tsconfig the app compiles with. |
| `routes` | yes | The file holding the routes: `<Route>` elements, or a data router. |
| `designSystem` | yes | Design-system packages whose controls carry bindings. `[]`: none. |
| `apiSpec` | yes | The API's OpenAPI 3 document, by module path as the installed API client ships it. `null`: the app has no API. |
| `out` | yes | Where the manifest and knowledge are written. |
| `routeWrappers` | no | Components a route's element is wrapped in that are never the page. |
| `routeGates` | no | Route wrappers that open their page only to some sessions, each with the prop that names the gate: `{ "FeatureRoute": "feature" }` (below). Each is also in `routeWrappers`. |
| `nav` | no | Files whose `{ label, route, group }` object literals are the navigation. |
| `shell` | no | The app's frame: components mounted around the pages. Each becomes a `shell:` surface. A layout route's element is a frame without being named; named, it frames that layout's routes unless its entry gives `routes` (below). |
| `mappings` | no | Tier 2 mappings of third-party design systems the app does not own (below). |
| `appCatalogs` | no | Room catalogs the app declares itself. Needs Vite (below). |
| `unbound` | no | Pages whose controls are not all bound yet. It may only shrink. |
| `outside` | no | Pages the assistant is never on, each by `component` or `route`, with its `reason` (below). |
| `mapChars` | no | The most characters the app's map takes (2,000–20,000, default 8,000). |
| `models` | no | The app's engine catalog (`engine-catalog.json`): the engines its features run on, by module path or a path inside the app (below). |

`apiClient` was replaced by `apiSpec`.

## The app's map

The knowledge's `overview` is the app's map, which the assistant always has. It lists every page under its sidebar group; a page opened from another (a navigate effect) is indented under it, with the control that opens it; the pages nothing leads to follow, by address, then what is on every page (the frame), then each frame around some of the pages: its routes when it frames three or fewer, else how many pages it frames and the sections they are under, those with the most pages first (`Around 37 pages (/settings, /reports, /people, …) (App Shell)`), since each of those pages has its own line. After each page comes what it offers, grouped by where it is (a room's menu, a tab) and most telling first: work it starts and changes it saves, then a room's edits and the controls that make something, then its other actions, openers, navigation and fields, with upkeep (delete, cancel, refresh, …) last and the controls inside a dialog left to its opener. It is fitted to `mapChars`: every page keeps its line, and what is left goes to the pages that make things. The same rule (`capabilitiesOf` in `@ouispec/bindings`) derives a page's description when it declares none ("Offers Remove, Generative Fill and Relight, among 261 actions."), and ranks the tab's app-wide search.

A page's description is its `PageHeader` subtitle when that is a whole literal of three words or more and not a loading state; a fragment of a template literal is not one. A page with none is described by what it offers, then by what it shows, then by the first paragraph of its component's doc comment; a page with none of these fails the generation (unless it is in `unbound`).

A page whose visible copy does not say what the assistant needs to know (a subtitle written for the person, which a product does not reword for the assistant's sake) says it for the assistant only, in its component's doc comment:

```tsx
/** @agentDescription Make a song with sung lyrics, or an instrumental, from a style and settings; every take is saved to Music. */
export function GenerateMusicPage() {
```

Declared, it is the page's description in place of its subtitle or what it offers: its surface's `description`, its knowledge's summary (first sentence) and detail, and its line on the app's map (`says` on the page's line), where its first sentence comes before what the page offers. It is held to the same rule as a subtitle (three words or more, not a loading state); one that breaks it fails the generation, naming where it is written. It is read from source like every declaration, and changes nothing the person sees. A page that declares none is described exactly as before. Under `routeGates` (below) it goes wherever the page's own line and knowledge go: a session that may not see the page is never told it.

A page or a frame declares its title the same way, with `@agentTitle`:

```tsx
/**
 * @agentTitle Ready to send
 * @agentDescription The items that are ready to send, newest first; each opens its preview.
 */
export function InboxHome() {
```

A page's title is its `@agentTitle`, else its menu label (the first of its routes the `nav` names), else its `PageHeader` title, else its component's name in words (`InboxHome` → "Inbox Home"). A frame's is its `@agentTitle`, else its `PageHeader` title, else its component's name: never the menu label of a page it frames, since it frames them all. The title names the page or frame everywhere the build does: its surface's `title`, its knowledge, its line on the app's map, its entry in `app_navigate`, and every reach step through it. It is a name, not a sentence: one that is empty, or longer than 60 characters, fails the generation, naming where it is written. A component that declares none is titled exactly as before.

## What the features run on: the engine catalog

An app whose features run on engines (the models behind a picture generator, an editor's generative tools, a voice) names its catalog in `models`. The catalog is an input its own build emits from wherever the engines are declared: per engine, its customer `feature` name (and `variant`), what it does, its `tasks` (each with the inputs it takes or refuses, the settings that apply and its limits), its `inputs` (kind, how many), its `parameters` (type, range, unit, options, default), its `limits`, its `prompting` rules and its `availability`. An engine's `id` is a key the knowledge never shows, and an `unavailable` engine is left out.

A control's binding, or a room action's catalog entry, says what it runs on:

```tsx
<Button agent={{ id: 'images.create.generate', description: 'Make pictures from the prompt.', capability: 'image', task: 'generate' }} onClick={generate}>Generate</Button>
```

A field that sets one of the engine's settings names it with `parameter` (a room action's input property, with `"x-engine-parameter": "<id>"`): its input schema then carries the setting's range (narrowed to the control's own), unit, options, default and words from the catalog, so the assistant's tool says what the engine takes.

With a catalog the build refuses a `capability` it does not name, a `task` none of its engines does, a setting none of them has or one whose type is not the field's; a `task` or `parameter` always needs its `capability`. The knowledge then has:

- `engines`: a feature each, with a summary, its detail (every variant's tasks, inputs, settings, limits and prompting rules), `directing` (the prompting rules, each once under the variants it holds for) and `usedBy`, every control and room action that runs on it with its page;
- on each page, the features it uses (`engines`), and beside each control and room action in its detail, `Runs on <feature> (<task>)`; `resolveKnowledge` carries the summary of each feature a page uses with that page, and how to direct it: the rules of the variants that page runs on, whole, which the assistant reads there without asking. A page's rules may take 24,000 characters (`PAGE_DIRECTING_CHARS`); a build over that fails;
- one line on the app's map naming every feature, each read whole by its name with `ui_guide { page }`, as a page is.

No engine is put into every page: `ui_guide { page: "<feature>" }` reads one whole (with its uses, scoped to the pages the session may see), and `ui_find` ranks features and pages beside the actions, finding a control by its engine's words too ("does the picture generator take a reference picture?" finds the control that generates, with what it takes, then the feature).

A room action's line in its page's detail also says, briefly, what it takes: each input by name, "(required)" when it must be given, and the first clause of what it is, within 160 characters (`ROOM_INPUT_CHARS`). A field's or a switch's value is said by its binding's own description ("A shot’s ambience, effects, and what carries across the cut"), not by the generic words for putting text in a field.

## One build, several brands: gated routes

A build that serves several brands or audiences opens some pages only to some of them (`<FeatureRoute feature={FEATURE_KEYS.campaigns}>`). Name each such wrapper in `routeGates`, with the prop whose value names its gate, and the build records who may see what:

- Each route's gates, outermost first (a parent route's wrapper, then its own), are on its page's manifest surface and knowledge: `gates: { "/admin/users": ["admin", "people"] }`. A page on several routes has each route's own. A gate's value is read at build time, from a literal or a constant (`FEATURE_KEYS.campaigns` in an `as const` object); one the build cannot read, or a gating wrapper without the prop, fails the build, since the route would otherwise be open to everyone.
- The knowledge carries the app's map line by line (`map`) beside its text, and a page goes under another on the map only when that page is open whenever it is, so a session never finds a page under one it cannot see.
- The tab gives the bindings what the session may see (`allows`, in `@ouispec/bindings`), and the map, the page knowledge, `ui_find`, `ui_guide` and `app_navigate` then name only those pages.

A config without `routeGates` generates exactly what it did before, byte for byte (`__tests__/ungated-output.test.ts` holds the output of 0.17.1 for the fixture apps).

## Capabilities only a person can reach

A control marked `nonAgent` is the only way into what it does when no bound control on its page calls an app function its handlers call, and its reason names no action, tool or command of the build (`(the.action.id)`, `the x.y command`, or such a name anywhere in it). The assistant cannot reach what it does, so the build fails, naming it, unless it is listed on purpose in `<out>/oui-non-agent.allow.json`, which `oui generate --allow-non-agent` writes from what the build finds (each file's reasons, by count). A listed control that is gone fails the build too, so the list only shrinks.

## Pages outside the assistant

Pages before sign-in, and public pages a link opens (a share link, a confirmation link), have no assistant. `outside` names each, by its page component or by a route it is on, with the reason:

```json
"outside": [
  { "component": "SignInPage", "reason": "before sign-in" },
  { "route": "/share/:token", "reason": "a public share link, opened signed out" }
]
```

An outside page has no surface, its controls are not enforced, it is not among the pages `app_navigate` lists, and the knowledge's overview tells the assistant it is not on those routes. A page on several routes is outside on all of them: named by route, each of its routes is named. A page is in `unbound` (the assistant is on it, but it is not bound yet) or in `outside`, never both.

The list cannot hide a page of the app. A page is outside only when nothing around it or in it is the assistant's, and the build fails, naming the reason, when:

- a `shell` entry frames one of its routes;
- an element its routes render around it, a layout route's or a `routeWrappers` component's at any level, holds something someone can use (a control, bound or not, a display, a room) or a person-only component, which is how the assistant's own UI is declared. A wrapper that is not the app's own (`Suspense`) renders only what it is given; a layout route's element must be the app's own;
- the page renders the app's frame (a `shell` entry, or a layout route that is a frame) itself;
- the page has a binding, display or room of its own, on no page the assistant is on. One a component shares with pages the assistant is on (a video player on a public watch page and in the app) is that component's, and is offered on those pages.

So a page under the app's frame, or one that binds anything only for itself, is never outside.

## A page's query

A list page that keeps its filters in its address declares the query it reads, once, with `defineQuery` from `@ouispec/bindings`, and reads it with `readQuery` (and writes it with `writeQuery`):

```ts
export const LANE_QUERY = defineQuery({
  view: { values: LANE_VIEWS, default: 'lane', description: 'The open lane, or closed repair orders with declined work' },
  advisor: { type: 'string', description: 'A service advisor, by name as the lane shows it' },
});
const query = readQuery(LANE_QUERY, searchParams);
```

The generator finds each `readQuery(<declaration>, …)` in the page, in a component it renders, or in an app hook they call (the hook may take the declaration as an argument), follows the declaration to its `defineQuery({ … })` constant, and reads it as it reads a binding: every value a build-time constant, an imported option list included. The generated `app.navigate` then takes `query`, one alternative per such page with its routes in `x-routes`, `path` names the page's parameters (`/dashboard/service-lane (Service lane; ?view, ?advisor)`), and the page's knowledge lists them, so the assistant opens the page filtered in one call. `app.navigate` also takes `params`, which fills a route's `:parameters` when `path` is written as the route. A build where no page declares a query is generated as before, with `params` added. The contract's integrator guide ("Going to a page, already filtered") has the declaration's schema and what the runtime checks.

The build fails for a declaration it cannot read (`readQuery` given something other than a `defineQuery` constant, or a value built by a call), one that does not match `page-query.json`, a default the page would never read back (not one of its values, out of its range, on a `multiple`), and a parameter two declarations on one page give different meanings.

## Design systems

Each package in `designSystem` must resolve from the app and name its control table in its `package.json`:

```json
{ "oui": { "agentControls": "./dist/agent-controls.json" } }
```

`closure.agentControls` is also read during the transition. A package declaring both is an error. A room package names its catalog the same way, under `oui.agentCatalog` (or `closure.agentCatalog`).

A package's subpath exports are the package's: a control imported from `@acme/ui/react` is read against `@acme/ui`'s control table, and the same holds for a room package's hosts, a person-only component and a mapped package. When `designSystem` lists a package and a subpath of it, an import takes the longest name it is under. A package whose name only starts the same (`@acme/ui-extras`) is a different package.

## Third-party design systems (tier 2)

An app on MUI, Mantine or shadcn/Radix maps that design system's controls in a JSON file per package (`tier2-mapping.json` in `@ouispec/contract`: `kind`, `callbacks`, `valueFrom`, `controlled`, `options`, `titleProps`, and `parts` for a control under a namespace or made of parts). For each mapping `oui generate` writes `<out>/bound/<package>.ts` (`@mantine/core` → `mantine-core.ts`) and its control table beside it:

- one wrapper per mapped control, under the package's own export names, built from `@ouispec/bindings/react`: it accepts `agent`, registers the mapped kind with the app's own callback, returns that callback's result, reports `disabled`, and renders the component unchanged (props, ref, static members);
- a namespace (`Select`, `Tabs`) keeps every other member (`Select.Trigger`, `Tabs.List`);
- each export keeps the component's own type, and the module imports `@ouispec/bindings/jsx`, which adds `agent` to JSX.

The app imports mapped controls from the bound module. Each use is read as a tier 1 control's: its binding, title, options (from the prop the mapping names, or from the items a compound control renders) and schema. The program reads the module as this run emits it, so a page resolves it in `--check` and on the first run. A use that does not pass the prop that shows its value (`controlled`) is printed as a warning and returned in `result.tier2.uncontrolled`, beside every use in `result.tier2.uses`, for the conformance kit's `checkTier2`.

## Routes

- JSX: `<Route path element>`, nested routes joined to their parent's path, `index` routes at their parent's path, pathless routes that group their children, `Component` and `lazy` props.
- Data routers: `createBrowserRouter([...])`, `createHashRouter`, `createMemoryRouter`, `createStaticRouter` and `useRoutes`, with `children` (literal or constant arrays), `index`, `element`, `Component` and `lazy: () => import('./route')` route modules (their `Component` export, else their default).
- `lazy(() => import(...))` and `React.lazy(...)`, a default export or `.then(m => ({ default: m.X }))`.
- A route whose element has child routes is a layout: it becomes the `shell:` frame of the pages under it, when it holds anything someone can use. Named in `shell` too, it is the same frame (its entry's `routes`, else the layout's); a component the routes render both as a page and as a frame, or two frames of one name, fails the generation, naming both.
- Splats (`*`) and redirects (a `<Navigate>`, or a component that only renders one) are not pages.

## What fails the build

- A missing or unknown setting in `oui.config.json`.
- A `designSystem` package that cannot be resolved, declares no control table, or declares both keys.
- On an enforced page: a control with no binding, a raw element someone can use (a `button`, an `input`, or anything with `onClick`, `onChange`, `onInput`, `onSubmit`, `onDoubleClick`, `onPointerDown`, `onMouseDown` or `onKeyDown`), and a component with no control table entry that takes a callback prop, whether from a third-party library or a design-system export the table leaves out. Each is fixed by a bound control, or by `data-non-agent="<reason>"` saying why the assistant never needs it.
- A route the generator cannot read (a path, children or `lazy` that is not known at build time).
- An `apiSpec` that cannot be read or is not OpenAPI 3; a `mutate` or `transaction` naming an `operationId` the document does not have; either in an app with `apiSpec: null`.
- An effect that is not one of the vocabulary's, or a `transaction` whose `approvalMinutes` is not 1–30.
- A control table entry of a kind the table does not register, or a registration that is not valid.
- A room recipe naming an entry the room does not have.
- On an enforced page, a mapped control imported straight from its package: the error names the bound import.
- A mapping that does not match its schema, names a package the app cannot resolve, maps a package also in `designSystem` (or one of its subpaths, or a package one of whose subpaths `designSystem` lists), maps a package another mapping maps, uses a kind no design system registers, or does not fit the package's types (an export it does not have, a prop its component does not take).
- A page in `outside` that the assistant may be on (above), or one that is also in `unbound`, or an entry naming no page.
- A page's query the build cannot read, or one that breaks `page-query.json` or declares a parameter twice differently (above).
- A stale bound module or control table, or a file in `<out>/bound/` no mapping emits (`--check`; writing removes it).
- A page with no description that offers and shows nothing to derive one from (not on a page in `unbound`).
- A `nonAgent` control that is the only way into what it does and is not in `oui-non-agent.allow.json`, or a listing nothing matches any more (above).

## Person-only components

Some components exist so that the person, and only the person, can do something. The approval card where someone approves an irreversible action is one. A package lists them in its `package.json`, each with the reason:

```json
{ "oui": { "personOnly": { "ApprovalCard": "Only the person approves an irreversible action" } } }
```

On one of these components, the generator fails the build for:
- an `agent` prop, even `{ nonAgent }`;
- a spread of props, which could carry a binding the build cannot see.

What such a component renders is never bound, so its callbacks need no `data-non-agent`. `@ouispec/agent-react` declares `ApprovalCard` this way. A package listed in `designSystem` declares its own the same way (a sign-in screen, the assistant's panel): a person-only export needs no control table entry, and one that is in both is an error, as the package must say which it is.

## The contract's vocabulary

- **Effects.** A binding, a room action and an API tool declare one `ActionEffect`: `view`, `selection`, `navigate`, `open`, `edit`, `file`, `mutate` (an API `operationId`), `job` (settles on its outcome) or `transaction` (irreversible: runs only on the person's approval of the exact call). `destructive: true` marks a write that removes what the person made.
- **Control kinds.** The built-in kinds are closed. A design system adds an `x-` kind by registering it (`registerControlKind`) and listing the same registration under `$kinds` in its control table, with its schema derivation as data.
- **Rooms.** A field animates only when it declares `animation: { keyframeable: true }`. A room may declare its own `problems` kinds and `recipes`; recipes name the room's entries with `{action:<id>}`, `{command:<id>}`, `{field:<id>}`, `{keyframeable}` and `{room}`. The generator infers no recipe.

## App room catalogs need Vite

A catalog in `appCatalogs` is code: its entries may be built by functions, and its imports resolve only as the app's build resolves them. The generator loads each one through the app's own Vite config (`vite` must be in the app's own `node_modules`) and keeps only its declarations. An app without Vite ships its catalog in a package under `oui.agentCatalog` instead, as plain data.
