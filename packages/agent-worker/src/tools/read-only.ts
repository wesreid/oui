/**
 * Which tools are free of side effects: what a live call's speculative turn
 * may run before it is taken, and prefetch (`RegisteredTool.readOnly`).
 */
import { effectAccess } from '@ouispec/bindings';
import type { RegisteredTool } from './types.js';

/**
 * Whether calling `tool` changes nothing and reaches nobody: its own
 * `readOnly`, else whether its declared effect only reads. A UI action never
 * is: it runs on the person's page, reached through the conversation's room.
 * A tool that declares neither is a write, as everywhere else.
 */
export function isReadOnlyTool(tool: RegisteredTool): boolean {
  if (tool.kind === 'ui') return false;
  if (tool.readOnly !== undefined) return tool.readOnly === true;
  return tool.effect !== undefined && effectAccess(tool.effect) === 'read';
}
