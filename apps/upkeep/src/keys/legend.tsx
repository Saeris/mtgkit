// What the keys do where the focus is now, said along the foot of the screen as a game says what its controller's buttons do: a shortcut nobody is told of is a shortcut nobody uses, and a list of them all, opened and searched, is a way round the page that takes more presses than it saves. Each is drawn from the app's declared shortcuts, so it shows the keys a person chose for it, in the names their keyboard has for them.
import {
  useAppHotkeys,
  useFormatForDisplay,
  type AppHotkeyId
} from "@tanstack/react-hotkeys";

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

export const Legend = ({
  hints,
  label
}: {
  hints: readonly Hint[];
  label: string;
}): React.JSX.Element => {
  const declared = useAppHotkeys();
  const format = useFormatForDisplay();
  return (
    <ul data-legend="" aria-label={label}>
      {hints.map((hint) => {
        const hotkey = "id" in hint ? declared[hint.id].hotkey : undefined;
        // The keys of a chord, or of every step of a sequence, one after another.
        const parts =
          hotkey === undefined
            ? ["keys" in hint ? hint.keys : ""]
            : hotkey === null
              ? []
              : [format(hotkey, { parts: true })].flat(
                  2 /* a sequence is steps of keys */
                );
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
