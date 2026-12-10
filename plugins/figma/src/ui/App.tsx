/**
 * The plugin UI: a search field, the family and category filters, the style options, the icon grid and a status bar. Clicking an icon (or Enter on it, or Enter in the search field for the top result) inserts it through the bridge; dragging one onto the canvas inserts it where it lands. Options, filters and recently used icons persist in `figma.clientStorage`.
 */

import {
  type DragEvent,
  type JSX,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { createUiBridge } from "../ipc/channel.ui.js";
import { useSignal } from "../ipc/react.js";
import { eventSignal } from "../ipc/signals.js";
import {
  IconGrid,
  type IconGridHandle,
  type Section
} from "./components/IconGrid.js";
import { OptionsBar } from "./components/OptionsBar.js";
import { ResizeHandle } from "./components/ResizeHandle.js";
import { endDrag } from "./drop.js";
import {
  type Entry,
  entries,
  entriesById,
  familyCategories,
  familyLabels
} from "./icons/catalog.js";
import { render, toInsertRequest, toSvg } from "./icons/render.js";
import { createSearch } from "./icons/search.js";
import {
  addRecent,
  defaultSettings,
  type FamilyFilter,
  readSettings,
  type Settings,
  settingsKey
} from "./settings.js";
import "./App.css";

// One bridge for the app's lifetime, created at module scope so the signal below is stable across renders.
const bridge = createUiBridge();
const selectionCount = eventSignal(
  bridge,
  "selectionChanged",
  (payload) => payload.count,
  0
);
const search = createSearch(entries);

const families: readonly FamilyFilter[] = ["all", "keyrune", "mana"];
const familyNames = { all: "All", ...familyLabels } as const;

/** What the grid shows: ranked results while searching, otherwise recently used icons and then every category. */
const sectionsFor = (
  query: string,
  { family, category, recents }: Settings
): Section[] => {
  const visible = (entry: Entry): boolean =>
    (family === "all" || entry.family === family) &&
    (category === "" || `${entry.family}:${entry.category}` === category);
  if (query.trim()) {
    return [
      {
        key: "results",
        label: "Results",
        entries: search(query, visible)
      }
    ];
  }
  const sections: Section[] = [];
  if (category === "") {
    sections.push({
      key: "recent",
      label: "Recently used",
      entries: recents.flatMap((id) => {
        const entry = entriesById.get(id);
        return entry && visible(entry) ? [entry] : [];
      })
    });
  }
  const byCategory = new Map<string, Entry[]>();
  for (const entry of entries.filter(visible)) {
    const key = `${entry.family}:${entry.category}`;
    byCategory.set(key, [...(byCategory.get(key) ?? []), entry]);
  }
  for (const [key, list] of byCategory) {
    const [first] = list;
    sections.push({
      key,
      label:
        family === "all" && first
          ? `${familyLabels[first.family]} · ${first.category}`
          : (first?.category ?? key),
      entries: list
    });
  }
  return sections;
};

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const App = (): JSX.Element => {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<Entry>();
  const [status, setStatus] = useState("");
  const loaded = useRef(false);
  const searchField = useRef<HTMLInputElement>(null);
  const grid = useRef<IconGridHandle>(null);
  const selected = useSignal(selectionCount);
  const { family, category, options } = settings;

  // Restore the last session's settings, then persist every change (not before: that would overwrite them with the defaults).
  useEffect(() => {
    const restore = async (): Promise<void> => {
      try {
        const stored = await bridge.call("load", { key: settingsKey });
        if (stored !== undefined) setSettings(readSettings(stored));
      } catch {
        // Nothing to restore: start from the defaults.
      } finally {
        loaded.current = true;
      }
    };
    void restore();
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const save = async (): Promise<void> => {
      try {
        await bridge.call("store", { key: settingsKey, value: settings });
      } catch {
        // Not remembering an option is no reason to interrupt the user.
      }
    };
    void save();
  }, [settings]);

  useEffect(() => {
    if (!status) return undefined;
    const timer = setTimeout(() => setStatus(""), 4000);
    return (): void => clearTimeout(timer);
  }, [status]);

  const update = (patch: Partial<Settings>): void =>
    setSettings((current) => ({ ...current, ...patch }));

  const sections = useMemo(
    () => sectionsFor(query, settings),
    [query, settings]
  );

  // Previews follow the options but keep the plugin's text colour for the base colour, so they read in both themes.
  const preview = useMemo(() => {
    const cache = new Map<string, string>();
    return (entry: Entry): string => {
      let svg = cache.get(entry.id);
      if (svg === undefined) {
        svg = toSvg(render(entry, options, "currentColor"));
        cache.set(entry.id, svg);
      }
      return svg;
    };
  }, [options]);

  const remember = (entry: Entry): void =>
    setSettings((current) => ({
      ...current,
      recents: addRecent(current.recents, entry.id)
    }));

  const insert = async (entry: Entry): Promise<void> => {
    try {
      const { name } = await bridge.call(
        "insertIcon",
        toInsertRequest(entry, options)
      );
      remember(entry);
      setStatus(`Inserted ${name}`);
    } catch (error) {
      setStatus(`Could not insert ${entry.name}: ${message(error)}`);
    }
  };

  const dragOut = (entry: Entry, event: DragEvent): void => {
    try {
      const where = endDrag(event, toInsertRequest(entry, options));
      if (where === "canvas") remember(entry);
      // The browser did not say where the drag ended: insert it as a click would, rather than drop it somewhere arbitrary or nowhere.
      else if (where === "unknown") void insert(entry);
    } catch (error) {
      setStatus(`Could not insert ${entry.name}: ${message(error)}`);
    }
  };

  const total = sections.reduce(
    (sum, { key, entries: list }) => sum + (key === "recent" ? 0 : list.length),
    0
  );
  const where =
    selected > 0 ? "next to the selection" : "at the centre of the view";

  return (
    <main className="app">
      <header className="toolbar">
        <input
          ref={searchField}
          className="toolbar__search"
          type="search"
          // The plugin opens to search, as Phosphor's does.
          // oxlint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          aria-label="Search icons"
          placeholder={`Search ${entries.length} icons by name, code or category`}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              grid.current?.focus();
            } else if (event.key === "Enter" && query.trim()) {
              // The fastest path: type a code, press Enter.
              const top = sections[0]?.entries[0];
              if (top) void insert(top);
            }
          }}
        />
        <div className="toolbar__row">
          <div className="segmented" role="radiogroup" aria-label="Family">
            {families.map((value) => (
              <label key={value} className="segmented__option">
                <input
                  type="radio"
                  name="family"
                  value={value}
                  checked={family === value}
                  onChange={() =>
                    update({
                      family: value,
                      category:
                        value === "all" || category.startsWith(`${value}:`)
                          ? category
                          : ""
                    })
                  }
                />
                {familyNames[value]}
              </label>
            ))}
          </div>
          <select
            className="toolbar__category"
            aria-label="Category"
            value={category}
            onChange={(event) =>
              update({ category: event.currentTarget.value })
            }
          >
            <option value="">All categories</option>
            {(["keyrune", "mana"] as const)
              .filter((name) => family === "all" || family === name)
              .map((name) => (
                <optgroup key={name} label={familyLabels[name]}>
                  {familyCategories[name].map((value) => (
                    <option key={value} value={`${name}:${value}`}>
                      {value}
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
        </div>
        <OptionsBar
          family={family}
          options={options}
          onChange={(next) => update({ options: next })}
        />
      </header>
      <IconGrid
        ref={grid}
        sections={sections}
        view={`${query.trim()}|${family}|${category}`}
        preview={preview}
        onInsert={(entry) => void insert(entry)}
        onDragOut={dragOut}
        onActive={setActive}
        onExit={() => searchField.current?.focus()}
        emptyMessage={
          query
            ? `No icons match “${query.trim()}”.`
            : "No icons in this category."
        }
      />
      <footer className="status">
        <p className="status__detail">
          {active ? (
            <>
              <strong>{active.name}</strong> {active.code.toUpperCase()} ·{" "}
              {familyLabels[active.family]} · {active.category}
              {active.aliases.length > 0
                ? ` · also ${active.aliases.map((code) => code.toUpperCase()).join(", ")}`
                : ""}
            </>
          ) : query.trim() ? (
            `${total} ${total === 1 ? "icon" : "icons"}`
          ) : (
            `Click or press Enter to insert ${where}; drag onto the canvas to place it there.`
          )}
        </p>
        <p className="status__live" role="status" aria-live="polite">
          {status}
        </p>
      </footer>
      <ResizeHandle onResize={(size) => void bridge.call("resize", size)} />
    </main>
  );
};
