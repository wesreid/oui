/**
 * The frame around the pages: what it is called, how the app's map says where
 * it is, and naming a layout route's element in `shell`.
 *
 * An app whose pages sit inside one layout route (an `AppShell` around every
 * signed-in page) met three things:
 *
 * - The frame took the first menu label among its routes as its title, so a
 *   frame around every page was named after one of them ("People").
 * - Its line on the app's map listed every route it frames, about a fifth of
 *   the map's budget, though each of those pages has its own line.
 * - Naming the layout component in `shell` failed with "both a page and the
 *   frame around pages": the layout was registered as a frame twice, once for
 *   the entry and once as a layout route.
 *
 * And a page or frame had no way to declare its own title: a page not in the
 * menu was named after its component ("Inbox Home"). `@agentTitle` declares
 * it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  appMapContent,
  frameMapHead,
  framedPages,
  NAVIGATION_SURFACE_ID,
  resolveKnowledge,
  scopeKnowledge,
  type AppMapLine,
  type ControlTable,
  type GateFilter,
} from '@ouispec/bindings';

import { generate, resolveConfig, type GenerateResult } from '../src/index.js';
import { TABLE, tempApp } from './fixture-config.js';

const DS = {
  name: '@fixture/ds',
  packageJson: { oui: { agentControls: './dist/agent-controls.json' } },
  files: { 'dist/agent-controls.json': JSON.stringify({ Button: TABLE.Button } satisfies ControlTable) },
};

const ROUTES = [
  "import { Route, Routes } from 'react-router';",
  "import { AppShell } from './AppShell';",
  "import { GateRoute } from './GateRoute';",
  'import {',
  '  AccountSettingsPage, AuditPage, BillingSettingsPage, InboxHome, PeoplePage,',
  '  ProfileSettingsPage, SalesReportPage, SignInPage, UsageReportPage,',
  "} from './pages';",
  'export function AppRoutes() {',
  '  return (',
  '    <Routes>',
  '      <Route path="/sign-in" element={<SignInPage />} />',
  '      <Route element={<AppShell />}>',
  '        <Route path="/settings/account" element={<AccountSettingsPage />} />',
  '        <Route path="/settings/profile" element={<ProfileSettingsPage />} />',
  '        <Route path="/settings/billing" element={<BillingSettingsPage />} />',
  '        <Route path="/reports/sales" element={<SalesReportPage />} />',
  '        <Route path="/reports/usage" element={<UsageReportPage />} />',
  '        <Route path="/people" element={<PeoplePage />} />',
  '        <Route path="/inbox/ready" element={<InboxHome />} />',
  '        <Route path="/admin/audit" element={<GateRoute gate="admin"><AuditPage /></GateRoute>} />',
  '      </Route>',
  '    </Routes>',
  '  );',
  '}',
].join('\n');

const page = (name: string, id: string, description: string, doc = description) =>
  [
    `/** ${doc} */`,
    `export function ${name}() {`,
    `  return <Button agent={{ id: '${id}', description: '${description}' }} onClick={() => {}}>Go</Button>;`,
    '}',
  ].join('\n');

const PAGES = [
  "import { Button } from '@fixture/ds';",
  'export function SignInPage() {',
  '  return <p>Sign in</p>;',
  '}',
  page('AccountSettingsPage', 'settings.account.save', 'Save the account’s name and its address'),
  page('ProfileSettingsPage', 'settings.profile.save', 'Save the person’s name and their picture'),
  page('BillingSettingsPage', 'settings.billing.upgrade', 'Change the plan the account pays for'),
  page('SalesReportPage', 'reports.sales.export', 'Export the sales of every week as a sheet'),
  page('UsageReportPage', 'reports.usage.export', 'Export what the account used each week'),
  page('PeoplePage', 'people.invite', 'Invite someone to sign in to the account'),
  page('InboxHome', 'inbox.open', 'Open the items that are ready to send'),
  page('AuditPage', 'admin.audit.export', 'Export who changed what in the account'),
].join('\n');

const SHELL = [
  "import { Outlet } from 'react-router';",
  "import { Button } from '@fixture/ds';",
  '/** The frame around every signed-in page: its search and its outlet. */',
  'export function AppShell() {',
  '  return (',
  '    <div>',
  "      <Button agent={{ id: 'shell.search', description: 'Search everything in the account' }} onClick={() => {}}>Search</Button>",
  '      <Outlet />',
  '    </div>',
  '  );',
  '}',
].join('\n');

const NAV = [
  'export const NAV = [',
  "  { label: 'Account settings', route: '/settings/account', group: 'Settings' },",
  "  { label: 'People', route: '/people', group: 'Main' },",
  "  { label: 'Sales', route: '/reports/sales', group: 'Reports' },",
  '];',
].join('\n');

/** The app, with each file's text changed as given. */
function app(changes: { routes?: string; pages?: string; shell?: string } = {}): string {
  const root = tempApp([DS], changes.routes ?? ROUTES);
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  write('src/pages.tsx', changes.pages ?? PAGES);
  write('src/AppShell.tsx', changes.shell ?? SHELL);
  write('src/nav.ts', NAV);
  write(
    'src/GateRoute.tsx',
    'export function GateRoute({ children }: { gate: string; children?: unknown }) { return <>{children}</>; }',
  );
  return root;
}

const SETTINGS = {
  tsconfig: 'tsconfig.json',
  routes: 'src/routes.tsx',
  nav: ['src/nav.ts'],
  designSystem: ['@fixture/ds'],
  apiSpec: null,
  out: 'out',
  routeWrappers: ['GateRoute'],
  routeGates: { GateRoute: 'gate' },
  outside: [{ component: 'SignInPage', reason: 'before sign-in' }],
};

const run = (root: string, settings: Record<string, unknown> = {}) => generate(resolveConfig(root, { ...SETTINGS, ...settings }));
const surface = (r: GenerateResult, id: string) => r.manifest.surfaces.find(s => s.id === id)!;
const frameLine = (content: string) => content.split('\n').find(line => line.startsWith('Around '));
const only =
  (...gates: string[]): GateFilter =>
  gate =>
    gates.includes(gate);

const FRAMED = [
  '/admin/audit',
  '/inbox/ready',
  '/people',
  '/reports/sales',
  '/reports/usage',
  '/settings/account',
  '/settings/billing',
  '/settings/profile',
];

/** A doc comment's tag put on a component, before its declaration. */
const tagged = (text: string, component: string, tag: string) =>
  text.replace(new RegExp(`/\\*\\* [^\\n]* \\*/\\nexport function ${component}\\(\\)`), `/** ${tag} */\nexport function ${component}()`);

describe('a layout route’s frame is called by its own name', () => {
  it('never by the menu label of a page it frames', async () => {
    const r = await run(app());
    expect(r.errors).toEqual([]);
    const shell = surface(r, 'shell:AppShell');
    // Before: "People", the first menu label among its routes.
    expect(shell.title).toBe('App Shell');
    expect(shell.routes).toEqual(FRAMED);
    expect(shell.description).toMatch(/^App Shell: the app's frame/);
    // Its controls are reached on the frame, by its name.
    expect(shell.actions[0].reach[0]).toMatchObject({ kind: 'route', title: 'App Shell' });
    const frame = r.knowledge.frames!.find(f => f.surface === 'shell:AppShell')!;
    expect(frame.summary.title).toBe('App Shell');
    expect(frameLine(r.knowledge.overview.content)).toMatch(/\(App Shell\)/);
    // Its pages keep their menu labels.
    expect(surface(r, 'page:PeoplePage').title).toBe('People');
    expect(surface(r, 'page:AccountSettingsPage').title).toBe('Account settings');
  });
});

describe('@agentTitle', () => {
  it('names a page that is not in the menu, everywhere the build names it', async () => {
    const r = await run(app({ pages: tagged(PAGES, 'InboxHome', '@agentTitle Ready to send') }));
    expect(r.errors).toEqual([]);
    expect(surface(r, 'page:InboxHome').title).toBe('Ready to send');
    expect(surface(r, 'page:InboxHome').actions[0].reach[0]).toMatchObject({ kind: 'route', path: '/inbox/ready', title: 'Ready to send' });
    expect(r.knowledge.pages.find(p => p.surface === 'page:InboxHome')!.summary.title).toBe('Ready to send');
    expect(r.knowledge.overview.content).toContain('- Ready to send /inbox/ready');
    expect(JSON.stringify(surface(r, NAVIGATION_SURFACE_ID))).toContain('Ready to send');
    expect(JSON.stringify(surface(r, NAVIGATION_SURFACE_ID))).not.toContain('Inbox Home');
    // Without it, the component's name, as before.
    const plain = await run(app());
    expect(surface(plain, 'page:InboxHome').title).toBe('Inbox Home');
  });

  it('names a page in the menu in place of its menu label, beside its description', async () => {
    const r = await run(
      app({
        pages: tagged(
          PAGES,
          'PeoplePage',
          '@agentTitle Team members\n * @agentDescription Everyone who can sign in to the account, with their roles.',
        ),
      }),
    );
    expect(r.errors).toEqual([]);
    expect(surface(r, 'page:PeoplePage').title).toBe('Team members');
    expect(surface(r, 'page:PeoplePage').description).toBe('Everyone who can sign in to the account, with their roles.');
    expect(r.knowledge.overview.content).toContain('- Team members /people: Everyone who can sign in to the account, with their roles.');
  });

  it('names a frame', async () => {
    const r = await run(app({ shell: SHELL.replace('/** The frame around every signed-in page: its search and its outlet. */', '/** @agentTitle Workspace */') }));
    expect(r.errors).toEqual([]);
    expect(surface(r, 'shell:AppShell').title).toBe('Workspace');
    expect(frameLine(r.knowledge.overview.content)).toMatch(/^Around 8 pages \(.*\) \(Workspace\)/);
  });

  it('fails when it names nothing, or names the page in more than a few words', async () => {
    const empty = await run(app({ pages: tagged(PAGES, 'InboxHome', '@agentTitle') }));
    expect(empty.errors).toEqual([
      { file: 'src/pages.tsx', line: 29, message: "InboxHome's @agentTitle says nothing: write the page's title after it, or remove it" },
    ]);
    const long = 'The items that are ready to be sent to the people who asked for them';
    const wordy = await run(app({ shell: SHELL.replace('/** The frame around every signed-in page: its search and its outlet. */', `/** @agentTitle ${long} */`) }));
    expect(wordy.errors).toEqual([
      {
        file: 'src/AppShell.tsx',
        line: 3,
        message: `AppShell's @agentTitle "${long}" is ${long.length} characters, over 60: name the frame in a few words, as a menu label does, and say what it is for with @agentDescription`,
      },
    ]);
  });
});

