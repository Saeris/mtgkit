// A card that a search found, opened to be read in a popover of the page's (pages/decks/_view.tsx, `Oracle`), which is drawn only while there is a card to read: shown once it is drawn, and forgotten once it is shut.
import { useEffect } from "react";

/**
 * Shows the popover `id` once it is drawn for the card `reading`, and when it is shut, by Escape or a press anywhere else, says so (`onShut`), which is what the cards found read whether a card is open from. The focus, where the browser sent it back among the cards found (`list`), goes to the card that was being read and not to the one reading began at.
 */
export const useOpened = (
  id: string,
  reading: { found: { row: number } } | undefined,
  list: React.RefObject<HTMLElement | null>,
  onShut: () => void
): void => {
  useEffect(() => {
    const shown = document.getElementById(id);
    if (reading === undefined || !shown) {
      return undefined;
    }
    if (!shown.matches(":popover-open")) {
      shown.showPopover();
    }
    const toggled = (event: Event): void => {
      if (event instanceof ToggleEvent && event.newState === "closed") {
        onShut();
        const tiles = list.current;
        if (tiles?.contains(document.activeElement) === true) {
          tiles
            .querySelector<HTMLElement>(`[data-row="${reading.found.row}"]`)
            ?.focus();
        }
      }
    };
    shown.addEventListener("toggle", toggled);
    return (): void => {
      shown.removeEventListener("toggle", toggled);
    };
  }, [id, reading, list, onShut]);
};

/** Whether the popover `id` is drawn and shut: a card shut from inside it (its Close, or Escape after its buttons were pressed) sends the focus back to the picture it was first opened from, which the cards found take for the next card to read. It is not, while the card is shut. */
export const shutJustNow = (id: string): boolean => {
  const drawn = document.getElementById(id);
  return drawn !== null && !drawn.matches(":popover-open");
};
