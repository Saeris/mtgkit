/**
 * The icon grid: sections (recently used, then categories, or one list of search results), virtualised by row so ~1,000 icons stay smooth. One cell at a time is in the tab order (a roving tab index); the arrow keys, Home, End, Page Up and Page Down move between cells, Enter or Space inserts, Escape returns to the search field. Every cell can also be clicked or dragged onto the canvas.
 *
 * To assistive technology it is a listbox of options grouped by section, not an ARIA grid: Home and End go to the first and last icon as in a listbox, the sections are groups rather than column headers, and the column count is only a layout. Each option carries its position in its section, since only the rendered rows are in the DOM.
 */

import { useVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import {
  type DragEvent,
  type JSX,
  type KeyboardEvent,
  type Ref,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { startDrag } from "../drop.js";
import type { Entry } from "../icons/catalog.js";
import "./IconGrid.css";

export interface Section {
  key: string;
  label: string;
  entries: readonly Entry[];
}

export interface IconGridHandle {
  /** Moves focus to the first cell. */
  focus: () => void;
}

interface IconGridProps {
  sections: readonly Section[];
  /** Preview markup for an entry with the current options. */
  preview: (entry: Entry) => string;
  onInsert: (entry: Entry) => void;
  onDragOut: (entry: Entry, event: DragEvent) => void;
  /** The entry under the pointer or holding focus, for the status bar. */
  onActive: (entry: Entry | undefined) => void;
  /** Escape from the grid. */
  onExit: () => void;
  emptyMessage: string;
  /** Identifies what the grid shows (the query and filters): when it changes the grid returns to the top. Inserting an icon or changing an option does not. */
  view: string;
  ref?: Ref<IconGridHandle>;
}

type Row =
  | { kind: "header"; key: string; section: Section }
  | {
      kind: "icons";
      key: string;
      section: Section;
      /** The index of the row's first entry among all cells. */
      start: number;
      /** The index of the row's first entry in its section. */
      offset: number;
      entries: readonly Entry[];
    };

const cellSize = 44;
const headerSize = 28;
const padding = 8;
const pageRows = 5;

export const IconGrid = ({
  sections,
  preview,
  onInsert,
  onDragOut,
  onActive,
  onExit,
  emptyMessage,
  view,
  ref
}: IconGridProps): JSX.Element => {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(0);
  const focusFrame = useRef(0);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([observed]) =>
      setWidth(observed?.contentRect.width ?? 0)
    );
    observer.observe(element);
    return (): void => observer.disconnect();
  }, []);

  const columns = Math.max(1, Math.floor((width - padding * 2) / cellSize));

  const { rows, cells, rowOfCell } = useMemo(() => {
    const built: Row[] = [];
    const flat: Entry[] = [];
    const rowIndex: number[] = [];
    for (const section of sections) {
      if (section.entries.length === 0) continue;
      built.push({ kind: "header", key: `h:${section.key}`, section });
      for (let at = 0; at < section.entries.length; at += columns) {
        const chunk = section.entries.slice(at, at + columns);
        rowIndex.push(...chunk.map(() => built.length));
        built.push({
          kind: "icons",
          key: `r:${section.key}:${at}`,
          section,
          start: flat.length,
          offset: at,
          entries: chunk
        });
        flat.push(...chunk);
      }
    }
    return { rows: built, cells: flat, rowOfCell: rowIndex };
  }, [sections, columns]);

  // A new query or filter starts from the top.
  useEffect(() => {
    setActive(0);
    scroller.current?.scrollTo({ top: 0 });
  }, [view]);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: (index) =>
      rows[index]?.kind === "header" ? headerSize : cellSize,
    overscan: 4,
    paddingStart: padding,
    paddingEnd: padding
  });

  // A keyboard move can land on a row that is not rendered yet: scroll to it, then focus the cell once the virtualiser has rendered it.
  const moveTo = (index: number): void => {
    const target = Math.min(Math.max(index, 0), cells.length - 1);
    if (target < 0) return;
    setActive(target);
    virtualizer.scrollToIndex(rowOfCell[target] ?? 0, { align: "auto" });
    cancelAnimationFrame(focusFrame.current);
    let tries = 0;
    const attempt = (): void => {
      const cell = scroller.current?.querySelector<HTMLElement>(
        `[data-index="${target}"]`
      );
      if (cell) cell.focus({ preventScroll: true });
      else if (tries++ < 10) {
        focusFrame.current = requestAnimationFrame(attempt);
      }
    };
    attempt();
  };

  useImperativeHandle(ref, (): IconGridHandle => ({
    focus: (): void => moveTo(0)
  }));

  /** The cell `steps` icon rows away from `from`, in the same column where that row is long enough. */
  const verticalMove = (from: number, steps: number): number => {
    let rowIndex = rowOfCell[from] ?? 0;
    const current = rows[rowIndex];
    const column = current?.kind === "icons" ? from - current.start : 0;
    let remaining = Math.abs(steps);
    let landed = current;
    while (remaining > 0) {
      rowIndex += Math.sign(steps);
      const row = rows[rowIndex];
      if (!row) break;
      if (row.kind === "icons") {
        landed = row;
        remaining--;
      }
    }
    return landed?.kind === "icons"
      ? landed.start + Math.min(column, landed.entries.length - 1)
      : from;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    // Start from the focused cell: inserting an icon adds it to the recently used row, which shifts every index after it.
    const { index } =
      event.target instanceof HTMLElement ? event.target.dataset : {};
    const from = index === undefined ? active : Number(index);
    const moves: Record<string, () => number> = {
      ArrowRight: () => from + 1,
      ArrowLeft: () => from - 1,
      ArrowDown: () => verticalMove(from, 1),
      ArrowUp: () => verticalMove(from, -1),
      PageDown: () => verticalMove(from, pageRows),
      PageUp: () => verticalMove(from, -pageRows),
      Home: () => 0,
      End: () => cells.length - 1
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      moveTo(move());
    } else if (event.key === "Escape") {
      event.preventDefault();
      onExit();
    }
  };

  const items = virtualizer.getVirtualItems();

  // Exactly one rendered cell is tabbable, or Tab would skip the grid: the active one while its row is rendered (so it is restored when it scrolls back in), otherwise the first visible one.
  const offset = virtualizer.scrollOffset ?? 0;
  const iconRows = items.filter((item) => rows[item.index]?.kind === "icons");
  const firstVisible =
    iconRows.find((item) => item.start >= offset) ?? iconRows[0];
  const firstVisibleRow = firstVisible ? rows[firstVisible.index] : undefined;
  const tabbable = items.some((item) => item.index === rowOfCell[active])
    ? active
    : firstVisibleRow?.kind === "icons"
      ? firstVisibleRow.start
      : active;

  // Rendered rows grouped by section, so each section is one labelled group.
  const groups: Array<{ section: Section; items: VirtualItem[] }> = [];
  for (const item of items) {
    const row = rows[item.index];
    if (!row) continue;
    const last = groups.at(-1);
    if (last?.section === row.section) last.items.push(item);
    else groups.push({ section: row.section, items: [item] });
  }

  // One scroller element whatever the results, so its size stays observed.
  const empty = cells.length === 0;
  return (
    <div
      ref={scroller}
      className={empty ? "grid grid--empty" : "grid"}
      role={empty ? "status" : "listbox"}
      aria-label={empty ? undefined : "Icons"}
      onKeyDown={onKeyDown}
      onMouseLeave={() => onActive(undefined)}
    >
      {empty ? (
        emptyMessage
      ) : (
        <div
          className="grid__canvas"
          style={{ height: virtualizer.getTotalSize() }}
        >
          {groups.map(({ section, items: groupItems }) => (
            <div key={section.key} role="group" aria-label={section.label}>
              {groupItems.map((item) => {
                const row = rows[item.index];
                if (!row) return null;
                return (
                  <div
                    key={row.key}
                    role="none"
                    className={`grid__row grid__row--${row.kind}`}
                    style={{
                      height: item.size,
                      transform: `translateY(${item.start}px)`
                    }}
                  >
                    {row.kind === "header" ? (
                      // The group's label already says this.
                      <div className="grid__header" aria-hidden="true">
                        {section.label}
                        <span className="grid__count">
                          {section.entries.length}
                        </span>
                      </div>
                    ) : (
                      row.entries.map((entry, i) => {
                        const index = row.start + i;
                        return (
                          <div
                            role="none"
                            key={entry.id}
                            className="grid__cell"
                          >
                            <button
                              type="button"
                              role="option"
                              aria-selected={index === active}
                              aria-posinset={row.offset + i + 1}
                              aria-setsize={section.entries.length}
                              className="grid__icon"
                              data-index={index}
                              tabIndex={index === tabbable ? 0 : -1}
                              aria-label={`${entry.name} (${entry.code.toUpperCase()})`}
                              title={`${entry.name} · ${entry.code.toUpperCase()}`}
                              draggable
                              onClick={() => {
                                setActive(index);
                                onInsert(entry);
                              }}
                              onFocus={() => {
                                setActive(index);
                                onActive(entry);
                              }}
                              onMouseEnter={() => onActive(entry)}
                              onDragStart={(event) =>
                                startDrag(event.dataTransfer, entry.name)
                              }
                              onDragEnd={(event) => onDragOut(entry, event)}
                              // The preview is markup this plugin generates from the cores' path data, never user input.
                              // oxlint-disable-next-line react/no-danger
                              dangerouslySetInnerHTML={{
                                __html: preview(entry)
                              }}
                            />
                          </div>
                        );
                      })
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
