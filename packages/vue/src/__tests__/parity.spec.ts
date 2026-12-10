import {
  rarities,
  renderToString as renderKeyrune,
  serialize as serializeKeyrune,
  sharedDefs as keyruneDefs,
  sizes,
  type KeyruneProps as CoreKeyruneProps
} from "@mtgkit/keyrune";
import { ss40k, ssLeg } from "@mtgkit/keyrune/icons";
import {
  renderToString as renderMana,
  serialize as serializeMana,
  sharedDefs as manaDefs,
  type ManaProps as CoreManaProps
} from "@mtgkit/mana";
import { msLoyaltyUp, msMulticolor, msW, msWu } from "@mtgkit/mana/icons";
import { renderToString } from "@vue/server-renderer";
import { createSSRApp, h, type Component } from "vue";
import { describe, expect, it } from "vite-plus/test";
import { Keyrune, KeyruneDefs, Mana, ManaDefs } from "../index";
import { normalize } from "./normalize";

const ssr = async (component: Component, props: object): Promise<string> =>
  renderToString(createSSRApp({ render: () => h(component, props) }));

/** Labels a props object for a test title, path data left out. */
const label = (props: object): string =>
  JSON.stringify(props, (key, value: unknown) =>
    key === "icon" && typeof value === "object" && value && "code" in value
      ? `<icon ${String(value.code)}>`
      : value
  );

const keyruneCases: CoreKeyruneProps[] = [
  // The markup listing in PLAN.md.
  { set: "leg", rarity: "r" },
  { set: "LEG", rarity: "m", size: "2x", fixed: true, title: "Legends" },
  { set: "xdnd", foil: true },
  { set: "zzz" },
  { icon: ssLeg, rarity: "uncommon", gradient: true },
  { icon: ss40k, rarity: "rare", class: "ss-duo" },
  { set: "leg", sprite: "/assets/keyrune.svg", class: "card-set" },
  // Every rarity and its v1 single-letter alias.
  ...[...rarities, ...(["c", "u", "r", "m", "t"] as const)].map(
    (rarity): CoreKeyruneProps => ({ set: "leg", rarity })
  ),
  // Every size, plain and fixed.
  ...sizes.map((size): CoreKeyruneProps => ({ set: "leg", size })),
  { set: "leg", size: "6x", fixed: true },
  // Gradients and foil in both modes: the inline icon carries its own gradient.
  { set: "leg", gradient: true },
  { set: "leg", rarity: "t", gradient: true },
  { set: "leg", rarity: "r", foil: true },
  { icon: ssLeg, gradient: true },
  { icon: ssLeg, rarity: "m", foil: true },
  // Duo and border are classes, with layers only an inline icon shows.
  { set: "40k", class: "ss-duo ss-border" },
  { icon: ss40k, class: "ss-duo ss-border", rarity: "m", gradient: true },
  // Accessible name, escaped.
  { set: "leg", title: `Legends <1994> & "friends" aren't plain` },
  { icon: ssLeg, title: "Legends", size: "3x", fixed: true },
  // Case-insensitive codes and the fallback glyph.
  { set: "AFR" },
  { set: "not a set", rarity: "r" }
];

const manaCases: CoreManaProps[] = [
  // The markup listing in PLAN.md.
  { symbol: "w" },
  { symbol: "W", size: "2x", fixed: true, title: "{W}" },
  { symbol: "r", cost: true },
  { symbol: "wu", cost: true },
  { symbol: "wp", cost: true },
  { symbol: "s", cost: true },
  { symbol: "r", shadow: true },
  { symbol: "w", cost: true, half: true },
  { symbol: "w", cost: true, fixed: true },
  { symbol: "loyalty-up", loyalty: 12 },
  { symbol: "loyalty-zero", loyalty: 0 },
  { symbol: "dfc-day", class: "ms-dfc" },
  { symbol: "school-witherbloom", class: "ms-duo ms-duo-color" },
  { symbol: "energy" },
  { symbol: "zzz" },
  { symbol: "zzz", cost: true },
  { icon: msWu, cost: true },
  { icon: msMulticolor, class: "ms-duo ms-duo-color ms-grad" },
  { icon: msLoyaltyUp, loyalty: 3 },
  {
    symbol: "w",
    sprite: "/assets/mana.svg",
    class: "card-cost",
    cost: true,
    size: "3x"
  },
  // Every size.
  ...sizes.map((size): CoreManaProps => ({ symbol: "g", size })),
  // Costs: split with shadow, half without a cost, fixed split, Phyrexian half.
  { symbol: "gw", shadow: true },
  { symbol: "w", half: true },
  { symbol: "rg", cost: true, fixed: true },
  { symbol: "bp", cost: true, half: true },
  // Loyalty: one and two digits, each sign, the limits, and numbers the core ignores.
  { symbol: "loyalty-down", loyalty: 3 },
  { symbol: "loyalty-start", loyalty: 20 },
  { symbol: "loyalty-up", loyalty: 10, size: "2x" },
  { symbol: "loyalty-up", loyalty: 21 },
  { symbol: "loyalty-up", loyalty: 2.5 },
  { symbol: "w", loyalty: 4 },
  { symbol: "loyalty-up", class: "ms-loyalty-outline", loyalty: 7 },
  // Double-faced card frames.
  { symbol: "dfc-night", class: "ms-dfc", size: "4x" },
  // Inline mode with every layout.
  { icon: msW },
  { icon: msW, shadow: true, title: "White" },
  { icon: msW, cost: true, half: true },
  { icon: msW, cost: true, fixed: true },
  { icon: msWu, shadow: true, size: "5x" },
  { icon: msMulticolor, class: "ms-mechanic" },
  { icon: msLoyaltyUp, loyalty: 15, title: "+15 loyalty" },
  // Case-insensitive codes.
  { symbol: "WU", cost: true }
];

describe("keyrune", () => {
  it.each(keyruneCases.map((props) => [label(props), props] as const))(
    "renders what the core renders for %s",
    async (_, props) => {
      await expect(ssr(Keyrune, props).then(normalize)).resolves.toBe(
        normalize(renderKeyrune(props))
      );
    }
  );
});

describe("mana", () => {
  it.each(manaCases.map((props) => [label(props), props] as const))(
    "renders what the core renders for %s",
    async (_, props) => {
      await expect(ssr(Mana, props).then(normalize)).resolves.toBe(
        normalize(renderMana(props))
      );
    }
  );
});

describe("defs", () => {
  it("renders each core's shared gradients as the core does", async () => {
    await expect(ssr(KeyruneDefs, {}).then(normalize)).resolves.toBe(
      normalize(serializeKeyrune(keyruneDefs()))
    );
    await expect(ssr(ManaDefs, {}).then(normalize)).resolves.toBe(
      normalize(serializeMana(manaDefs()))
    );
  });

  // The core's class is what keeps the element out of the layout, so a caller's class is added to it, not put in its place.
  it("appends class to the core's class and passes other attributes through", async () => {
    await expect(
      ssr(KeyruneDefs, { class: ["page-defs"], "data-testid": "defs" }).then(
        normalize
      )
    ).resolves.toBe(
      normalize(
        serializeKeyrune(keyruneDefs()).replace(
          'class="ss-defs"',
          'class="ss-defs page-defs" data-testid="defs"'
        )
      )
    );
  });
});
