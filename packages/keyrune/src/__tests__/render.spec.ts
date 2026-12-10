import { describe, expect, it } from "vite-plus/test";
import { ss40k, ssLeg } from "../generated/icons";
import {
  iconElement,
  propNames,
  renderToString,
  resolveRarity,
  resolveSet,
  serialize,
  sets,
  sharedDefs,
  type KeyruneProps
} from "../index";

const legViewBox = resolveSet("leg")!.viewBox;

describe("resolveRarity", () => {
  it("accepts v1's full names and single letters", () => {
    expect(["c", "u", "r", "m", "t"].map(resolveRarity)).toEqual([
      "common",
      "uncommon",
      "rare",
      "mythic",
      "timeshifted"
    ]);
    expect(resolveRarity("mythic")).toBe("mythic");
  });

  it("ignores case, since card data writes rarities as `M` or `Mythic` while codes are case-insensitive", () => {
    expect(["M", "Mythic", "RARE", "u"].map(resolveRarity)).toEqual([
      "mythic",
      "mythic",
      "rare",
      "uncommon"
    ]);
  });

  it("treats anything else as no rarity rather than failing", () => {
    expect(resolveRarity("legendary")).toBeUndefined();
    expect(resolveRarity(undefined)).toBeUndefined();
    // Scryfall's other rarities: upstream Keyrune has no colour for them.
    expect(resolveRarity("special")).toBeUndefined();
    expect(resolveRarity("bonus")).toBeUndefined();
  });

  it("takes a rarity straight from card data, where it is a plain string", () => {
    const card: { set: string; rarity: string } = {
      set: "LEG",
      rarity: "Rare"
    };
    expect(renderToString({ set: card.set, rarity: card.rarity })).toContain(
      `class="ss ss-leg ss-rare"`
    );
  });
});

describe("renderToString", () => {
  it("renders a set code as a decorative <use> of the default sprite", () => {
    expect(renderToString({ set: "leg" })).toBe(
      `<svg class="ss ss-leg" viewBox="${legViewBox}" height="1em" aria-hidden="true"><use href="/keyrune.svg#ss-leg"></use></svg>`
    );
  });

  it("maps every v1 prop to upstream's classes, in a fixed order", () => {
    expect(
      renderToString({
        set: "leg",
        rarity: "m",
        size: "2x",
        fixed: true,
        gradient: true,
        class: "mine",
        sprite: "/assets/s.svg"
      })
    ).toBe(
      `<svg class="ss ss-leg ss-2x ss-fw ss-mythic ss-grad mine" viewBox="${legViewBox}" height="1em" aria-hidden="true"><use href="/assets/s.svg#ss-leg"></use></svg>`
    );
  });

  it("makes foil imply the gradient, as v1 did", () => {
    expect(
      iconElement({ set: "leg", foil: true, rarity: "rare" }).attributes.class
    ).toBe("ss ss-leg ss-rare ss-grad ss-foil");
  });

  it("names the icon when given a title, and hides it otherwise", () => {
    expect(renderToString({ set: "leg", title: "Legends <1994>" })).toBe(
      `<svg class="ss ss-leg" viewBox="${legViewBox}" height="1em" role="img" aria-label="Legends &lt;1994&gt;"><title>Legends &lt;1994&gt;</title><use href="/keyrune.svg#ss-leg"></use></svg>`
    );
  });

  it("draws an alias's icon but keeps the class the caller asked for", () => {
    expect(renderToString({ set: "xdnd" })).toContain(`class="ss ss-xdnd"`);
    expect(renderToString({ set: "xdnd" })).toContain(
      `<use href="/keyrune.svg#ss-afr">`
    );
  });

  it("accepts codes in any case, as card data has them", () => {
    expect(renderToString({ set: "LEG" })).toBe(renderToString({ set: "leg" }));
  });

  it("draws upstream's fallback glyph for a code it does not know, and does not throw", () => {
    const markup = renderToString({ set: "not a set" });
    expect(markup).toBe(
      `<svg class="ss" viewBox="${resolveSet("pmtg1")!.viewBox}" height="1em" aria-hidden="true"><use href="/keyrune.svg#ss-pmtg1"></use></svg>`
    );
  });

  it("draws the fallback glyph while the code is still missing, because a template binds `card?.set` before the card has loaded", () => {
    const card: { set: string } | undefined = undefined as
      | { set: string }
      | undefined;
    expect(renderToString({ set: card?.set })).toBe(
      renderToString({ set: "not a set" })
    );
    // A template can pass anything; none of it throws.
    expect(renderToString({ set: null as never })).toBe(
      renderToString({ set: "not a set" })
    );
  });

  it("draws every code with the icon and viewBox its metadata names, though sprite mode reads them from a table without names", () => {
    const wrong = sets.filter(({ code, icon, viewBox }) => {
      const { attributes, children } = iconElement({ set: code });
      const [use] = children;
      return (
        attributes.viewBox !== viewBox ||
        typeof use === "string" ||
        use?.attributes.href !== `/keyrune.svg#ss-${icon}`
      );
    });
    expect(wrong.map(({ code }) => code)).toEqual([]);
  });

  it("treats a numeric title as its digits and an empty one as none, instead of throwing or dropping `0`", () => {
    expect(renderToString({ set: "leg", title: 0 as never })).toContain(
      `aria-label="0"><title>0</title>`
    );
    expect(renderToString({ set: "leg", title: 5 as never })).toContain(
      `<title>5</title>`
    );
    expect(renderToString({ set: "leg", title: "" })).toBe(
      renderToString({ set: "leg" })
    );
    expect(renderToString({ set: "leg", title: null as never })).toBe(
      renderToString({ set: "leg" })
    );
  });

  it("ignores sizes outside 2x–6x instead of emitting a class nothing styles", () => {
    expect(
      iconElement({ set: "leg", size: "9x" as never }).attributes.class
    ).toBe("ss ss-leg");
  });

  it("renders icon data inline, one path per layer with its role's paint", () => {
    const markup = renderToString({ icon: ssLeg });
    expect(markup).toBe(
      `<svg class="ss ss-leg" viewBox="${ssLeg.viewBox}" height="1em" aria-hidden="true"><path fill="env(--ss-fill, var(--ss-fill, currentColor))" stroke="env(--ss-stroke, var(--ss-stroke, none))" d="${ssLeg.layers[0]!.d}"></path></svg>`
    );
    // A multi-layer icon keeps its layers bottom to top; the optional ones are hidden until a class sets their colour.
    expect(
      iconElement({ icon: ss40k }).children.map(
        (child) => typeof child !== "string" && child.attributes.fill
      )
    ).toEqual([
      "env(--ss-outline, var(--ss-outline, none))",
      "env(--ss-unduo, var(--ss-unduo, env(--ss-fill, var(--ss-fill, currentColor))))",
      "env(--ss-duo, var(--ss-duo, none))",
      "env(--ss-highlight, var(--ss-highlight, none))"
    ]);
  });

  it("gives an inline gradient icon the one gradient it uses, under a shared id (sprite icons use the sprite's)", () => {
    const [defs] = iconElement({
      icon: ssLeg,
      gradient: true,
      rarity: "u"
    }).children;
    expect(defs).toEqual({
      tag: "defs",
      attributes: {},
      children: [
        {
          tag: "linearGradient",
          attributes: {
            id: "ss-grad-uncommon",
            x1: "0",
            y1: "0.5",
            x2: "1",
            y2: "0.5"
          },
          children: [
            {
              tag: "stop",
              attributes: { offset: "0", "stop-color": "#5a6572" },
              children: []
            },
            {
              tag: "stop",
              attributes: { offset: "0.5", "stop-color": "#9e9e9e" },
              children: []
            },
            {
              tag: "stop",
              attributes: { offset: "1", "stop-color": "#5a6572" },
              children: []
            }
          ]
        }
      ]
    });
    // Foil wins over the rarity and runs diagonally, as upstream's 135deg gradient.
    expect(renderToString({ icon: ssLeg, foil: true, rarity: "r" })).toContain(
      `<linearGradient id="ss-grad-foil" x1="0" y1="0" x2="1" y2="1">`
    );
    // No rarity is upstream's plain .ss-grad, the common gradient.
    expect(renderToString({ icon: ssLeg, gradient: true })).toContain(
      `id="ss-grad-common"`
    );
    expect(renderToString({ set: "leg", gradient: true })).not.toContain(
      "<defs>"
    );
  });
});

