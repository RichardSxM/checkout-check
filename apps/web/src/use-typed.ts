import { useLayoutEffect, useState } from 'react';
import { useReady } from './use-ready.ts';

/**
 * The value of a field, which keeps what someone filled in before React runs. React Aria sets each control to the value
 * it knows, so without this a slow line or a fast password manager loses what was typed.
 * `read` gets it from the page, or gives nothing back when the control isn't there.
 */
export function useTyped<T>(initial: T, read: () => T | undefined): [T, (value: T) => void] {
  // Only while React takes over the HTML from the server. After a move, the page before may have a field with this name.
  const takingOver = !useReady() && typeof document !== 'undefined';
  const [typed] = useState(() => (takingOver ? read() : undefined));
  const [value, setValue] = useState(initial);
  // Not as the first value: that must be the same as in the HTML from the server.
  useLayoutEffect(() => {
    if (typed !== undefined) setValue(typed);
  }, [typed]);
  return [value, setValue];
}
