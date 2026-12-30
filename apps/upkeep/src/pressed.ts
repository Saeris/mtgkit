// What a handler reads of a press of one of React Aria's buttons, which says what was pressed and how, and not the mouse's own event a plain button's `onClick` has.
import type { PressEvent } from "react-aria-components";

/** What the button pressed carries as `data-<key>`: one handler serves a list of buttons, each of which says which it is. */
export const dataOf = (event: PressEvent, key: string): string | undefined =>
  event.target instanceof HTMLElement ? event.target.dataset[key] : undefined;

/** Whether the press was made with the keys, or by what stands in for them (a screen reader, a switch): where the focus goes after it is theirs to need, and a pointer's to be left without. */
export const byKeys = ({
  pointerType
}: Pick<PressEvent, "pointerType">): boolean =>
  pointerType === "keyboard" || pointerType === "virtual";
