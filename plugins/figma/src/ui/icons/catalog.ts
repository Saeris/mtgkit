/**
 * Every code of both families as one list: what the grid shows and search indexes. One entry per code, not per drawing, because a set code is what designers look up; codes that share a drawing list each other as aliases.
 *
 * The icon data comes from the cores' `./icons` entries, so the whole set of path data is in the UI bundle (a plugin without network access has nowhere else to get it). Each entry points at a core's icon object; nothing is pre-rendered.
 */

import {
  categories as keyruneCategories,
  sets,
  type IconData as KeyruneIcon
} from "@mtgkit/keyrune";
import * as keyruneIcons from "@mtgkit/keyrune/icons";
import {
  categories as manaCategories,
  symbols,
  type IconData as ManaIcon
} from "@mtgkit/mana";
import * as manaIcons from "@mtgkit/mana/icons";

export type Family = "keyrune" | "mana";

interface BaseEntry {
  /** `keyrune:leg`, `mana:w`: unique across families. */
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly category: string;
  /** The other codes drawn with the same icon. */
  readonly aliases: readonly string[];
}

export interface KeyruneEntry extends BaseEntry {
  readonly family: "keyrune";
  readonly icon: KeyruneIcon;
}

export interface ManaEntry extends BaseEntry {
  readonly family: "mana";
  readonly icon: ManaIcon;
}

export type Entry = KeyruneEntry | ManaEntry;

export const familyLabels = { keyrune: "Sets", mana: "Mana" } as const;

export const familyCategories: Readonly<Record<Family, readonly string[]>> = {
  keyrune: keyruneCategories,
  mana: manaCategories
};

const byCode = <T extends { code: string }>(
  icons: Record<string, T>
): Map<string, T> =>
  new Map(Object.values(icons).map((icon) => [icon.code, icon]));

/** The codes that share each drawing. */
const sharing = (
  list: ReadonlyArray<{ code: string; icon: string }>
): Map<string, string[]> => {
  const groups = new Map<string, string[]>();
  for (const { code, icon } of list) {
    groups.set(icon, [...(groups.get(icon) ?? []), code]);
  }
  return groups;
};

const build = <T>(
  family: Family,
  list: ReadonlyArray<{
    code: string;
    name: string;
    category: string;
    icon: string;
  }>,
  icons: Map<string, T>,
  order: readonly string[]
): Array<BaseEntry & { icon: T }> => {
  const groups = sharing(list);
  return list
    .map((info) => {
      const icon = icons.get(info.icon);
      if (!icon) throw new Error(`No icon data for ${family} "${info.code}"`);
      return {
        id: `${family}:${info.code}`,
        code: info.code,
        name: info.name,
        category: info.category,
        aliases: (groups.get(info.icon) ?? []).filter(
          (code) => code !== info.code
        ),
        icon
      };
    })
    .toSorted((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
};

export const entries: readonly Entry[] = [
  ...build(
    "keyrune",
    sets,
    byCode<KeyruneIcon>(keyruneIcons),
    keyruneCategories
  ).map((entry): KeyruneEntry => ({ ...entry, family: "keyrune" })),
  ...build("mana", symbols, byCode<ManaIcon>(manaIcons), manaCategories).map(
    (entry): ManaEntry => ({ ...entry, family: "mana" })
  )
];

export const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
