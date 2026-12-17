// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { AgentPortal, AgentPresentationProvider, AgentSlot, useAgentPlaceChange } from '../AgentPresentation.js';

// A conversation with state of its own: moving it must not reset it.
function Conversation() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((c) => c + 1)}>sent {count}</button>;
}

function Product({ place, changes }: { place: string; changes: string[] }) {
  return (
    <AgentPresentationProvider place={place}>
      <Watch changes={changes} />
      <main>{place === 'hero' ? <AgentSlot place="hero" className="hero" /> : <p>a page</p>}</main>
      <aside><AgentSlot place={['docked', 'floating']} className="side" /></aside>
      <AgentPortal><Conversation /></AgentPortal>
    </AgentPresentationProvider>
  );
}
function Watch({ changes }: { changes: string[] }) {
  useAgentPlaceChange((from, to) => changes.push(`${from}->${to}`));
  return null;
}

describe('AgentPresentation', () => {
  it('shows the one conversation in the current place, and keeps its state when it moves', () => {
    const changes: string[] = [];
    const { container, rerender } = render(<Product place="hero" changes={changes} />);
    const button = screen.getByRole('button');
    expect(container.querySelector('.hero')?.contains(button)).toBe(true);
    fireEvent.click(button);
    expect(button.textContent).toBe('sent 1');

    // The page changes: the middle place goes, the side holds it.
    act(() => rerender(<Product place="docked" changes={changes} />));
    const moved = screen.getByRole('button');
    expect(moved).toBe(button);
    expect(container.querySelector('.side')?.contains(moved)).toBe(true);
    expect(moved.textContent).toBe('sent 1');

    act(() => rerender(<Product place="floating" changes={changes} />));
    expect(container.querySelector('.side')?.contains(screen.getByRole('button'))).toBe(true);

    act(() => rerender(<Product place="hero" changes={changes} />));
    expect(container.querySelector('.hero')?.contains(screen.getByRole('button'))).toBe(true);
    expect(screen.getByRole('button').textContent).toBe('sent 1');
    expect(changes).toEqual(['hero->docked', 'docked->floating', 'floating->hero']);
  });

  it('is shown nowhere while no slot holds the current place', () => {
    const { container } = render(<Product place="minimized" changes={[]} />);
    expect(container.querySelector('button')).toBeNull();
  });
});