describe("sharedDefs", () => {
  it("holds every gradient an inline icon can point at, so one copy placed first serves them all", () => {
    const markup = serialize(sharedDefs());
    expect(markup).toMatch(
      /^<svg class="ss-defs" width="0" height="0" aria-hidden="true"><defs>/
    );
    for (const name of [
      "common",
      "uncommon",
      "rare",
      "mythic",
      "timeshifted",
      "foil"
    ]) {
      expect(markup).toContain(`<linearGradient id="ss-grad-${name}"`);
    }
    // The same gradient as the icon's own copy, so it paints the same whichever the browser finds first.
    expect(markup).toContain(
      serialize(
        iconElement({ icon: ssLeg, gradient: true, rarity: "r" })
          .children[0] as never
      ).slice("<defs>".length, -"</defs>".length)
    );
  });
});

describe("propNames", () => {
  it("lists exactly the props iconElement reads, so wrappers can pass everything else through as attributes", () => {
    // One sample per listed prop: the type requires an entry for each name, and each one must change the markup, so nothing is listed that is not read.
    const samples: { [Name in (typeof propNames)[number]]: KeyruneProps } = {
      set: { set: "afr" },
      icon: { icon: ssLeg },
      sprite: { set: "leg", sprite: "/s.svg" },
      rarity: { set: "leg", rarity: "r" },
      size: { set: "leg", size: "2x" },
      fixed: { set: "leg", fixed: true },
      gradient: { set: "leg", gradient: true },
      foil: { set: "leg", foil: true },
      title: { set: "leg", title: "Legends" },
      class: { set: "leg", class: "mine" }
    };
    expect(Object.keys(samples)).toEqual([...propNames]);
    const base = renderToString({ set: "leg" });
    expect(
      propNames.filter((name) => renderToString(samples[name]) === base)
    ).toEqual([]);
  });
});
