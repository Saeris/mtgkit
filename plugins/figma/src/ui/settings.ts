/**
 * What the plugin remembers between runs, in `figma.clientStorage` (per user, on this machine): the last-used options, the family and category filters, and recently inserted icons. Stored data is read back field by field, so a value from an older version, or one that is simply wrong, falls back to its default instead of breaking the UI.
 */

import { rarities } from "@mtgkit/keyrune";
import type { Family } from "./icons/catalog.js";
import { defaultOptions, type Options } from "./icons/render.js";

export type FamilyFilter = Family | "all";

export interface Settings {
  family: FamilyFilter;
  /** `family:category`, or `""` for every category. */
  category: string;
  options: Options;
  /** Entry ids, most recent first. */
  recents: string[];
}

export const settingsKey = "settings";
export const maxRecents = 16;

export const defaultSettings: Settings = {
  family: "all",
  category: "",
  options: defaultOptions,
  recents: []
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {};

const pick = <T>(
  value: unknown,
  fallback: T,
  valid: (candidate: unknown) => candidate is T
): T => (valid(value) ? value : fallback);

const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";

const isFamily = (value: unknown): value is FamilyFilter =>
  value === "all" || value === "keyrune" || value === "mana";

const isRarity = (value: unknown): value is Options["keyrune"]["rarity"] =>
  value === "none" || rarities.some((rarity) => rarity === value);

const isSize = (value: unknown): value is number =>
  typeof value === "number" && value >= 1 && value <= 4096;

const isColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[\da-f]{6}$/iu.test(value);

/** Reads stored settings, keeping every field that is valid and defaulting the rest. */
export const readSettings = (stored: unknown): Settings => {
  const raw = record(stored);
  const options = record(raw.options);
  const keyrune = record(options.keyrune);
  const mana = record(options.mana);
  const fallback = defaultSettings.options;
  return {
    family: pick(raw.family, defaultSettings.family, isFamily),
    category: typeof raw.category === "string" ? raw.category : "",
    options: {
      size: pick(options.size, fallback.size, isSize),
      color: pick(options.color, fallback.color, isColor),
      keyrune: {
        rarity: pick(keyrune.rarity, fallback.keyrune.rarity, isRarity),
        gradient: pick(keyrune.gradient, fallback.keyrune.gradient, isBoolean),
        foil: pick(keyrune.foil, fallback.keyrune.foil, isBoolean),
        duo: pick(keyrune.duo, fallback.keyrune.duo, isBoolean)
      },
      mana: {
        cost: pick(mana.cost, fallback.mana.cost, isBoolean),
        shadow: pick(mana.shadow, fallback.mana.shadow, isBoolean)
      }
    },
    recents: Array.isArray(raw.recents)
      ? raw.recents
          .filter((id): id is string => typeof id === "string")
          .slice(0, maxRecents)
      : []
  };
};

/** Records an inserted icon as the most recent. */
export const addRecent = (recents: readonly string[], id: string): string[] =>
  [id, ...recents.filter((other) => other !== id)].slice(0, maxRecents);
