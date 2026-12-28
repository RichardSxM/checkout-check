import { useSyncExternalStore } from 'react';

export type MessageKind = 'success' | 'info' | 'warning' | 'problem';

export interface ShownMessage {
  id: number;
  kind: MessageKind;
  text: string;
}

let lastId = 0;
let current: ShownMessage | null = null;
let afterNextMove: ShownMessage | null = null;
const listeners = new Set<() => void>();

function set(message: ShownMessage | null) {
  current = message;
  for (const listener of listeners) listener();
}

/**
 * Shows one message at the top of the page, in place of the one before it. It stays until the person closes it or goes
 * to another page. With `afterMove` it waits until the address changes and shows then.
 */
export function showMessage(kind: MessageKind, text: string, { afterMove = false } = {}): void {
  // On the server this would be shared between visitors.
  if (typeof window === 'undefined') throw new Error('showMessage only works in the browser');
  const message = { id: ++lastId, kind, text };
  afterNextMove = afterMove ? message : null;
  if (!afterMove) set(message);
}

export const closeMessage = () => set(null);

/** `PageFrame` calls this after a move. One within the same page, such as to another filter, removes no message. */
export function messagesAfterMove(pathChanged: boolean): void {
  const next = afterNextMove;
  afterNextMove = null;
  if (next || (pathChanged && current)) set(next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useMessage = (): ShownMessage | null =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
