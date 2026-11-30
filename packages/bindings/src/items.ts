/**
 * The kind of item an action acts on, as the build declares it
 * (`ManifestAction.itemType`, `ManifestSurface.itemType`): a row's entity, the
 * row that opened a dialog, or the one item a page's address opens. Read by the
 * app-wide search, so that an action on one kind of item is never taken for a
 * way to change another that happens to share its words. Nothing here names a
 * feature of any app.
 */
import type { ManifestAction, ManifestSurface } from '@ouispec/contract';

/** Endings a type name carries for how it is stored or sent, not for what it is. */
const STORAGE_ENDINGS = /(?:Summary|Row|Dto|DTO|Record|Info|Data|Entity|Model|Props|View)$/;

/**
 * A kind as a person says it: the type's words, lower case, without an ending
 * that says only how it is stored ("GalleryItem" → "gallery item",
 * "ImageDocumentSummary" → "image document", "PDFPage" → "pdf page").
 */
export function itemTypeWords(type: string): string {
  const trimmed = type.replace(STORAGE_ENDINGS, '') || type;
  return trimmed
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_\-\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * The kind of item an action acts on: its own (`itemType`), else, for an
 * action of a page or a room on one item's page, that item's. `pageSurfaces`
 * are the page surfaces the action is on.
 */
export function actionItemType(action: ManifestAction, pageSurfaces: readonly ManifestSurface[]): string | undefined {
  if (action.itemType) return action.itemType;
  // A row of a list that declares no kind (an option, a tag) is not the page's item.
  if (action.itemized) return undefined;
  const types = new Set(pageSurfaces.map(s => s.itemType).filter((t): t is string => !!t));
  return types.size === 1 ? [...types][0] : undefined;
}

/** A kind with its article, as a sentence says one ("a gallery item", "an asset image"). */
export function anItem(type: string): string {
  const words = itemTypeWords(type);
  return `${/^[aeiou]/.test(words) ? 'an' : 'a'} ${words}`;
}

/**
 * The kinds of item a page lists: those its rows' actions act on, each once, in
 * a stable order. Rows only a dialog or a menu shows (a picker's choices) are
 * not what the page lists.
 */
export function listedItemTypes(surfaces: readonly ManifestSurface[]): string[] {
  const types = new Set<string>();
  for (const surface of surfaces) {
    for (const action of surface.actions) {
      if (!action.itemized || !action.itemType) continue;
      if (action.reach.some(step => step.kind === 'dialog' || step.kind === 'menu')) continue;
      types.add(action.itemType);
    }
  }
  return [...types].sort();
}
