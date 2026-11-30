/**
 * @ouispec/bindings — every UI capability declared once, in code
 *.
 *
 * - The binding a design-system control carries, and the input schema derived
 *   from its props.
 * - The room catalog contract a room with its own editing model publishes.
 * - The generated manifest and knowledge, and how the runtime reads them,
 *   as a whole build or as one brand's or audience's sessions see it.
 * - The registry of what is mounted right now.
 *
 * React hooks are in `@ouispec/bindings/react`; the adapter to OUI
 * surfaces is in `@ouispec/bindings/oui`. This entry has no
 * dependencies, so the build-time generator reads it in plain Node.
 */

export * from './json-schema.js';
export * from './effect.js';
export * from './room.js';
export * from './readers.js';
export * from './binding.js';
export * from './controls.js';
export * from './manifest.js';
export * from './registry.js';
export * from './interactive.js';
export * from './package-declaration.js';
export * from './tier2.js';
export * from './budgets.js';
export * from './query.js';
export * from './navigation.js';
export * from './app.js';
export * from './engines.js';
export * from './items.js';
export * from './lookup.js';
export * from './scope.js';

// The rest of the contract an integrator builds against: the tier 2 mapping,
// a package's `oui` declarations, and `oui.config.json`.
export type { OuiConfigFile, OuiPackageDeclaration, Tier2Control, Tier2Mapping, Tier2Part, ValueFrom } from '@ouispec/contract';

// The start a surface's whole catalog's action ids share (oui-spec §7.3.8), as the bindings declare it and a generator checks it.
export { sharedIdPrefix, MIN_ID_PREFIX_ACTIONS } from 'oui-spec/spec';