describe('a frame’s line on the app’s map', () => {
  it('says how many pages it frames and the sections they are under, not every route', async () => {
    const r = await run(app());
    const line = frameLine(r.knowledge.overview.content)!;
    // Before: "Around /admin/audit, /inbox/ready, /people, /reports/sales, … (People)", every route listed.
    expect(line).toBe('Around 8 pages (/settings, /reports, /admin, …) (App Shell): …');
    // Each framed page keeps its own line, and the frame's knowledge and surface every route.
    for (const route of FRAMED) expect(r.knowledge.overview.content).toMatch(new RegExp(`^\\s*- .* ${route}(:|$)`, 'm'));
    expect(r.knowledge.frames!.find(f => f.surface === 'shell:AppShell')!.routes).toEqual(FRAMED);
    // In the map's lines, a frame line with its routes.
    expect(r.knowledge.map!.find(l => l.kind === 'frame')).toEqual({
      kind: 'frame',
      surface: 'shell:AppShell',
      title: 'App Shell',
      routes: FRAMED,
      offers: '…',
    });
    expect(appMapContent(r.knowledge.map!)).toBe(r.knowledge.overview.content);
  });

  it('is the same on every build', async () => {
    const [a, b] = await Promise.all([run(app()), run(app())]);
    expect(a.knowledge).toEqual(b.knowledge);
    // Sections with the most pages first, then by name, whatever order the routes come in.
    expect(framedPages([...FRAMED].reverse())).toBe(framedPages(FRAMED));
    expect(framedPages(['/b/1', '/a/1', '/c/1', '/c/2', '/', '/d'])).toBe('6 pages (/c, /, /a, …)');
    expect(framedPages(['/x', '/y/1', '/y/2', '/z'])).toBe('4 pages (/y, /x, /z)');
  });

  it('lists the routes of a frame around three or fewer, as before', () => {
    expect(frameMapHead({ title: 'Settings Layout', routes: ['/settings', '/settings/billing', '/settings/team/:teamId'] })).toBe(
      'Around /settings, /settings/billing, /settings/team/:teamId (Settings Layout)',
    );
  });

  it('counts only the pages a session may see, and names none it may not', async () => {
    const r = await run(app());
    const seen = (allows: GateFilter) => frameLine(resolveKnowledge(r.knowledge, '/people', { allows }).map!.content);
    expect(seen(only('admin'))).toBe('Around 8 pages (/settings, /reports, /admin, …) (App Shell): …');
    expect(seen(only())).toBe('Around 7 pages (/settings, /reports, /inbox, …) (App Shell): …');
    // The frame's knowledge keeps the routes the session may see.
    expect(scopeKnowledge(r.knowledge, only()).frames![0].routes).toEqual(FRAMED.filter(route => route !== '/admin/audit'));
  });

  it('is left out when the session may see none of the pages it frames', async () => {
    const routes = ROUTES.replace(
      /<Route element=\{<AppShell \/>\}>[\s\S]*<\/Route>\n {4}<\/Routes>/,
      [
        '<Route path="/people" element={<PeoplePage />} />',
        '      <Route element={<GateRoute gate="admin"><AppShell /></GateRoute>}>',
        '        <Route path="/admin/audit" element={<AuditPage />} />',
        '      </Route>',
        '    </Routes>',
      ].join('\n'),
    );
    const r = await run(app({ routes }));
    expect(r.errors).toEqual([]);
    const content = (allows: GateFilter) => resolveKnowledge(r.knowledge, '/people', { allows }).map!.content;
    expect(frameLine(content(only('admin')))).toBe('Around /admin/audit (App Shell): …');
    expect(frameLine(content(only()))).toBeUndefined();
    const lines: readonly AppMapLine[] = r.knowledge.map!;
    expect(lines.filter(l => l.kind === 'frame')).toHaveLength(1);
  });
});

