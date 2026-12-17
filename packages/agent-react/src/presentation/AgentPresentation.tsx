/**
 * Where the agent's conversation is shown, and moving it without losing it.
 *
 * A product shows its agent in more than one place: in the middle of a home
 * page as the page's main thing, beside the page as a docked or floating
 * panel, minimized to a bar. The conversation must be the same one in each:
 * the draft in its composer, its scroll, a reply streaming in. Rendering a
 * second panel, or remounting the first under a new parent, would lose them.
 *
 * So the panel is rendered once, through a portal, into one element this
 * provider owns, and that element is moved between the places that can hold
 * it. The product decides which place is current (from its route, its user
 * and their preferences) and passes it as `place`; each place renders an
 * `AgentSlot` naming the places it holds. Where the panel sits is the
 * person's: no control here is one the assistant operates.
 */
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

export interface AgentPresentationValue {
  /** The place the conversation is shown now, as the product named it. */
  place: string;
  /** The element the conversation is rendered into; slots move it. */
  host: HTMLElement | null;
}

const PresentationContext = createContext<AgentPresentationValue | null>(null);

export interface AgentPresentationProviderProps {
  /** The current place, e.g. `"hero"` or `"side"`. The product works it out. */
  place: string;
  /** The class of the element the conversation is rendered into. */
  hostClassName?: string;
  children?: ReactNode;
}

export function AgentPresentationProvider({ place, hostClassName, children }: AgentPresentationProviderProps) {
  // One element for the provider's life; none where there is no document (server rendering).
  const host = useMemo(() => (typeof document === 'undefined' ? null : document.createElement('div')), []);
  useLayoutEffect(() => {
    if (host) host.className = hostClassName ?? 'oui-agent-host';
  }, [host, hostClassName]);
  const value = useMemo(() => ({ place, host }), [place, host]);
  return <PresentationContext.Provider value={value}>{children}</PresentationContext.Provider>;
}

/** The presentation, or null outside a provider. */
export function useAgentPresentation(): AgentPresentationValue | null {
  return useContext(PresentationContext);
}

/**
 * The conversation itself: rendered once, into the provider's element. Put it
 * where it gets the context it needs (the agent's provider, a dock's state);
 * where it shows is the slots' business.
 */
export function AgentPortal({ children }: { children: ReactNode }) {
  const p = useContext(PresentationContext);
  if (!p?.host) return null;
  return createPortal(children, p.host);
}

export interface AgentSlotProps {
  /** The place, or places, this slot holds. */
  place: string | readonly string[];
  className?: string;
}

/** A place the conversation can be shown: while the current place is one it holds, the conversation's element sits in it. */
export function AgentSlot({ place, className }: AgentSlotProps) {
  const p = useContext(PresentationContext);
  const ref = useRef<HTMLDivElement>(null);
  const active = !!p && (typeof place === 'string' ? place === p.place : place.includes(p.place));
  useLayoutEffect(() => {
    const slot = ref.current;
    if (!p?.host || !active || !slot) return;
    slot.appendChild(p.host);
    return () => {
      // Another slot may have taken it already in the same commit.
      if (p.host!.parentElement === slot) slot.removeChild(p.host!);
    };
  }, [p, active]);
  return <div ref={ref} className={className ?? 'oui-agent-slot'} data-active={active ? 'true' : undefined} />;
}

/**
 * Calls `onChange(from, to)` when the place changes, e.g. to show a minimized
 * panel again when the conversation moves to it from the middle of a page.
 */
export function useAgentPlaceChange(onChange: (from: string, to: string) => void) {
  const p = useContext(PresentationContext);
  const last = useRef(p?.place);
  const handler = useRef(onChange);
  handler.current = onChange;
  useEffect(() => {
    const now = p?.place;
    if (now === undefined) return;
    const was = last.current;
    last.current = now;
    if (was !== undefined && was !== now) handler.current(was, now);
  }, [p?.place]);
}
