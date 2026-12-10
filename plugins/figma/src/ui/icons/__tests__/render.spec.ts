/**
 * The SVG and paints handed to Figma. Figma's importer resolves neither `env()` nor `var()`, so every colour must already be concrete, and it must be the colour the cores' own stylesheets give that icon: the rarity colours and gradients, each mana symbol's cost circle, the split halves. These tests read the expected values from the cores, not from copies, so they keep holding when upstream changes a colour.
 */

import { gradients, rarityColors } from "@mtgkit/keyrune";
import { describe, expect, it } from "vite-plus/test";
import type { FillSpec } from "../../../ipc/contract.js";
import { entries, entriesById, type Entry } from "../catalog.js";
import {
  defaultOptions,
  type Options,
  parseColor,
  render,
  toInsertRequest,
  toSvg
} from "../render.js";

const entry = (id: string): Entry => {
  const found = entriesById.get(id);
  if (!found) throw new Error(`No entry ${id}`);
  return found;
};

const withKeyrune = (keyrune: Partial<Options["keyrune"]>): Options => ({
  ...defaultOptions,
  keyrune: { ...defaultOptions.keyrune, ...keyrune }
});

const withMana = (mana: Partial<Options["mana"]>): Options => ({
  ...defaultOptions,
  mana: { ...defaultOptions.mana, ...mana }
});

const solid = (hex: string): FillSpec => {
  const { a, ...color } = parseColor(hex);
  return { type: "SOLID", color, opacity: a };
};

/** Each layer's name and fill, as Figma will get them. */
const layers = (id: string, options: Options): [string, FillSpec | null][] =>
  toInsertRequest(entry(id), options).layers.map(({ name, fill }) => [
    name,
    fill
  ]);

const optionSets: [string, Options][] = [
  ["defaults", defaultOptions],
  ["mythic", withKeyrune({ rarity: "mythic" })],
  ["rare gradient", withKeyrune({ rarity: "rare", gradient: true })],
  ["foil duo", withKeyrune({ foil: true, duo: true })],
  ["common duo", withKeyrune({ rarity: "common", duo: true })],
  ["cost", withMana({ cost: true })],
  ["shadow", withMana({ shadow: true })]
];

