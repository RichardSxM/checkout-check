import { useSyncExternalStore } from 'react';

const never = () => () => {};

/** False in the HTML from the server, true once React runs in the browser. */
export const useReady = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
