import { renderToString, serialize, sharedDefs } from "@mtgkit/mana";
import {
  ms1_2,
  msEnergy,
  msLoyaltyStart,
  msLoyaltyUp,
  msMulticolor,
  msR,
  msS,
  msW,
  msWp,
  msWu
} from "@mtgkit/mana/icons";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vite-plus/test";
import { Mana, ManaDefs, type ManaProps as Props } from "../index";
import Attributes from "./fixtures/ManaAttributes.astro";
import { normalize } from "./normalize";

const container = await AstroContainer.create();
const render = async (props: Props): Promise<string> =>
  normalize(await container.renderToString(Mana, { props: { ...props } }));

const sizes = ["2x", "3x", "4x", "5x", "6x"] as const;

const cases: readonly (readonly [string, Props])[] = [
  ["a symbol", { symbol: "w" }],
  [
    "an upper-case code with a size, fixed width and title",
    { symbol: "W", size: "2x", fixed: true, title: "{W}" }
  ],
  ...sizes.map((size) => [`size ${size}`, { symbol: "w", size }] as const),
  ["a cost", { symbol: "r", cost: true }],
  ["a split cost", { symbol: "wu", cost: true }],
  ["a Phyrexian cost", { symbol: "wp", cost: true }],
  ["a split Phyrexian cost", { symbol: "wup", cost: true }],
  ["a snow cost", { symbol: "s", cost: true }],
  ["a half-mana cost", { symbol: "1-2", cost: true }],
  ["a shadow, which implies a cost", { symbol: "r", shadow: true }],
  ["a half cost", { symbol: "w", cost: true, half: true }],
  ["a half symbol", { symbol: "w", half: true }],
  ["a fixed cost", { symbol: "w", cost: true, fixed: true }],
  ["a cost in a size", { symbol: "g", cost: true, shadow: true, size: "4x" }],
  ["loyalty up 12", { symbol: "loyalty-up", loyalty: 12 }],
  ["loyalty down 3", { symbol: "loyalty-down", loyalty: 3 }],
  ["loyalty zero", { symbol: "loyalty-zero", loyalty: 0 }],
  ["loyalty start 20", { symbol: "loyalty-start", loyalty: 20 }],
  ["loyalty out of range", { symbol: "loyalty-up", loyalty: 21 }],
  ["loyalty on another symbol", { symbol: "w", loyalty: 3 }],
  [
    "loyalty outline",
    { symbol: "loyalty-up", loyalty: 5, class: "ms-loyalty-outline" }
  ],
  ["a dfc symbol", { symbol: "dfc-day", class: "ms-dfc" }],
  [
    "duo colours",
    { symbol: "school-witherbloom", class: "ms-duo ms-duo-color" }
  ],
  ["an alias", { symbol: "energy" }],
  ["an unknown code", { symbol: "zzz" }],
  ["an unknown code as a cost", { symbol: "zzz", cost: true }],
  [
    "a title that needs escaping",
    { symbol: "w", title: `{W} <white> & "more"` }
  ],
  [
    "a custom sprite and class",
    {
      symbol: "w",
      sprite: "/assets/mana.svg",
      class: "card-cost",
      cost: true,
      size: "3x"
    }
  ],
  ["an icon", { icon: msW }],
  ["an icon as a cost", { icon: msR, cost: true, shadow: true }],
  ["a split cost icon", { icon: msWu, cost: true }],
  ["a Phyrexian cost icon", { icon: msWp, cost: true, half: true }],
  ["a snow cost icon", { icon: msS, cost: true, fixed: true }],
  ["a half-mana icon", { icon: ms1_2, cost: true, size: "5x" }],
  ["an aliased icon", { icon: msEnergy, title: "Energy" }],
  [
    "a gradient icon",
    { icon: msMulticolor, class: "ms-duo ms-duo-color ms-grad" }
  ],
  ["a mechanic icon", { icon: msMulticolor, class: "ms-mechanic" }],
  ["a loyalty icon", { icon: msLoyaltyUp, loyalty: 3 }],
  ["a two-digit loyalty icon", { icon: msLoyaltyStart, loyalty: 15 }]
];

describe("mana", () => {
  it.each(cases)("renders %s exactly as the core does", async (_, props) => {
    await expect(render(props)).resolves.toBe(normalize(renderToString(props)));
  });

  it("is decorative without a title and named by one", async () => {
    await expect(render({ symbol: "w" })).resolves.toContain(
      'aria-hidden="true"'
    );
    await expect(render({ symbol: "w", title: "{W}" })).resolves.toMatch(
      /^<svg aria-label="\{W\}"[^>]* role="img"[^>]*><title>\{W\}<\/title>/
    );
  });

  // The core reads its classes to decide what to draw, so `class:list` has to reach it, not only the rendered element.
  it("gives an inline icon its gradient when ms-grad comes through class:list", async () => {
    const markup = await render({
      icon: msMulticolor,
      "class:list": ["ms-duo", "ms-duo-color", "ms-grad"]
    });
    expect(markup).toBe(
      normalize(
        renderToString({
          icon: msMulticolor,
          class: "ms-duo ms-duo-color ms-grad"
        })
      )
    );
    expect(markup).toContain('<linearGradient id="ms-grad-multicolor"');
  });

  it("gives an inline icon its gradient when ms-mechanic comes through class:list", async () => {
    await expect(
      render({ icon: msMulticolor, "class:list": { "ms-mechanic": true } })
    ).resolves.toBe(
      normalize(renderToString({ icon: msMulticolor, class: "ms-mechanic" }))
    );
  });

  it("flattens class and class:list (strings, arrays, objects) into the core's class, as Astro does on any element", async () => {
    await expect(
      render({
        icon: msMulticolor,
        class: "ms-duo",
        "class:list": [
          "ms-duo-color",
          [{ "ms-grad": true, hidden: false }, ["card-cost"]]
        ]
      })
    ).resolves.toBe(
      normalize(
        renderToString({
          icon: msMulticolor,
          class: "ms-duo ms-duo-color ms-grad card-cost"
        })
      )
    );
  });

  it("passes attributes through to the <svg> and merges class:list into the core's classes", async () => {
    expect(normalize(await container.renderToString(Attributes))).toBe(
      normalize(
        renderToString({
          symbol: "wu",
          cost: true,
          class: "card-cost hybrid"
        }).replace(
          "<svg ",
          '<svg id="wu" style="font-size: 2rem" data-code="wu" '
        )
      )
    );
  });
});

describe("mana defs", () => {
  it("renders the core's shared gradients as the core does", async () => {
    expect(normalize(await container.renderToString(ManaDefs))).toBe(
      normalize(serialize(sharedDefs()))
    );
  });
});