describe("every icon, with every kind of option", () => {
  it.each(optionSets)("renders concrete, importable SVG (%s)", (_, options) => {
    const unresolved: string[] = [];
    const mismatched: string[] = [];
    const blank: string[] = [];
    for (const item of entries) {
      const request = toInsertRequest(item, options);
      if (/\b(?:env|var)\(|currentColor/u.test(request.svg)) {
        unresolved.push(item.id);
      }
      // One top-level path per layer, so the sandbox can name and paint each vector.
      if (
        (request.svg.match(/<path /gu)?.length ?? 0) !== request.layers.length
      ) {
        mismatched.push(item.id);
      }
      if (request.layers.length === 0) blank.push(item.id);
    }
    expect({ unresolved, mismatched, blank }).toEqual({
      unresolved: [],
      mismatched: [],
      blank: []
    });
  });

  it("makes the frame the chosen size, keeping the icon's proportions", () => {
    const options = { ...defaultOptions, size: 48 };
    for (const item of entries) {
      const request = toInsertRequest(item, options);
      const [, , width = 0, height = 0] = render(item, options, "#000")
        .viewBox.split(" ")
        .map(Number);
      expect(request.height).toBe(48);
      expect(request.width).toBeCloseTo((48 * width) / height, 3);
      expect(request.svg).toContain(`height="48"`);
    }
  });
});

describe("set symbols", () => {
  it("draw in the chosen colour when nothing else colours them", () => {
    expect(
      layers("keyrune:leg", { ...defaultOptions, color: "#3366cc" })
    ).toEqual([["symbol", solid("#3366cc")]]);
  });

  it("take their rarity's colour over the chosen one", () => {
    for (const rarity of [
      "common",
      "uncommon",
      "rare",
      "mythic",
      "timeshifted"
    ] as const) {
      expect(layers("keyrune:leg", withKeyrune({ rarity }))).toEqual([
        ["symbol", solid(rarityColors[rarity])]
      ]);
    }
  });

  it("become a real gradient paint with the rarity's stops", () => {
    const [[, fill] = []] = layers(
      "keyrune:leg",
      withKeyrune({ rarity: "mythic", gradient: true })
    );
    expect(fill).toEqual({
      type: "GRADIENT_LINEAR",
      from: [0, 0.5],
      to: [1, 0.5],
      stops: gradients.mythic.stops.map(({ offset, color }) => ({
        position: Number(offset),
        color: parseColor(color)
      }))
    });
  });

  it("use the foil gradient over any rarity, diagonally as upstream", () => {
    const [[, fill] = []] = layers(
      "keyrune:leg",
      withKeyrune({ rarity: "rare", foil: true })
    );
    expect(fill).toMatchObject({
      type: "GRADIENT_LINEAR",
      from: [0, 0],
      to: [1, 1]
    });
    expect(fill?.type === "GRADIENT_LINEAR" && fill.stops).toHaveLength(
      gradients.foil.stops.length
    );
  });

  it("drop the layers a plain symbol does not draw", () => {
    // 40k has an outline, two symbol glyphs and a highlight; only one shows without duo.
    expect(layers("keyrune:40k", defaultOptions).map(([name]) => name)).toEqual(
      ["symbol-unduo-flat"]
    );
  });

  it("keep both colours of a duo symbol as separate layers", () => {
    // Duo: the symbol in the rarity colour, its inner layer black (white for common).
    expect(
      layers("keyrune:afr", withKeyrune({ rarity: "rare", duo: true }))
    ).toEqual([
      ["symbol", solid(rarityColors.rare)],
      ["inner", solid("#000")]
    ]);
    expect(
      layers("keyrune:afr", withKeyrune({ rarity: "common", duo: true }))
    ).toEqual([
      ["symbol", solid(rarityColors.common)],
      ["inner", solid("#fff")]
    ]);
  });

  it("render aliases with their canonical drawing", () => {
    expect(toInsertRequest(entry("keyrune:xdnd"), defaultOptions).svg).toBe(
      toInsertRequest(entry("keyrune:afr"), defaultOptions).svg
    );
  });

  it("are named for the family, the code in capitals and the set's name", () => {
    expect(toInsertRequest(entry("keyrune:leg"), defaultOptions).name).toBe(
      "Keyrune / LEG / Legends"
    );
  });
});

describe("mana symbols", () => {
  it("draw in the chosen colour without a cost circle", () => {
    expect(layers("mana:r", { ...defaultOptions, color: "#123456" })).toEqual([
      ["symbol", solid("#123456")]
    ]);
  });

  it("sit in their official cost colour, with upstream's dark glyph", () => {
    expect(layers("mana:r", withMana({ cost: true }))).toEqual([
      ["cost", solid("#db8664")],
      ["symbol", solid("#111")]
    ]);
    expect(layers("mana:g", withMana({ cost: true }))[0]).toEqual([
      "cost",
      solid("#93b483")
    ]);
  });

  it("split a hybrid cost into its two colours", () => {
    expect(layers("mana:wu", withMana({ cost: true })).slice(0, 2)).toEqual([
      ["split-bottom", solid("#bcdaf7")],
      ["split-top", solid("#fdfbce")]
    ]);
  });

  it("put the shadow under the circle", () => {
    expect(
      layers("mana:r", withMana({ shadow: true })).map(([name]) => name)
    ).toEqual(["shadow", "shadow", "cost", "symbol"]);
  });

  it("invert the untap symbol as upstream does", () => {
    expect(layers("mana:untap", withMana({ cost: true }))).toEqual([
      ["cost", solid("#111")],
      ["symbol", solid("#fff")]
    ]);
  });

  it("keep the snow cost's halo as a stroke", () => {
    const { layers: drawn } = render(
      entry("mana:s"),
      withMana({ cost: true }),
      "#000"
    );
    expect(drawn.find((layer) => layer.stroke !== undefined)).toMatchObject({
      fill: "#fff",
      stroke: "#fff"
    });
  });

  it("are named for the family, the code and the symbol's name", () => {
    expect(toInsertRequest(entry("mana:w"), defaultOptions).name).toBe(
      "Mana / W / White"
    );
  });
});

describe("previews", () => {
  it("leave the base colour to the theme, and colour everything else", () => {
    const preview = toSvg(
      render(entry("mana:r"), withMana({ cost: true }), "currentColor")
    );
    expect(
      toSvg(render(entry("keyrune:leg"), defaultOptions, "currentColor"))
    ).toContain('fill="currentColor"');
    expect(preview).toContain('fill="#db8664"');
    expect(preview).not.toMatch(/\b(?:env|var)\(/u);
  });
});

describe("parseColor", () => {
  it("reads the colour forms the cores' stylesheets use", () => {
    expect(parseColor("#fff")).toEqual({ r: 1, g: 1, b: 1, a: 1 });
    expect(parseColor("#000000")).toEqual({ r: 0, g: 0, b: 0, a: 1 });
    expect(parseColor("rgba(0, 0, 0, 0.25)")).toEqual({
      r: 0,
      g: 0,
      b: 0,
      a: 0.25
    });
  });

  it("refuses colours it does not understand instead of guessing", () => {
    expect(() => parseColor("rebeccapurple")).toThrow(/unsupported/iu);
  });
});