describe('`shell` naming a layout route’s element', () => {
  it('is that layout’s frame, on the routes it frames', async () => {
    const named = await run(app(), { shell: [{ module: 'src/AppShell.tsx', export: 'AppShell' }] });
    // Before: "AppShell is both a page and the frame around pages".
    expect(named.errors).toEqual([]);
    expect(named.manifest.surfaces.filter(s => s.kind === 'shell').map(s => [s.id, s.routes])).toEqual([['shell:AppShell', FRAMED]]);
    // The same build as when the layout route alone makes it the frame; the sign-in page outside it stays outside.
    const found = await run(app());
    expect(named.manifest).toEqual(found.manifest);
    expect(named.knowledge).toEqual(found.knowledge);
  });

  it('frames the routes the entry gives, when it gives them', async () => {
    const r = await run(app(), { shell: [{ module: 'src/AppShell.tsx', export: 'AppShell', routes: ['/people', '/settings/account'] }] });
    expect(r.errors).toEqual([]);
    expect(surface(r, 'shell:AppShell').routes).toEqual(['/people', '/settings/account']);
    expect(frameLine(r.knowledge.overview.content)).toBe('Around /people, /settings/account (App Shell): …');
  });

  it('refuses a component the routes render as a page, saying so', async () => {
    await expect(run(app(), { shell: [{ module: 'src/pages.tsx', export: 'PeoplePage' }] })).rejects.toThrow(
      'PeoplePage is named in "shell" (src/pages.tsx), and the routes render it as a page too, at /people: ' +
        'a component is either a page or the frame around pages. Name in "shell" the component that renders around the pages, or remove the entry',
    );
  });

  it('refuses a component the routes render both as a page and around pages', async () => {
    const routes = ROUTES.replace(
      '<Route path="/people" element={<PeoplePage />} />',
      '<Route path="/people" element={<PeoplePage />} />\n        <Route path="/team" element={<PeoplePage />}><Route path="all" element={<InboxHome />} /></Route>',
    );
    await expect(run(app({ routes }))).rejects.toThrow(
      'PeoplePage is the element of a layout route around /team, /team/all (src/pages.tsx), and the routes render it as a page too, at /people: ' +
        'a component is either a page or the frame around pages. Render the page, or the layout, through a component of its own',
    );
  });

  it('refuses a frame named twice', async () => {
    const entry = { module: 'src/AppShell.tsx', export: 'AppShell' };
    await expect(run(app(), { shell: [entry, entry] })).rejects.toThrow(
      'AppShell is named in "shell" (src/AppShell.tsx), and named in "shell" (src/AppShell.tsx): ' +
        "a frame's surface is named after its component, so there is one frame of a name. " +
        'Name it in "shell" once, or give the two components different names',
    );
  });
});
