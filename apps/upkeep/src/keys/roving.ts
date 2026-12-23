// One focus that the arrow keys move, as a controller's stick moves it in a game's menus: a group of things on the page is one stop for Tab, which comes back to wherever the focus last was in it, and inside it an arrow goes to the nearest thing in that direction, by where things are on the screen and not by their order in the document. A grid, a list in columns and a row of buttons are all the same to it, at any width. Nothing here knows what the things are: it reads no more than their boxes.
import { useHotkeys } from "@tanstack/react-hotkeys";
import { useCallback, useEffect, useMemo } from "react";

export type Direction = "up" | "down" | "left" | "right";

/** Where something is on the screen. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far `to` is from `from` along a direction, edge to edge: nothing or less when it is beside or behind it. */
const along = (from: Box, to: Box, direction: Direction): number =>
  ({
    up: from.top - to.bottom,
    down: to.top - from.bottom,
    left: from.left - to.right,
    right: to.left - from.right
  })[direction];

/** How far apart the two are across a direction: nothing when one is straight ahead of the other, in the same column for up and down or the same row for left and right. */
const across = (from: Box, to: Box, direction: Direction): number =>
  direction === "up" || direction === "down"
    ? Math.max(0, to.left - from.right, from.left - to.right)
    : Math.max(0, to.top - from.bottom, from.top - to.bottom);

// Boxes that touch or overlap by less than this are beside each other, not ahead: browsers lay things out in parts of a pixel.
const SLACK = 1;
// How much dearer a step across is than one along: something further off but straight ahead is nearer than something close but off to a side.
const ASIDE = 3;

/**
 * Which of `boxes` an arrow goes to from `from`, or -1 when nothing lies that way. Something straight ahead is taken before anything to a side, the nearest first; with nothing straight ahead (below the last full row of a grid, say), the nearest by both measures.
 */
export const nearest = (
  from: Box,
  boxes: readonly Box[],
  direction: Direction
): number => {
  let best = -1;
  let least = Infinity;
  for (const [at, box] of boxes.entries()) {
    const ahead = along(from, box, direction);
    if (ahead > -SLACK) {
      const aside = across(from, box, direction);
      // Anything straight ahead beats everything that is not, however far.
      const cost = aside === 0 ? ahead : 1e6 + ahead + aside * ASIDE;
      if (cost < least) {
        least = cost;
        best = at;
      }
    }
  }
  return best;
};

/** What the arrows move between, inside a group: whatever is marked `data-nav`. */
const STOPS = "[data-nav]";

/** What a stop opened over the page, such as a menu: with the focus in it, the arrows move between what it holds. */
const OPENED = "[popover]";
const HELD = "button, [href]";

/** What a stop opens when it is pressed, where it opens anything. */
const opens = (stop: Element | undefined): HTMLElement | null =>
  stop instanceof HTMLButtonElement &&
  stop.popoverTargetElement instanceof HTMLElement
    ? stop.popoverTargetElement
    : null;

const stopsIn = (group: Element): HTMLElement[] => [
  ...group.querySelectorAll<HTMLElement>(STOPS)
];

/** The stop Tab comes to in a group: where the focus last was in it, or its first. */
export const stopOf = (group: Element | null): HTMLElement | undefined =>
  group?.querySelector<HTMLElement>(`${STOPS}[tabindex="0"]`) ??
  group?.querySelector<HTMLElement>(STOPS) ??
  undefined;

/**
 * Makes a group of the element `ref` names: Tab stops once in it, at the stop the focus last had, and the arrow keys, Home and End move the focus between its stops (`data-nav`).
 * @param edge what to do when an arrow finds nothing that way, such as going on to whatever is beside the group, or loading more of a list.
 */
export const useRoving = (
  ref: React.RefObject<HTMLElement | null>,
  edge?: (direction: Direction) => void
): void => {
  // One stop of the group takes Tab, and the rest do not. After every render, since what is in the group changes with what it shows.
  useEffect(() => {
    const group = ref.current;
    if (!group) {
      return;
    }
    const held = stopOf(group);
    for (const stop of stopsIn(group)) {
      stop.tabIndex = stop === held ? 0 : -1;
    }
  });
  // The stop the focus comes to, by any means, is the one Tab comes back to.
  useEffect(() => {
    const group = ref.current;
    if (!group) {
      return undefined;
    }
    const focused = (event: FocusEvent): void => {
      const stop =
        event.target instanceof Element ? event.target.closest(STOPS) : null;
      if (stop) {
        for (const other of stopsIn(group)) {
          other.tabIndex = other === stop ? 0 : -1;
        }
      }
    };
    group.addEventListener("focusin", focused);
    return (): void => {
      group.removeEventListener("focusin", focused);
    };
  }, [ref]);

  const go = useCallback(
    (to: Direction | "first" | "last"): void => {
      const group = ref.current;
      if (!group) {
        return;
      }
      const inside = document.activeElement?.closest<HTMLElement>(OPENED);
      if (inside && group.contains(inside)) {
        const held = [...inside.querySelectorAll<HTMLElement>(HELD)];
        const here = held.findIndex((one) =>
          one.contains(document.activeElement)
        );
        held[
          {
            first: 0,
            last: held.length - 1,
            up: here - 1,
            left: here - 1,
            down: here + 1,
            right: here + 1
          }[to]
        ]?.focus();
        return;
      }
      const stops = stopsIn(group);
      const at = stops.findIndex((stop) =>
        stop.contains(document.activeElement)
      );
      const next = ((): number => {
        if (to === "first" || at === -1) {
          return 0;
        }
        if (to === "last") {
          return stops.length - 1;
        }
        const boxes = stops.map((stop) => stop.getBoundingClientRect());
        const found = nearest(boxes[at]!, boxes, to);
        // With nothing beside it on its own line, left and right go on to the line before or after, as reading does.
        if (found === -1 && to === "left") {
          return at - 1;
        }
        if (found === -1 && to === "right" && at < stops.length - 1) {
          return at + 1;
        }
        return found;
      })();
      const stop = stops[next];
      if (stop === undefined) {
        if (to !== "first" && to !== "last") {
          edge?.(to);
        }
        return;
      }
      // What the stop left had open goes with the focus: shut behind it, and open again at the stop it comes to, so that reading down a list is one key a row.
      const was = opens(stops[at]);
      const follow = was?.matches(":popover-open") ?? false;
      for (const open of group.querySelectorAll<HTMLElement>(
        `${OPENED}:popover-open`
      )) {
        open.hidePopover();
      }
      stop.focus();
      stop.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (follow) {
        opens(stop)?.showPopover();
      }
    },
    [ref, edge]
  );
  const keys = useMemo(
    () =>
      (
        [
          ["ArrowUp", "up"],
          ["ArrowDown", "down"],
          ["ArrowLeft", "left"],
          ["ArrowRight", "right"],
          ["Home", "first"],
          ["End", "last"]
        ] as const
      ).map(([hotkey, to]) => ({
        hotkey,
        callback: (): void => {
          go(to);
        }
      })),
    [go]
  );
  useHotkeys(keys, { target: ref });
};
