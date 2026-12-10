import { renderToString, serialize, sharedDefs } from "@mtgkit/keyrune";
import { ss40k, ssDmu, ssLeg, ssXdnd } from "@mtgkit/keyrune/icons";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vite-plus/test";
import { Keyrune, KeyruneDefs, type KeyruneProps as Props } from "../index";
import Attributes from "./fixtures/KeyruneAttributes.astro";
import { normalize } from "./normalize";

const container = await AstroContainer.create();
const render = async (props: Props): Promise<string> =>
  normalize(await container.renderToString(Keyrune, { props: { ...props } }));

const rarities = [
  "common",
  "uncommon",
  "rare",
  "mythic",
  "timeshifted"
] as const;
const aliases = ["c", "u", "r", "m", "t"] as const;
const sizes = ["2x", "3x", "4x", "5x", "6x"] as const;

const cases: readonly (readonly [string, Props])[] = [
  ["a set code", { set: "leg" }],
  ...rarities.map(
    (rarity) => [`rarity ${rarity}`, { set: "leg", rarity }] as const
  ),
  ...aliases.map(
    (rarity) => [`rarity alias ${rarity}`, { set: "leg", rarity }] as const
  ),
  ...sizes.map((size) => [`size ${size}`, { set: "leg", size }] as const),
  ["fixed width", { set: "leg", fixed: true }],
  ["a gradient", { set: "leg", rarity: "uncommon", gradient: true }],
  ["a gradient without a rarity", { set: "leg", gradient: true }],
  ["foil over a rarity", { set: "leg", rarity: "rare", foil: true }],
  [
    "an upper-case code with every prop",
    { set: "LEG", rarity: "m", size: "2x", fixed: true, title: "Legends" }
  ],
  [
    "a title that needs escaping",
    { set: "leg", title: `Legends <1994> & "more"` }
  ],
  ["an alias", { set: "xdnd", foil: true }],
  ["an unknown code", { set: "zzz" }],
  [
    "duo and border classes",
    { set: "dmu", rarity: "mythic", class: "ss-duo ss-border" }
  ],
  [
    "a custom sprite and class",
    { set: "leg", sprite: "/assets/keyrune.svg", class: "card-set" }
  ],
  ["an icon", { icon: ssLeg }],
  [
    "an icon with a gradient",
    { icon: ssLeg, rarity: "uncommon", gradient: true }
  ],
  [
    "an icon in foil",
    { icon: ssLeg, foil: true, size: "3x", fixed: true, title: "Legends" }
  ],
  ["an aliased icon", { icon: ssXdnd, rarity: "t" }],
  ["a duo icon", { icon: ss40k, rarity: "rare", class: "ss-duo" }],
  [
    "a bordered duo icon",
    { icon: ssDmu, rarity: "m", gradient: true, class: "ss-duo ss-border" }
  ]
];

describe("keyrune", () => {
  it.each(cases)("renders %s exactly as the core does", async (_, props) => {
    await expect(render(props)).resolves.toBe(normalize(renderToString(props)));
  });

  it("is decorative without a title and named by one", async () => {
    await expect(render({ set: "leg" })).resolves.toContain(
      'aria-hidden="true"'
    );
    await expect(render({ set: "leg", title: "Legends" })).resolves.toMatch(
      /^<svg aria-label="Legends"[^>]* role="img"[^>]*><title>Legends<\/title>/
    );
  });

  it("lets an attribute the caller passes replace the one the core sets", async () => {
    await expect(
      render({ set: "leg", height: "2em", "aria-hidden": "false" })
    ).resolves.toBe(
      normalize(
        renderToString({ set: "leg" })
          .replace('height="1em"', 'height="2em"')
          .replace('aria-hidden="true"', 'aria-hidden="false"')
      )
    );
  });

  it("passes attributes through to the <svg> and merges class and class:list into the core's classes", async () => {
    expect(normalize(await container.renderToString(Attributes))).toBe(
      normalize(
        renderToString({
          set: "leg",
          rarity: "r",
          class: "card-set owned foil"
        }).replace("<svg ", '<svg id="leg" style="color: red" data-code="leg" ')
      )
    );
  });
});

describe("keyrune defs", () => {
  it("renders the core's shared gradients as the core does", async () => {
    expect(normalize(await container.renderToString(KeyruneDefs))).toBe(
      normalize(serialize(sharedDefs()))
    );
  });

  // The core's class is what keeps the element out of the layout, so a caller's class is added to it, not put in its place.
  it("appends class and class:list to the core's class and passes other attributes through", async () => {
    expect(
      normalize(
        await container.renderToString(KeyruneDefs, {
          props: {
            class: "page-defs",
            "class:list": ["site"],
            "data-testid": "defs"
          }
        })
      )
    ).toBe(
      normalize(
        serialize(sharedDefs()).replace(
          'class="ss-defs"',
          'class="ss-defs page-defs site" data-testid="defs"'
        )
      )
    );
  });
});
