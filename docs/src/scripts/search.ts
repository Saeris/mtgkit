// The site search. The index (src/pages/search-index.json.ts) and MiniSearch load on the first focus of the field, or straight away on an icon browser page whose URL carries `?q=`. Tokenizer, options and the AND-then-OR search come from @mtgkit/icon-search, which the Figma plugin shares.
//
// Two modes, one field:
// - On an icon browser page (it has a [data-sheet]), the results filter the sheet in place: this module sends them as a `mtgkit:results` event and the browser script shows, hides and orders the icons. ArrowDown moves focus into the sheet, Enter opens the first result.
// - Elsewhere the field is a combobox: a listbox of the best results under it, open only while the field has focus; arrow keys move through them with focus kept in the field, Enter opens one, Escape or leaving the field closes it.
// Either way `?q=` follows the field, Ctrl/Cmd+K and `/` focus it.
import {
  indexOptions,
  isGuide,
  isIcon,
  runSearch,
  type SearchDoc,
  type SearchHit
} from "@mtgkit/icon-search";
import type MiniSearchType from "minisearch";

export interface ResultsDetail {
  readonly query: string;
  /** Matching icon ids, best first; null when the query is empty. */
  readonly ids: readonly string[] | null;
  /** When no icon matches: the guides that do, best first. */
  readonly guides?: ReadonlyArray<{ name: string; url: string }> | undefined;
}

// The events this module sends to the icon browser (src/scripts/browser.ts).
declare global {
  interface DocumentEventMap {
    "mtgkit:results": CustomEvent<ResultsDetail>;
    "mtgkit:search-failed": CustomEvent<{ query: string }>;
    "mtgkit:enter-sheet": CustomEvent<{ open: boolean }>;
  }
}

const root = document.querySelector<HTMLElement>("[data-search]");
const input = root?.querySelector<HTMLInputElement>("input[type=search]");
const listbox = root?.querySelector<HTMLUListElement>("[role=listbox]");
const status = root?.querySelector<HTMLElement>("[role=status]");
const failure = root?.querySelector<HTMLElement>("[data-search-failed]");
const filtering = document.querySelector("[data-sheet]") !== null;

let index: Promise<MiniSearchType<SearchDoc>> | undefined;

const buildIndex = async (): Promise<MiniSearchType<SearchDoc>> => {
  try {
    const [{ default: MiniSearch }, response] = await Promise.all([
      import("minisearch"),
      fetch("/search-index.json")
    ]);
    if (!response.ok) {
      throw new Error(`The search index did not load (${response.status}).`);
    }
    const docs: unknown = await response.json();
    if (!Array.isArray(docs)) {
      throw new TypeError("The search index is not a list.");
    }
    const search = new MiniSearch<SearchDoc>(indexOptions);
    search.addAll(docs);
    return search;
  } catch (error) {
    // Forget the failure, so the next search tries again.
    index = undefined;
    throw error;
  }
};

const loadIndex = async (): Promise<MiniSearchType<SearchDoc>> => {
  index ??= buildIndex();
  return index;
};

const syncUrl = (query: string): void => {
  const url = new URL(location.href);
  if (query) url.searchParams.set("q", query);
  else url.searchParams.delete("q");
  history.replaceState(history.state, "", url);
};

// ── Combobox (pages without a sheet) ────────────────────────────────────

let options: HTMLLIElement[] = [];
let active = -1;
/** The query the listbox shows results for. */
let rendered: string | undefined;

const svgNs = "http://www.w3.org/2000/svg";

const iconFor = (result: SearchHit): Element => {
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("aria-hidden", "true");
  if (result.type === "guide") {
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "guide-icon");
    const path = document.createElementNS(svgNs, "path");
    path.setAttribute(
      "d",
      "M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM4 21.5A2.5 2.5 0 0 0 6.5 24H20"
    );
    svg.append(path);
    return svg;
  }
  const prefix = result.family === "keyrune" ? "ss" : "ms";
  svg.setAttribute("class", `${prefix} ${prefix}-${result.code ?? ""}`);
  svg.setAttribute("viewBox", result.viewBox ?? "0 0 1024 1024");
  svg.setAttribute("height", "1em");
  const use = document.createElementNS(svgNs, "use");
  use.setAttribute(
    "href",
    `/${result.family ?? ""}.svg#${prefix}-${result.icon ?? ""}`
  );
  svg.append(use);
  return svg;
};

