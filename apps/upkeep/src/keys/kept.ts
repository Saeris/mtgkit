// What a person chose for the keyboard, kept by their browser: the keys they gave a shortcut in place of its own, and whether single keys are shortcuts at all. Kept here and nowhere else, as a keyboard is this machine's and not an account's. A browser that will keep nothing (storage turned off, a private window that is full) still has the choices until the page is closed.
import {
  useSuspendCharacterKeys,
  type CustomHotkeys
} from "@tanstack/react-hotkeys";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

/** The text kept under `key`, or null where there is none or the browser will not say. */
export const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Keeps `value` under `key`, or nothing there for null; a browser that will keep nothing is left be. */
export const write = (key: string, value: string | null): void => {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    // Nothing is kept, and the choice still holds for this page.
  }
};

/** Whether what was kept is at least the shape of a person's keys. What is in it is the provider's to check: it leaves out an id it does not know and keys it cannot read. */
const isCustom = (value: unknown): value is CustomHotkeys =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// What was last read under each key, so that the same text is the same object: React asks for it on every render.
const parsed = new Map<string, { raw: string; value: CustomHotkeys }>();

const customOf = (key: string): CustomHotkeys | undefined => {
  const raw = read(key);
  if (raw === null) {
    return undefined;
  }
  const had = parsed.get(key);
  if (had?.raw === raw) {
    return had.value;
  }
  try {
    const value: unknown = JSON.parse(raw);
    if (isCustom(value)) {
      parsed.set(key, { raw, value });
      return value;
    }
  } catch {
    // Not what this wrote: read as nothing kept.
  }
  return undefined;
};

// Another tab of the app changed what is kept.
const subscribe = (changed: () => void): (() => void) => {
  globalThis.addEventListener("storage", changed);
  return (): void => {
    globalThis.removeEventListener("storage", changed);
  };
};

const none = (): undefined => undefined;

/**
 * A person's own keys, kept under `key`: the two properties to spread onto `HotkeysProvider`, `customHotkeys` (left out while there are none kept) and `onCustomHotkeysChange`. The page the server drew has the shortcuts' own keys, and the person's replace them once the browser has the page.
 */
export const useKeptHotkeys = (
  key: string
): {
  customHotkeys?: CustomHotkeys;
  onCustomHotkeysChange: (custom: CustomHotkeys) => void;
} => {
  const customHotkeys = useSyncExternalStore(
    subscribe,
    useCallback(() => customOf(key), [key]),
    none
  );
  const onCustomHotkeysChange = useCallback(
    (custom: CustomHotkeys) => {
      // The whole of what the provider says, each time: a shortcut given back its own keys is then no longer in it.
      write(key, JSON.stringify(custom));
    },
    [key]
  );
  return useMemo(
    () => ({
      ...(customHotkeys === undefined ? {} : { customHotkeys }),
      onCustomHotkeysChange
    }),
    [customHotkeys, onCustomHotkeysChange]
  );
};

/**
 * Whether a single key is a shortcut, and what turns that on and off, kept under `key`. Someone who speaks to their computer, or whose hands press keys they did not mean to, has to be able to turn them off (WCAG 2.1.4). Off, a key alone does nothing anywhere on the page; it still does in a list that has the focus, where it is that list's own and is said so.
 */
export const useSingleKeys = (
  key: string
): [on: boolean, set: (on: boolean) => void] => {
  const [suspended, setSuspended] = useSuspendCharacterKeys();
  useEffect(() => {
    if (read(key) === "off") {
      setSuspended(true);
    }
  }, [key, setSuspended]);
  const set = useCallback(
    (on: boolean) => {
      setSuspended(!on);
      write(key, on ? null : "off");
    },
    [key, setSuspended]
  );
  return [!suspended, set];
};
