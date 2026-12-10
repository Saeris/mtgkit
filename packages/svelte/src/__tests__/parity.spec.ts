import {
  rarities,
  renderToString as renderKeyrune,
  serialize as serializeKeyrune,
  sharedDefs as keyruneDefs,
  sizes,
  type KeyruneProps
} from "@mtgkit/keyrune";
import { ss40k, ssLeg } from "@mtgkit/keyrune/icons";
import {
  renderToString as renderMana,
  serialize as serializeMana,
  sharedDefs as manaDefs,
  type ManaProps
} from "@mtgkit/mana";
import { msLoyaltyUp, msMulticolor, msS, msW, msWu } from "@mtgkit/mana/icons";
import { render } from "svelte/server";
import { describe, expect, it } from "vite-plus/test";
import { Keyrune, KeyruneDefs, Mana, ManaDefs } from "../index";
import { normalise } from "./markup";

const keyruneCases: KeyruneProps[] = [
  { set: "leg" },
  { set: "leg", rarity: "r" },
  ...rarities.map((rarity) => ({ set: "leg", rarity })),
  ...(["c", "u", "r", "m", "t"] as const).map((rarity) => ({
    set: "dom",
    rarity
  })),
  ...sizes.map((size) => ({ set: "leg", size })),
  { set: "LEG", rarity: "m", size: "2x", fixed: true, title: "Legends" },
  { set: "leg", gradient: true },
  { set: "leg", gradient: true, rarity: "uncommon" },
  { set: "xdnd", foil: true },
  { set: "leg", foil: true, rarity: "rare" },
  { set: "zzz" },
  { set: "40k", class: "ss-duo ss-border" },
  { set: "leg", title: 'Legends & "Alpha" <1994>' },
  { set: "leg", sprite: "/assets/keyrune.svg", class: "card-set" },
  { icon: ssLeg },
  { icon: ssLeg, rarity: "uncommon", gradient: true },
  { icon: ssLeg, foil: true, size: "6x", fixed: true, title: "Legends" },
  { icon: ss40k, rarity: "rare", class: "ss-duo" },
  { icon: ss40k, class: "ss-duo ss-border" }
];

const manaCases: ManaProps[] = [
  { symbol: "w" },
  { symbol: "W", size: "2x", fixed: true, title: "{W}" },
  ...sizes.map((size) => ({ symbol: "g", size })),
  { symbol: "r", cost: true },
  { symbol: "wu", cost: true },
  { symbol: "wu", cost: true, half: true },
  { symbol: "wp", cost: true },
  { symbol: "s", cost: true },
  { symbol: "r", shadow: true },
  { symbol: "w", half: true },
  { symbol: "w", cost: true, half: true },
  { symbol: "w", cost: true, fixed: true },
  { symbol: "loyalty-up", loyalty: 3 },
  { symbol: "loyalty-up", loyalty: 12 },
  { symbol: "loyalty-down", loyalty: 20 },
  { symbol: "loyalty-start", loyalty: 7 },
  { symbol: "loyalty-zero", loyalty: 0 },
  { symbol: "loyalty-up", loyalty: 21 },
  { symbol: "w", loyalty: 3 },
  { symbol: "dfc-day", class: "ms-dfc" },
  { symbol: "school-witherbloom", class: "ms-duo ms-duo-color" },
  { symbol: "energy" },
  { symbol: "zzz" },
  { symbol: "zzz", cost: true },
  { symbol: "w", title: '{W} & "white" <mana>' },
  {
    symbol: "w",
    sprite: "/assets/mana.svg",
    class: "card-cost",
    cost: true,
    size: "3x"
  },
  { icon: msW },
  { icon: msW, cost: true, half: true },
  { icon: msWu, cost: true },
  { icon: msS, shadow: true },
  { icon: msMulticolor, class: "ms-duo ms-duo-color ms-grad" },
  { icon: msLoyaltyUp, loyalty: 3, title: "+3" }
];

/** A readable test title: an icon object by its code. */
const label = (props: object): string =>
  JSON.stringify(props, (key, value: unknown) =>
    key === "icon" ? `icons.${(value as { code: string }).code}` : value
  );

describe("keyrune", () => {
  it.each(keyruneCases.map((props) => [label(props), props]))(
    "renders what the core renders for %s",
    (_, props) => {
      const { body } = render(Keyrune, { props: { ...props } });
      expect(normalise(body)).toBe(normalise(renderKeyrune(props)));
    }
  );
});

describe("mana", () => {
  it.each(manaCases.map((props) => [label(props), props]))(
    "renders what the core renders for %s",
    (_, props) => {
      const { body } = render(Mana, { props: { ...props } });
      expect(normalise(body)).toBe(normalise(renderMana(props)));
    }
  );
});

describe("defs", () => {
  it("renders each core's shared gradients as the core does", () => {
    expect(normalise(render(KeyruneDefs).body)).toBe(
      normalise(serializeKeyrune(keyruneDefs()))
    );
    expect(normalise(render(ManaDefs).body)).toBe(
      normalise(serializeMana(manaDefs()))
    );
  });

  // The core's class is what keeps the element out of the layout, so a caller's class is added to it, not put in its place.
  it("appends class to the core's class and passes other attributes through", () => {
    const { body } = render(KeyruneDefs, {
      props: { class: ["page-defs"], "data-testid": "defs" }
    });
    expect(normalise(body)).toBe(
      normalise(
        serializeKeyrune(keyruneDefs()).replace(
          'class="ss-defs"',
          'class="ss-defs page-defs" data-testid="defs"'
        )
      )
    );
  });
});
