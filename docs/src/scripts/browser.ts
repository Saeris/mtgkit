// The icon browser's behaviour on top of the static sheet (IconBrowser.astro):
// - URL state: every toolbar control and the selected icon live in the query string, so any view can be shared.
// - Search: applies the results search.ts sends, moving matching icons into one list in rank order (so reading, tab and visual order agree) and back again.
// - Order: newest first moves the set symbols into one list by release date the same way, undated ones last; search results keep their rank order.
// - Details: selecting an icon opens the panel under its row, filled from the icon's cell; Escape or the close button returns focus to the icon.
// - Keyboard: the sheet is one tab stop; arrow keys move by visual position, Home and End to the ends.
// Restyling icons is not here: the toolbar's inputs do that through CSS.
import type { ResultsDetail } from "./search";
import { describeExport, enhance } from "./details";
import {
  classesFor,
  formats,
  snippets,
  type Family,
  type Style
} from "../lib/snippets";

const toolbarKeys = [
  "rarity",
  "gradient",
  "foil",
  "cost",
  "shadow",
  "size",
  "ink",
  "paper",
  "sort",
  "category"
] as const;
type ToolbarKey = (typeof toolbarKeys)[number];
const defaults: Partial<Record<ToolbarKey, string>> = { size: "m" };
const formatKey = "mtgkit:snippet-format";
const itemSelector = "li[data-id] > a";

const isFamily = (value: string): value is Family =>
  value === "keyrune" || value === "mana";

const itemOf = (cell: Element): HTMLAnchorElement | null =>
  cell.querySelector<HTMLAnchorElement>("a");

const isVisible = (cell: HTMLElement): boolean =>
  !cell.hidden && cell.checkVisibility();

/** `family:code` split into its parts. */
const parseId = (id: string): { family: Family; code: string } => {
  const colon = id.indexOf(":");
  const family = id.slice(0, colon);
  return {
    family: isFamily(family) ? family : "keyrune",
    code: id.slice(colon + 1)
  };
};

/** Canonical markup (renderToString's attribute order: class first) of a cell's drawing, with `classes` in place of its own. */
const markupOf = (svg: SVGSVGElement, classes: string): string => {
  // data-variant is the sheet's; data-astro-* are dev-server annotations.
  const attributes = [...svg.attributes]
    .filter(
      ({ name }) =>
        name !== "class" &&
        name !== "data-variant" &&
        !name.startsWith("data-astro-")
    )
    .map(({ name, value }) => ` ${name}="${value}"`)
    .join("");
  return `<svg class="${classes}"${attributes}>${svg.innerHTML}</svg>`;
};

/** The nearest item in the next row up or down: the row is the first one past this item's edge, the item the one whose centre is closest. */
const vertical = (
  items: HTMLAnchorElement[],
  from: number,
  step: 1 | -1
): HTMLAnchorElement | undefined => {
  if (from < 0) return undefined;
  const origin = items[from].getBoundingClientRect();
  const centre = origin.left + origin.width / 2;
  let rowEdge: number | undefined;
  let best: HTMLAnchorElement | undefined;
  let bestDistance = Infinity;
  for (let i = from + step; i >= 0 && i < items.length; i += step) {
    const item = items[i];
    const rect = item.getBoundingClientRect();
    const past =
      step === 1
        ? rect.top >= origin.bottom - 2
        : rect.bottom <= origin.top + 2;
    if (!past) continue;
    const edge = step === 1 ? rect.top : rect.bottom;
    rowEdge ??= edge;
    if (Math.abs(edge - rowEdge) > 2) break;
    const distance = Math.abs(rect.left + rect.width / 2 - centre);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = item;
    }
  }
  return best;
};

/** Runs the search field's query again, or with `value` in its place. */
const searchAgain = (value?: string): void => {
  const input = document.querySelector<HTMLInputElement>(
    "[data-search] input[type=search]"
  );
  if (!input) return;
  if (value !== undefined) input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
};