const setOpen = (open: boolean): void => {
  if (!listbox || !input) return;
  listbox.hidden = !open;
  input.setAttribute("aria-expanded", String(open));
  if (!open) {
    input.removeAttribute("aria-activedescendant");
    active = -1;
  }
};

const highlight = (next: number): void => {
  if (!input) return;
  for (const [i, option] of options.entries()) {
    option.setAttribute("aria-selected", String(i === next));
  }
  active = next;
  const option = next >= 0 ? options.at(next) : undefined;
  if (option) {
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  } else input.removeAttribute("aria-activedescendant");
};

const render = (query: string, results: SearchHit[]): void => {
  if (!listbox || !input || !status) return;
  rendered = query;
  const top = results.slice(0, 8);
  options = top.map((result, i) => {
    const option = document.createElement("li");
    option.id = `search-option-${i}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.dataset["href"] = result.url ?? "/";
    const label = document.createElement("span");
    label.className = "option-name";
    label.textContent = result.name ?? "";
    const meta = document.createElement("span");
    meta.className = "option-meta";
    meta.textContent =
      result.type === "guide"
        ? "Guide"
        : `${result.family === "keyrune" ? "Keyrune" : "Mana"} · ${result.code ?? ""}`;
    option.append(iconFor(result), label, meta);
    return option;
  });
  if (results.length > top.length) {
    const more = document.createElement("li");
    more.id = `search-option-${top.length}`;
    more.setAttribute("role", "option");
    more.setAttribute("aria-selected", "false");
    more.dataset["href"] = `/icons/?q=${encodeURIComponent(query)}`;
    more.className = "option-more";
    more.textContent = `See all ${results.length} results in the icon browser`;
    options.push(more);
  }
  listbox.replaceChildren(...options);
  if (query && results.length === 0) {
    const empty = document.createElement("li");
    empty.className = "option-empty";
    empty.textContent = `Nothing matches “${query}”.`;
    listbox.replaceChildren(empty);
  }
  // Results arrive after a debounce and a lazy load; they only open the list if the field still has focus.
  const open = query.length > 0 && document.activeElement === input;
  setOpen(open);
  highlight(-1);
  status.textContent = open
    ? results.length === 0
      ? `No results for ${query}`
      : `${results.length} result${results.length === 1 ? "" : "s"}`
    : "";
};

// ── Shared ──────────────────────────────────────────────────────────────

let latest = 0;

const dispatch = (detail: ResultsDetail): void => {
  document.dispatchEvent(new CustomEvent("mtgkit:results", { detail }));
};

const showFailure = (query: string | undefined): void => {
  if (failure) failure.hidden = query === undefined || filtering;
  if (query !== undefined && filtering) {
    document.dispatchEvent(
      new CustomEvent("mtgkit:search-failed", { detail: { query } })
    );
  }
};

const update = async (query: string): Promise<void> => {
  const ticket = ++latest;
  syncUrl(query);
  if (!query) {
    showFailure(undefined);
    if (filtering) dispatch({ query, ids: null });
    else render(query, []);
    return;
  }
  let search: MiniSearchType<SearchDoc>;
  try {
    search = await loadIndex();
  } catch {
    if (ticket !== latest) return;
    if (!filtering) setOpen(false);
    showFailure(query);
    if (status) status.textContent = "Search could not load.";
    return;
  }
  // A slower search for an older query must not overwrite a newer one.
  if (ticket !== latest) return;
  showFailure(undefined);
  if (!filtering) {
    render(query, runSearch(search, query));
    return;
  }
  // The sheet shows icons only, so the AND-or-OR decision is made on icons: guide hits must not keep the fallback from running.
  const icons = runSearch(search, query, isIcon);
  dispatch({
    query,
    ids: icons.map((result) => String(result.id)),
    guides:
      icons.length === 0
        ? runSearch(search, query, isGuide)
            .slice(0, 3)
            .map((result) => ({
              name: result.name ?? "",
              url: result.url ?? "/guides/"
            }))
        : undefined
  });
};

const debounce = <A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number
): ((...args: A) => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
};

if (root && input) {
  root.dataset["ready"] = "";
  // Only what works with script is shown: the `/` hint, and on pages without a sheet the combobox semantics (without script, or on a sheet page, there is no listbox to point at).
  root.querySelector("kbd")?.removeAttribute("hidden");
  input.setAttribute("aria-keyshortcuts", "Control+K Meta+K /");
  if (!filtering && listbox) {
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", listbox.id);
  }

  const onInput = debounce(() => void update(input.value.trim()), 80);

  // Warm the index on first focus; a failure here is reported by the search that needs it.
  const prefetch = async (): Promise<void> => {
    try {
      await loadIndex();
    } catch {
      // Reported on the next search.
    }
  };
  input.addEventListener("focus", () => void prefetch(), { once: true });
  input.addEventListener("input", onInput);

  // Enter never submits: the form exists so the field works without JavaScript (it then goes to the icon browser with ?q=).
  root.querySelector("form")?.addEventListener("submit", (event) => {
    event.preventDefault();
  });

  failure
    ?.querySelector("[data-retry-search]")
    ?.addEventListener("click", () => {
      input.focus();
      void update(input.value.trim());
    });

  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (filtering) {
      if (event.key === "ArrowDown" || event.key === "Enter") {
        event.preventDefault();
        document.dispatchEvent(
          new CustomEvent("mtgkit:enter-sheet", {
            detail: { open: event.key === "Enter" }
          })
        );
      } else if (event.key === "Escape" && input.value) {
        event.preventDefault();
        input.value = "";
        void update("");
      }
      return;
    }
    const count = options.length;
    if (event.key === "ArrowDown" && count > 0) {
      event.preventDefault();
      if (listbox?.hidden && input.value) setOpen(true);
      highlight((active + 1) % count);
    } else if (event.key === "ArrowUp" && count > 0) {
      event.preventDefault();
      highlight(active <= 0 ? count - 1 : active - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = options.at(Math.max(active, 0));
      if (option?.dataset["href"]) location.assign(option.dataset["href"]);
      else if (input.value) {
        location.assign(`/icons/?q=${encodeURIComponent(input.value)}`);
      }
    } else if (event.key === "Escape") {
      if (!listbox?.hidden) {
        event.preventDefault();
        setOpen(false);
      } else if (input.value) {
        event.preventDefault();
        input.value = "";
        void update("");
      }
    }
  });

  listbox?.addEventListener("pointerdown", (event) => {
    // Keep focus in the field; the click below navigates.
    event.preventDefault();
  });
  listbox?.addEventListener("click", (event) => {
    const option =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[role=option]")
        : null;
    if (option?.dataset["href"]) location.assign(option.dataset["href"]);
  });
  // Leaving the field (a click elsewhere, Tab) closes the list.
  input.addEventListener("blur", () => {
    if (!filtering) setOpen(false);
  });
  input.addEventListener("focus", () => {
    if (filtering || !input.value) return;
    // A query that came with the URL is searched the first time the field is focused, not on load: an open list nobody asked for covers the page.
    if (rendered !== input.value.trim()) void update(input.value.trim());
    else if (options.length > 0) setOpen(true);
  });

  // Ctrl/Cmd+K anywhere; `/` when not typing somewhere else.
  document.addEventListener("keydown", (event) => {
    const typing =
      event.target instanceof Element &&
      event.target.matches(":read-write, select");
    const shortcut =
      (event.key.toLowerCase() === "k" &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey) ||
      (event.key === "/" &&
        !typing &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey);
    if (!shortcut) return;
    event.preventDefault();
    input.focus();
    input.select();
  });

  // The field shows the URL's query everywhere; only the sheet acts on it at once.
  const initial = new URL(location.href).searchParams.get("q")?.trim();
  if (initial) {
    input.value = initial;
    if (filtering) void update(initial);
  }
}
