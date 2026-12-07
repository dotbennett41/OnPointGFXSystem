import type { Store, StateDoc } from '../state/index.ts';
import { useEffect, useState } from 'preact/hooks';

/** The state document, re-read whenever the store changes. */
export function useStoreDoc(store: Store): StateDoc {
  const [, setVersion] = useState(0);
  useEffect(() => store.subscribe(() => setVersion((n) => n + 1)), [store]);
  return store.get();
}

/** Re-render when something outside Preact changes. */
export function useChanges(subscribe: (cb: () => void) => () => void): void {
  const [, setCount] = useState(0);
  useEffect(() => subscribe(() => setCount((n) => n + 1)), [subscribe]);
}
