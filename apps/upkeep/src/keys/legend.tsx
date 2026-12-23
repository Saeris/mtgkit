// What the keys do where the focus is now, said along the foot of the screen as a game says what its controller's buttons do: a shortcut nobody is told of is a shortcut nobody uses, and a list of them all, opened and searched, is a way round the page that takes more presses than it saves. Each is drawn from the app's declared shortcuts, so it shows the keys a person chose for it, in the names their keyboard has for them.
import {
  useAppHotkeyList,
  useAppHotkeys,
  useFormatForDisplay,
  type AppHotkeyId
} from "@tanstack/react-hotkeys";
import { useCallback, useMemo } from "react";

/** What the legend says of one thing to press: a declared shortcut by its id, or keys that are the platform's own and not a shortcut (Enter on a button, an arrow), and what they do, in a word or two. */
export type Hint =
  | { id: AppHotkeyId; does: string }
  | { keys: string; does: string };

/** The keys of a shortcut, each on a cap of its own. */
export const Keys = ({
  parts
}: {
  parts: readonly string[];
}): React.JSX.Element => (
  <kbd data-keys="" dir="ltr">
    {parts.map((part, at) => (
      // A shortcut's keys never repeat, and never change once drawn.
      // oxlint-disable-next-line react/no-array-index-key
      <kbd key={`${part} ${at}`}>{part}</kbd>
    ))}
  </kbd>
);

type Shown = Parameters<ReturnType<typeof useFormatForDisplay>>[0];

/** What turns a shortcut's keys into what is written on their caps, one after another: the keys of a chord, or of every step of a sequence. No caps for a shortcut a person has left with no keys. */
export const useKeysOf = (): ((
  hotkey: Shown | null | undefined
) => string[]) => {
  const format = useFormatForDisplay();
  return useCallback(
    (hotkey) =>
      hotkey === null || hotkey === undefined
        ? []
        : [format(hotkey, { parts: true })].flat(
            2 /* a sequence is steps of keys */
          ),
    [format]
  );
};

export const Legend = ({
  hints,
  label
}: {
  hints: readonly Hint[];
  label: string;
}): React.JSX.Element => {
  const declared = useAppHotkeys();
  const listed = useAppHotkeyList();
  const keysOf = useKeysOf();
  // The shortcuts that are turned off just now, as single keys are when a person has turned them off: a key that does nothing is not said.
  const off = useMemo(
    () =>
      new Set<string>(
        listed
          .filter(({ status }) => status === "suspended")
          .map(({ appHotkey }) => appHotkey.id)
      ),
    [listed]
  );
  return (
    <ul data-legend="" aria-label={label}>
      {hints.map((hint) => {
        const parts =
          "id" in hint
            ? off.has(hint.id)
              ? []
              : keysOf(declared[hint.id].hotkey)
            : [hint.keys];
        // A shortcut a person has left with no keys is nothing to press.
        return parts.length === 0 ? null : (
          <li key={"id" in hint ? hint.id : hint.keys}>
            <Keys parts={parts} />
            {hint.does}
          </li>
        );
      })}
    </ul>
  );
};