const browser = document.querySelector<HTMLElement>("[data-browser]");
const form = browser?.querySelector<HTMLFormElement>("[data-toolbar]");
const sheet = browser?.querySelector<HTMLElement>("[data-sheet]");
const panel = browser
  ?.querySelector<HTMLTemplateElement>("[data-details-template]")
  ?.content.firstElementChild?.cloneNode(true);
const details =
  panel instanceof HTMLLIElement
    ? panel.querySelector<HTMLElement>("[data-details]")
    : null;

if (browser && form && sheet && panel instanceof HTMLLIElement && details) {
  const results = sheet.querySelector<HTMLUListElement>("[data-results]")!;
  const empty = sheet.querySelector<HTMLElement>("[data-empty]")!;
  const failedNotice = sheet.querySelector<HTMLElement>("[data-search-failed]");
  const announcer = browser.querySelector<HTMLElement>("[data-announce]")!;
  const count = form.querySelector<HTMLOutputElement>("[data-count]");
  const families = sheet.querySelectorAll<HTMLElement>("section[data-family]");
  const shownFamilies = (browser.dataset["families"] ?? "")
    .split(" ")
    .filter(isFamily);
  const singleFamily =
    shownFamilies.length === 1 ? shownFamilies[0] : undefined;

  const cells = [...sheet.querySelectorAll<HTMLLIElement>("li[data-id]")];
  const byId = new Map(cells.map((cell) => [cell.dataset["id"] ?? "", cell]));
  const home = new Map(cells.map((cell) => [cell, cell.parentElement!]));
  const categoryNames = new Map(
    [...sheet.querySelectorAll<HTMLElement>("section[data-cat]")].map(
      (section) => [
        section.dataset["cat"] ?? "",
        section.querySelector("h3")?.firstChild?.textContent?.trim() ?? ""
      ]
    )
  );
  const total = cells.length;
  const newest = sheet.querySelector<HTMLUListElement>("[data-newest]");
  // A stable sort, and an undated cell's "" sorts last: undated set symbols keep their sheet order at the end.
  const byRelease = cells
    .filter((cell) => cell.dataset["id"]?.startsWith("keyrune:"))
    .toSorted((a, b) =>
      (b.dataset["released"] ?? "").localeCompare(a.dataset["released"] ?? "")
    );
  const keyruneCategories = sheet.querySelectorAll<HTMLElement>(
    'section[data-family="keyrune"] section[data-cat]'
  );
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const colorInput = form.querySelector<HTMLInputElement>("input[type=color]");

  let current: HTMLLIElement | undefined;
  let roving: HTMLAnchorElement | null = null;
  let searching = false;
  let matched: HTMLLIElement[] = [];
  let announceTimer: ReturnType<typeof setTimeout> | undefined;

  // ── Toolbar state ↔ URL ───────────────────────────────────────────────

  const setCustomInk = (color: string | undefined): void => {
    if (color) {
      browser.style.setProperty("--ink-custom", color);
      browser.dataset["customInk"] = "";
      for (const radio of form.querySelectorAll<HTMLInputElement>(
        "input[name=ink]"
      )) {
        radio.checked = false;
      }
      if (colorInput) colorInput.value = color;
    } else {
      browser.style.removeProperty("--ink-custom");
      delete browser.dataset["customInk"];
    }
  };

  const valueOf = (name: ToolbarKey): string => {
    if (name === "ink" && "customInk" in browser.dataset) {
      return colorInput?.value ?? "";
    }
    const control = form.elements.namedItem(name);
    if (control instanceof RadioNodeList) return control.value;
    if (control instanceof HTMLInputElement && control.type === "checkbox") {
      return control.checked ? "1" : "";
    }
    if (
      control instanceof HTMLSelectElement ||
      control instanceof HTMLInputElement
    ) {
      return control.value;
    }
    return "";
  };

  const setValue = (name: ToolbarKey, value: string): void => {
    if (name === "ink" && value.startsWith("#")) {
      setCustomInk(value);
      return;
    }
    const control = form.elements.namedItem(name);
    if (control instanceof RadioNodeList) {
      for (const radio of control) {
        if (radio instanceof HTMLInputElement) {
          radio.checked = radio.value === value;
        }
      }
    } else if (
      control instanceof HTMLInputElement &&
      control.type === "checkbox"
    ) {
      control.checked = value === "1";
    } else if (control instanceof HTMLSelectElement) {
      control.value = value;
      if (control.value !== value) control.value = "";
    }
  };

  const writeUrl = (push = false, icon?: string | null): void => {
    const url = new URL(location.href);
    for (const key of toolbarKeys) {
      const value = valueOf(key);
      if (value && value !== defaults[key]) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (icon !== undefined) {
      if (icon) url.searchParams.set("icon", icon);
      else url.searchParams.delete("icon");
    }
    // A colon is fine in a query and reads better than %3A in `?icon=mana:w`.
    url.search = url.search.replaceAll("%3A", ":");
    if (url.href === location.href) return;
    if (push) history.pushState(null, "", url);
    else history.replaceState(history.state, "", url);
  };

  const readUrl = (): void => {
    const params = new URL(location.href).searchParams;
    for (const key of toolbarKeys) {
      setValue(key, params.get(key) ?? defaults[key] ?? "");
    }
    if (!params.get("ink")?.startsWith("#")) setCustomInk(undefined);
  };

  const style = (family: Family): Style => {
    const rarity = valueOf("rarity") || undefined;
    const foil = valueOf("foil") === "1";
    const inkName = valueOf("ink");
    const color = inkName.startsWith("#")
      ? inkName
      : form.querySelector<HTMLInputElement>(
          `input[name=ink][value="${inkName}"]`
        )?.dataset["color"];
    return {
      rarity,
      gradient: valueOf("gradient") === "1",
      foil,
      cost: valueOf("cost") === "1",
      shadow: valueOf("shadow") === "1",
      // A rarity sets the colour of a set symbol, and wins over the ink in the sheet; the snippet says the same.
      color:
        family === "keyrune" && (rarity !== undefined || foil)
          ? undefined
          : color
    };
  };

  // ── Details panel ─────────────────────────────────────────────────────

  const field = (name: string): HTMLElement | null =>
    details.querySelector<HTMLElement>(`[data-field="${name}"]`);

  /** The drawing the sheet shows for a cell right now (a Mana cost symbol has three). */
  const shownSvg = (cell: HTMLElement): SVGSVGElement | null => {
    const svgs = [...cell.querySelectorAll<SVGSVGElement>("svg")];
    if (svgs.length <= 1) return svgs.at(0) ?? null;
    const variant = valueOf("shadow")
      ? "shadow"
      : valueOf("cost")
        ? "cost"
        : "plain";
    return (
      svgs.find((svg) => svg.dataset["variant"] === variant) ??
      svgs.at(0) ??
      null
    );
  };

  const setText = (name: string, text: string): void => {
    const target = field(name);
    if (target) target.textContent = text;
  };

  const setRow = (name: string, value: string | undefined): void => {
    const row = details.querySelector<HTMLElement>(`[data-row="${name}"]`);
    if (row) row.hidden = !value;
  };

  const fill = (cell: HTMLLIElement): void => {
    const id = cell.dataset["id"] ?? "";
    const { family, code } = parseId(id);
    const costable = "cost" in cell.dataset;
    const styleNow = style(family);
    const svg = shownSvg(cell);
    const item = itemOf(cell);
    const aliases = cell.dataset["aliases"];
    const notation = cell.dataset["notation"];
    const released = cell.dataset["released"];

    details.dataset["id"] = id;
    setText(
      "name",
      cell.querySelector("[data-name]")?.textContent.trim() ?? code
    );
    setText("code", code);
    setText("category", categoryNames.get(cell.dataset["cat"] ?? "") ?? "");
    setRow("released", released);
    setText("released", released ?? "");
    const time = field("released");
    if (time instanceof HTMLTimeElement) time.dateTime = released ?? "";
    setRow("aliases", aliases);
    setText("aliases", (aliases ?? "").split(" ").join(", "));
    setRow("notation", notation);
    setText("notation", notation ?? "");
    setText("package", `@mtgkit/${family}`);
    const permalink = field("permalink");
    if (permalink instanceof HTMLAnchorElement && item) {
      permalink.href = item.href;
    }

    const preview = details.querySelector<HTMLElement>("[data-preview]");
    const clone = svg?.cloneNode(true);
    if (preview && clone instanceof SVGSVGElement) {
      delete clone.dataset["variant"];
      clone.style.display = "";
      preview.replaceChildren(clone);
    }

    const classes = classesFor(family, code, styleNow, costable);
    const texts = snippets({
      family,
      code,
      style: styleNow,
      costable,
      markup: svg
        ? markupOf(
            svg,
            family === "keyrune" ? classes : (svg.getAttribute("class") ?? "")
          )
        : ""
    });
    for (const format of formats) {
      const target = details.querySelector(`[data-snippet="${format}"]`);
      if (target) target.textContent = texts[format];
    }
    const note = details.querySelector<HTMLElement>("[data-note]");
    if (note) {
      const costIgnored =
        family === "mana" &&
        !costable &&
        (styleNow.cost === true || styleNow.shadow === true);
      note.hidden = !costIgnored;
      note.textContent = costIgnored
        ? "Cost and shadow apply to mana cost symbols, so this symbol is shown plain."
        : "";
    }

    // Exports follow the sheet's size and file names say what was exported.
    const glyph = svg?.parentElement;
    details.dataset["exportSize"] = String(
      Math.round(
        glyph ? Number.parseFloat(getComputedStyle(glyph).fontSize) : 64
      )
    );
    const variant = svg?.dataset["variant"];
    details.dataset["file"] = [
      family,
      code,
      variant && variant !== "plain" ? variant : undefined,
      family === "keyrune" ? styleNow.rarity : undefined,
      family === "keyrune" && styleNow.foil ? "foil" : undefined
    ]
      .filter(Boolean)
      .join("-");
  };

  /** Puts the panel straight after the last visible cell on the selected cell's row. */
  const placePanel = (cell: HTMLLIElement): void => {
    const top = cell.offsetTop;
    let last: HTMLElement = cell;
    for (
      let next = cell.nextElementSibling;
      next instanceof HTMLLIElement;
      next = next.nextElementSibling
    ) {
      if (next === panel || !isVisible(next)) continue;
      if (next.offsetTop !== top) break;
      last = next;
    }
    if (last.nextElementSibling !== panel) last.after(panel);
    // The name's heading sits one level under the heading of wherever the panel now is: a category (h3), the newest-first list in its family (h2), or search results, straight under the page's h1.
    const level = cell.closest("section[data-cat]")
      ? 4
      : cell.closest("section[data-family]")
        ? 3
        : 2;
    const heading = field("name");
    if (heading && heading.tagName !== `H${level}`) {
      const next = document.createElement(`h${level}`);
      for (const { name, value } of heading.attributes) {
        next.setAttribute(name, value);
      }
      next.append(...heading.childNodes);
      heading.replaceWith(next);
    }
  };

  const iconParam = (cell: HTMLLIElement): string => {
    const id = cell.dataset["id"] ?? "";
    return singleFamily ? parseId(id).code : id;
  };

  const cellFor = (icon: string): HTMLLIElement | undefined =>
    byId.get(
      icon.includes(":") ? icon : `${singleFamily ?? "keyrune"}:${icon}`
    );

  const clearPreviewName = (): void => {
    const preview = details.querySelector<HTMLElement>("[data-preview]");
    if (preview) preview.style.viewTransitionName = "";
  };

  /** Runs a panel update inside a view transition where there is one; the first opening morphs the icon into the preview. */
  const withTransition = (update: () => void, glyph?: Element | null): void => {
    if (!("startViewTransition" in document) || reducedMotion.matches) {
      update();
      return;
    }
    const source = glyph instanceof HTMLElement ? glyph : undefined;
    if (source) source.style.viewTransitionName = "icon-preview";
    const transition = document.startViewTransition(() => {
      if (source) source.style.viewTransitionName = "";
      update();
      const preview = details.querySelector<HTMLElement>("[data-preview]");
      if (preview && source) preview.style.viewTransitionName = "icon-preview";
    });
    void (async (): Promise<void> => {
      try {
        await transition.finished;
      } finally {
        clearPreviewName();
      }
    })();
  };

  // ── Keyboard: one tab stop, arrow keys by position ────────────────────

  const visibleItems = (): HTMLAnchorElement[] =>
    [...sheet.querySelectorAll<HTMLAnchorElement>(itemSelector)].filter(
      (item) => {
        const cell = item.parentElement;
        return cell instanceof HTMLElement && isVisible(cell);
      }
    );

  const setRoving = (item: HTMLAnchorElement | null): void => {
    if (roving && roving !== item) roving.tabIndex = -1;
    roving = item;
    if (item) item.tabIndex = 0;
  };

  const resetRoving = (): void => {
    const items = visibleItems();
    if (roving && items.includes(roving)) return;
    setRoving(items.at(0) ?? null);
  };

  const move = (item: HTMLAnchorElement): void => {
    setRoving(item);
    item.focus({ preventScroll: true });
    item.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  // ── Opening and closing ───────────────────────────────────────────────

  const openPanel = (
    cell: HTMLLIElement,
    { push = true, focus = true }: { push?: boolean; focus?: boolean } = {}
  ): void => {
    const previous = current;
    current = cell;
    const glyph = cell.querySelector("[data-glyph]");
    withTransition(
      () => {
        if (previous && previous !== cell) {
          itemOf(previous)?.removeAttribute("aria-current");
        }
        itemOf(cell)?.setAttribute("aria-current", "true");
        fill(cell);
        placePanel(cell);
        enhance(details);
        // Inside the update: a view transition runs it after the next frame, not now.
        if (focus) field("name")?.focus({ preventScroll: true });
        panel.scrollIntoView({ block: "nearest" });
      },
      previous ? undefined : glyph
    );
    setRoving(itemOf(cell));
    writeUrl(push, iconParam(cell));
  };

  const closePanel = (restoreFocus = true, push = true): void => {
    const cell = current;
    if (!cell) return;
    current = undefined;
    withTransition(() => {
      panel.remove();
      itemOf(cell)?.removeAttribute("aria-current");
      if (restoreFocus) itemOf(cell)?.focus();
    });
    writeUrl(push, null);
  };

  // ── Order and search ──────────────────────────────────────────────────

  /** Puts every cell back on the sheet: under its category, or with newest first, the set symbols in one list by release date. */
  const shelve = (): void => {
    const byDate = newest !== null && valueOf("sort") === "newest";
    for (const cell of cells) home.get(cell)?.append(cell);
    if (newest) {
      newest.replaceChildren(...(byDate ? byRelease : []));
      newest.hidden = !byDate;
    }
    for (const section of keyruneCategories) section.hidden = byDate;
  };

  const updateCount = (query?: string): void => {
    const category = valueOf("category");
    const pool = searching ? matched : cells;
    const shown = category
      ? pool.filter((cell) => cell.dataset["cat"] === category).length
      : pool.length;
    if (count) {
      count.value =
        searching || category ? `${shown} of ${total} icons` : `${total} icons`;
    }
    clearTimeout(announceTimer);
    if (query === undefined) return;
    announceTimer = setTimeout(() => {
      announcer.textContent = query
        ? shown === 0
          ? `No icons match ${query}`
          : `${shown} icon${shown === 1 ? "" : "s"} match ${query}`
        : `Showing all ${total} icons`;
    }, 600);
  };

  /** Links to the guides a query matched when no icon did. */
  const showGuides = (guides: ResultsDetail["guides"]): void => {
    const row = empty.querySelector<HTMLElement>("[data-empty-guides]");
    const list = empty.querySelector("[data-guide-links]");
    if (!row || !list) return;
    row.hidden = !guides?.length;
    list.replaceChildren(
      ...(guides ?? []).flatMap(({ name, url }, i) => [
        ...(i > 0 ? [", "] : []),
        Object.assign(document.createElement("a"), {
          href: url,
          textContent: name
        })
      ]),
      ...(guides?.length ? ["."] : [])
    );
  };

  const applyResults = ({ query, ids, guides }: ResultsDetail): void => {
    failedNotice?.setAttribute("hidden", "");
    if (ids === null) {
      if (searching) {
        searching = false;
        shelve();
      }
      matched = [];
      results.hidden = true;
      empty.hidden = true;
    } else {
      matched = ids.flatMap((id) => byId.get(id) ?? []);
      results.replaceChildren(...matched);
      searching = true;
      results.hidden = matched.length === 0;
      empty.hidden = matched.length > 0;
      const quote = empty.querySelector("[data-empty-query]");
      if (quote) quote.textContent = query;
      showGuides(guides);
    }
    for (const family of families) family.hidden = searching;
    resetRoving();
    updateCount(query);
    if (current?.isConnected && isVisible(current)) placePanel(current);
    // Typing is not navigation: the URL loses ?icon= without a new history entry.
    else if (current) closePanel(false, false);
  };

  // ── Wiring ────────────────────────────────────────────────────────────

  form.querySelector("[data-custom]")?.removeAttribute("hidden");
  form.querySelector("[data-sort]")?.removeAttribute("hidden");
  for (const cell of cells) {
    const item = itemOf(cell);
    if (item) item.tabIndex = -1;
  }

  try {
    const radio = details.querySelector<HTMLInputElement>(
      `input[name="snippet-format"][value="${localStorage.getItem(formatKey) ?? ""}"]`
    );
    if (radio) radio.checked = true;
  } catch {
    // Storage unavailable: the default format.
  }

  details.addEventListener("change", (event) => {
    if (
      event.target instanceof HTMLInputElement &&
      event.target.name === "snippet-format"
    ) {
      try {
        localStorage.setItem(formatKey, event.target.value);
      } catch {
        // Not remembered; it still switches.
      }
    }
  });

  details.addEventListener("click", (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest('[data-action="close"]')
    ) {
      closePanel();
    }
  });

  // Family links keep the styles and the search, not the selection or the category.
  for (const link of form.querySelectorAll<HTMLAnchorElement>(
    "a[data-keep-query]"
  )) {
    link.addEventListener("click", () => {
      const params = new URL(location.href).searchParams;
      params.delete("icon");
      params.delete("category");
      const query = params.toString();
      link.href = `${link.pathname}${query ? `?${query}` : ""}`;
    });
  }

  form.addEventListener("change", (event) => {
    const { target } = event;
    // The colour input has its own listener below.
    if (target instanceof HTMLInputElement && target.name === "color") return;
    if (target instanceof HTMLInputElement && target.name === "ink") {
      setCustomInk(undefined);
    }
    if (
      target instanceof HTMLInputElement &&
      target.name === "sort" &&
      !searching
    ) {
      shelve();
    }
    writeUrl();
    updateCount();
    if (current) {
      if (isVisible(current)) {
        fill(current);
        placePanel(current);
        describeExport(details);
      } else closePanel(false);
    }
    resetRoving();
  });

  colorInput?.addEventListener("input", () => {
    setCustomInk(colorInput.value);
    writeUrl();
    if (current) {
      fill(current);
      describeExport(details);
    }
  });

  // The sticky category headings sit under the toolbar, whose height changes as it wraps.
  new ResizeObserver(() => {
    browser.style.setProperty("--toolbar-height", `${form.offsetHeight}px`);
  }).observe(form);

  // Re-place the panel when the columns change.
  let width = sheet.clientWidth;
  new ResizeObserver(() => {
    if (sheet.clientWidth === width) return;
    width = sheet.clientWidth;
    if (current) placePanel(current);
  }).observe(sheet);

  document.addEventListener("mtgkit:results", (event) => {
    applyResults(event.detail);
  });

  // The index did not load: the sheet keeps every icon and says so, with a retry.
  document.addEventListener("mtgkit:search-failed", () => {
    failedNotice?.removeAttribute("hidden");
  });

  sheet.querySelector("[data-clear-search]")?.addEventListener("click", () => {
    searchAgain("");
  });
  failedNotice
    ?.querySelector("[data-retry-search]")
    ?.addEventListener("click", () => {
      searchAgain();
    });

  sheet.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const cell =
      event.target instanceof Element
        ? event.target.closest(itemSelector)?.parentElement
        : null;
    if (!(cell instanceof HTMLLIElement)) return;
    event.preventDefault();
    if (current === cell) closePanel();
    else openPanel(cell);
  });

  sheet.addEventListener("keydown", (event) => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.defaultPrevented
    ) {
      return;
    }
    const item =
      event.target instanceof HTMLAnchorElement &&
      event.target.matches(itemSelector)
        ? event.target
        : null;
    if (!item) return;
    const items = visibleItems();
    const index = items.indexOf(item);
    const forward = getComputedStyle(sheet).direction === "rtl" ? -1 : 1;
    // Not .at(), which wraps a negative index round to the end.
    const nth = (i: number): HTMLAnchorElement | undefined =>
      i >= 0 && i < items.length ? items[i] : undefined;
    let target: HTMLAnchorElement | undefined;
    switch (event.key) {
      case "ArrowRight": {
        target = nth(index + forward);
        break;
      }
      case "ArrowLeft": {
        target = nth(index - forward);
        break;
      }
      case "ArrowDown": {
        target = vertical(items, index, 1);
        break;
      }
      case "ArrowUp": {
        target = vertical(items, index, -1);
        break;
      }
      case "Home": {
        target = items.at(0);
        break;
      }
      case "End": {
        target = items.at(-1);
        break;
      }
      case " ": {
        // Space selects, as on a button.
        event.preventDefault();
        item.click();
        return;
      }
      default: {
        return;
      }
    }
    // Nothing that way (the first or last item): let the page scroll as usual.
    if (!target) return;
    event.preventDefault();
    move(target);
  });

  sheet.addEventListener("focusin", (event) => {
    if (
      event.target instanceof HTMLAnchorElement &&
      event.target.matches(itemSelector)
    ) {
      setRoving(event.target);
    }
  });

  document.addEventListener("mtgkit:enter-sheet", (event) => {
    const first = visibleItems().at(0);
    if (!first) return;
    if (event.detail.open) {
      const cell = first.parentElement;
      if (cell instanceof HTMLLIElement) openPanel(cell);
    } else move(first);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !current) return;
    if (
      event.target instanceof Element &&
      event.target.matches("input[type=search]")
    ) {
      return;
    }
    event.preventDefault();
    closePanel();
  });

  // Back and forward move between selections.
  addEventListener("popstate", () => {
    readUrl();
    if (!searching) shelve();
    const icon = new URL(location.href).searchParams.get("icon");
    const cell = icon ? cellFor(icon) : undefined;
    if (cell) openPanel(cell, { push: false, focus: false });
    else if (current) closePanel(false, false);
  });

  // ── Start ─────────────────────────────────────────────────────────────

  readUrl();
  if (valueOf("sort")) shelve();
  resetRoving();
  updateCount();
  const initial = new URL(location.href).searchParams.get("icon");
  const initialCell = initial ? cellFor(initial) : undefined;
  if (initialCell) {
    openPanel(initialCell, { push: false, focus: false });
    initialCell.scrollIntoView({ block: "center" });
  }
}
