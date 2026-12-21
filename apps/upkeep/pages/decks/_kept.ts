// A value this browser keeps under a key, for a page to read and change: a deck's search filters, the searches made before. What the server draws, and what a browser that will keep nothing has, is the value for nothing kept; a change made in another tab of the app is read here too.
import { useCallback, useMemo, useSyncExternalStore } from "react";

// What this page set, for a browser that refused to keep it: the choice still holds until the page is closed.
const held = new Map<string, string>();
const listening = new Set<() => void>();

const textOf = (key: string): string | null => {
  try {
    return localStorage.getItem(key) ?? held.get(key) ?? null;
  } catch {
    return held.get(key) ?? null;
  }
};

const subscribe = (changed: () => void): (() => void) => {
  listening.add(changed);
  globalThis.addEventListener("storage", changed);
  return (): void => {
    listening.delete(changed);
    globalThis.removeEventListener("storage", changed);
  };
};

const nothing = (): null => null;

/**
 * What is kept under `key`, as `read` reads its text (null for nothing kept), and what keeps another value there. `read` must be the same function each time, as one declared outside a component is.
 */
export const useKept = <T>(
  key: string,
  read: (text: string | null) => T
): [value: T, keep: (value: T) => void] => {
  const text = useSyncExternalStore(
    subscribe,
    useCallback(() => textOf(key), [key]),
    nothing
  );
  const value = useMemo(() => read(text), [read, text]);
  const keep = useCallback(
    (next: T) => {
      const written = JSON.stringify(next);
      held.set(key, written);
      try {
        localStorage.setItem(key, written);
      } catch {
        // Not kept for later; still what this page has.
      }
      for (const changed of listening) {
        changed();
      }
    },
    [key]
  );
  return [value, keep];
};
