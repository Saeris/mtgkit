// Build-time data for the icon browser, the detail pages and the search index: every code of both cores, grouped by category, with its aliases. Server-only: it imports the cores' metadata, which never ships to the browser.
import {
  categories as keyruneCategories,
  rarityColors,
  sets,
  upstreamVersion as keyruneVersion,
  type IconData as KeyruneIconData
} from "@mtgkit/keyrune";
import * as keyruneIcons from "@mtgkit/keyrune/icons";
import {
  categories as manaCategories,
  symbols,
  upstreamVersion as manaVersion,
  type IconData as ManaIconData
} from "@mtgkit/mana";
import * as manaIcons from "@mtgkit/mana/icons";
import { aliasesByIcon, costCategory, notationFor } from "@mtgkit/icon-search";
import type { Family } from "./snippets";

export interface IconEntry {
  readonly family: Family;
  readonly code: string;
  readonly name: string;
  readonly category: string;
  /** Keyrune only: the set's release date, `YYYY-MM-DD`, where the core has one. */
  readonly released?: string | undefined;
  /** The canonical code of the drawing: the sprite symbol. Differs from `code` for an alias. */
  readonly icon: string;
  /** The drawing's viewBox in sprite mode, for search results that show the icon. */
  readonly viewBox: string;
  /** The other codes drawn with the same icon. */
  readonly aliases: readonly string[];
  /** Mana only: the card-text notation (`{W/U}`, `{2/W}`, `{T}`), for search. */
  readonly notation?: string | undefined;
  /** Mana only: whether the browser offers the cost and shadow styles for this symbol. */
  readonly costable: boolean;
  /** The URL path segment of the icon's own page. */
  readonly slug: string;
}

export interface CategoryGroup {
  readonly name: string;
  /** Unique across both families, for ids and the category filter. */
  readonly id: string;
  readonly entries: readonly IconEntry[];
}

export interface FamilyInfo {
  readonly id: Family;
  readonly label: string;
  readonly noun: string;
  readonly pkg: string;
  readonly upstream: {
    readonly name: string;
    readonly url: string;
    readonly version: string;
  };
  readonly sprite: string;
  readonly groups: readonly CategoryGroup[];
  readonly entries: readonly IconEntry[];
}

// Windows reserves these names for devices, whatever the extension, so a page folder called `con` cannot be written there (the core names its SVG file `con_.svg` for the same reason).
const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)$/iu;
const slugFor = (code: string): string =>
  reserved.test(code) ? `${code}_` : code;

const kebab = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "");

// Mana's cost symbols, plus tap, untap and chaos, offer the browser's cost and shadow styles.
const costExtras = new Set(["tap", "untap", "tap-alt", "chaos"]);

const groupBy = (
  family: Family,
  categories: readonly string[],
  entries: readonly IconEntry[]
): CategoryGroup[] =>
  categories
    .map((name) => ({
      name,
      id: `${family}-${kebab(name)}`,
      entries: entries.filter((entry) => entry.category === name)
    }))
    .filter((group) => group.entries.length > 0);

const keyruneAliases = aliasesByIcon(sets);
const keyruneEntries: IconEntry[] = sets.map((set) => ({
  family: "keyrune",
  code: set.code,
  name: set.name,
  category: set.category,
  released: set.released,
  icon: set.icon,
  viewBox: set.viewBox,
  aliases: (keyruneAliases.get(set.icon) ?? []).filter(
    (code) => code !== set.code
  ),
  costable: false,
  slug: slugFor(set.code)
}));

const manaAliases = aliasesByIcon(symbols);
const manaEntries: IconEntry[] = symbols.map((symbol) => ({
  family: "mana",
  code: symbol.code,
  name: symbol.name,
  category: symbol.category,
  icon: symbol.icon,
  viewBox: symbol.viewBox,
  aliases: (manaAliases.get(symbol.icon) ?? []).filter(
    (code) => code !== symbol.code
  ),
  notation: notationFor(symbol.code, symbol.category),
  costable: symbol.category === costCategory || costExtras.has(symbol.code),
  slug: slugFor(symbol.code)
}));

export const families: Readonly<Record<Family, FamilyInfo>> = {
  keyrune: {
    id: "keyrune",
    label: "Keyrune",
    noun: "set symbols",
    pkg: "@mtgkit/keyrune",
    upstream: {
      name: "Keyrune",
      url: "https://github.com/andrewgioia/keyrune",
      version: keyruneVersion
    },
    sprite: "/keyrune.svg",
    groups: groupBy("keyrune", keyruneCategories, keyruneEntries),
    entries: keyruneEntries
  },
  mana: {
    id: "mana",
    label: "Mana",
    noun: "mana and card symbols",
    pkg: "@mtgkit/mana",
    upstream: {
      name: "Mana",
      url: "https://github.com/andrewgioia/mana",
      version: manaVersion
    },
    sprite: "/mana.svg",
    groups: groupBy("mana", manaCategories, manaEntries),
    entries: manaEntries
  }
};

export const familyIds = [
  "keyrune",
  "mana"
] as const satisfies readonly Family[];

export const findEntry = (
  family: Family,
  code: string
): IconEntry | undefined =>
  families[family].entries.find((entry) => entry.code === code);

/** The rarity colours, for the toolbar's swatches and the browser's custom properties. */
export { rarityColors };

export const iconPath = (entry: IconEntry): string =>
  `/icons/${entry.family}/${entry.slug}/`;

// Inline-mode drawings, for pages that show a few icons and should not load a whole sprite to do it (the home page's showcase, an icon's own page, the 404). The sheet pages show every icon and keep sprite mode.
const keyruneDrawings = new Map<string, KeyruneIconData>(
  Object.values(keyruneIcons).map((data) => [data.code, data])
);
const manaDrawings = new Map<string, ManaIconData>(
  Object.values(manaIcons).map((data) => [data.code, data])
);

const drawing = <T>(
  drawings: ReadonlyMap<string, T>,
  family: Family,
  code: string
): T => {
  const data = drawings.get(findEntry(family, code)?.icon ?? code);
  if (!data) throw new Error(`No ${family} drawing for "${code}".`);
  return data;
};

/** The inline-mode data of a set symbol, by code (aliases resolve to their drawing). Throws at build time for an unknown code. */
export const keyruneIcon = (code: string): KeyruneIconData =>
  drawing(keyruneDrawings, "keyrune", code);

/** The inline-mode data of a Mana symbol, by code (aliases resolve to their drawing). Throws at build time for an unknown code. */
export const manaIcon = (code: string): ManaIconData =>
  drawing(manaDrawings, "mana", code);
