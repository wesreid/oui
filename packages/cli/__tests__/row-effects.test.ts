/**
 * Where each kind of row leads, and what it carries (`AgentBinding.rowEffects`, `navigate.carries`).
 *
 * A page of generated pictures offers each picture's hand-offs as rows of one control: Animate opens the clip page
 * with the picture as the clip's first frame, Make a character opens the character page with it, Reuse puts it back
 * in the form on the same page. The control's one `effect` could say none of that, so the assistant's map had no
 * line from the pictures page to the clip page, and nothing told it that the picture goes with it. Each row kind now
 * declares its effect, a navigation names what it carries, and both reach the manifest, the knowledge's
 * relations and the app's page links.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import { pageLinks, type AppPage, type ControlTable } from "@ouispec/bindings";

import { generate, resolveConfig } from "../src/index.js";
import { TABLE, tempApp } from "./fixture-config.js";

const CONTROLS: ControlTable = { Button: TABLE.Button };
const DS = {
  name: "@fixture/ds",
  packageJson: { oui: { agentControls: "./dist/agent-controls.json" } },
  files: { "dist/agent-controls.json": JSON.stringify(CONTROLS) },
};

const ROUTES = [
  "import { Route, Routes } from 'react-router';",
  "import { PicturesPage } from './PicturesPage';",
  "import { ClipsPage } from './ClipsPage';",
  "import { CharacterPage } from './CharacterPage';",
  "export function AppRoutes() {",
  "  return (",
  "    <Routes>",
  '      <Route path="/pictures" element={<PicturesPage />} />',
  '      <Route path="/clips/create" element={<ClipsPage />} />',
  '      <Route path="/characters/create" element={<CharacterPage />} />',
  "    </Routes>",
  "  );",
  "}",
].join("\n");

function app(handoffBinding: string) {
  const files: Record<string, string> = {
    "src/PicturesPage.tsx": [
      "import { Button } from '@fixture/ds';",
      "/** The pictures made here, each handed on to another page or reused. */",
      "export function PicturesPage({ rows }: { rows: { key: string; title: string }[] }) {",
      "  return (",
      "    <div>",
      "      {rows.map(r => (",
      "        <Button",
      "          key={r.key}",
      "          onClick={() => undefined}",
      `          agent={{ ...${handoffBinding}, item: { key: r.key, title: r.title } }}`,
      "        >",
      "          Hand on",
      "        </Button>",
      "      ))}",
      "    </div>",
      "  );",
      "}",
    ].join("\n"),
    "src/ClipsPage.tsx": [
      "import { Button } from '@fixture/ds';",
      "/** Make a clip. */",
      "export function ClipsPage() {",
      "  return <Button onClick={() => undefined} agent={{ id: 'clips.generate', description: 'Generate the clip' }}>Generate</Button>;",
      "}",
    ].join("\n"),
    "src/CharacterPage.tsx": [
      "import { Button } from '@fixture/ds';",
      "/** Make a character. */",
      "export function CharacterPage() {",
      "  return <Button onClick={() => undefined} agent={{ id: 'characters.create', description: 'Create the character' }}>Create</Button>;",
      "}",
    ].join("\n"),
  };
  const root = tempApp([DS], ROUTES);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return generate(
    resolveConfig(root, {
      tsconfig: "tsconfig.json",
      routes: "src/routes.tsx",
      designSystem: ["@fixture/ds"],
      apiSpec: null,
      out: "src/agent/generated",
    }),
  );
}

const HANDOFF = `{
  id: 'pictures.handoff',
  description: 'Hand a picture on to another page, or reuse it here',
  rowEffects: {
    animate: { kind: 'navigate', to: '/clips/create', carries: "the picture, as the clip's first frame" },
    character: { kind: 'navigate', to: '/characters/create', carries: 'the picture, as the character’s portrait' },
    reuse: 'edit',
  },
}`;

describe("rows that do different things", () => {
  it("reach the manifest, each kind with its effect", async () => {
    const result = await app(HANDOFF);
    expect(result.errors).toEqual([]);
    const action = result.manifest.surfaces
      .flatMap((s) => s.actions)
      .find((a) => a.id === "pictures.handoff")!;
    expect(action.itemized).toBe(true);
    expect(action.rowEffects).toEqual({
      animate: {
        kind: "navigate",
        to: "/clips/create",
        carries: "the picture, as the clip's first frame",
      },
      character: {
        kind: "navigate",
        to: "/characters/create",
        carries: "the picture, as the character’s portrait",
      },
      reuse: "edit",
    });
  });

  it("say in the knowledge where each kind leads and what goes with it", async () => {
    const result = await app(HANDOFF);
    const text = JSON.stringify(result.knowledge);
    expect(text).toMatch(
      /its animate rows, lead to [^(]+\(\/clips\/create\), carrying the picture, as the clip's first frame\./,
    );
    expect(text).toContain("its character rows, lead to");
  });

  it("make the page lead to every page its rows open, so the map is complete", async () => {
    const result = await app(HANDOFF);
    const pages: AppPage[] = result.manifest.surfaces
      .filter((s) => s.kind === "page")
      .map((s) => ({ surface: s.id, routes: s.routes, title: s.title }));
    const links = pageLinks(pages, result.manifest.surfaces);
    const from = links.get("page:PicturesPage");
    expect([...(from?.keys() ?? [])].sort()).toEqual([
      "page:CharacterPage",
      "page:ClipsPage",
    ]);
  });

  it("are refused when a row leads to no route", async () => {
    const noRoute = await app(`{
      id: 'pictures.handoff',
      description: 'Hand a picture on',
      rowEffects: { animate: { kind: 'navigate', to: '/nowhere' } },
    }`);
    expect(noRoute.errors.map((e) => e.message).join("\n")).toContain(
      "row animate navigates to /nowhere, which is not a route",
    );
  });
});
