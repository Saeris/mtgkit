import { identifier } from "@mtgkit/icon-pipeline";
import { describe, expect, it } from "vite-plus/test";
import * as iconExports from "../generated/icons";
import {
  msAbilityFlying,
  msLoyaltyUp,
  msMulticolor,
  msS,
  msW,
  msWu
} from "../generated/icons";
import { boxes, numerals } from "../generated/layouts";
import {
  gradients,
  iconElement,
  propNames,
  renderToString,
  resolveSymbol,
  serialize,
  sharedDefs,
  type IconData,
  type ManaProps,
  type SvgElement
} from "../index";

const circle =
  "M665.6 0A665.6 665.6 0 0 1 1331.2 665.6A665.6 665.6 0 0 1 665.6 1331.2A665.6 665.6 0 0 1 0 665.6A665.6 665.6 0 0 1 665.6 0Z";

/** Every element below `root`, depth first. */
const descendants = (root: SvgElement): SvgElement[] =>
  root.children.flatMap((child) =>
    typeof child === "string" ? [] : [child, ...descendants(child)]
  );
const tags = (props: ManaProps) =>
  descendants(iconElement(props)).map(({ tag }) => tag);
const uses = (props: ManaProps) =>
  descendants(iconElement(props))
    .filter(({ tag }) => tag === "use")
    .map(({ attributes }) => attributes);
const fills = (props: ManaProps) =>
  descendants(iconElement(props))
    .filter(({ tag }) => tag === "path")
    .map(({ attributes }) => /--ms-[\w-]+/.exec(attributes.fill ?? "")?.[0]);

describe("renderToString", () => {
  it("renders a symbol as a decorative <use> of the default sprite", () => {
    expect(renderToString({ symbol: "w" })).toBe(
      `<svg class="ms ms-w" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><use href="/mana.svg#ms-w"></use></svg>`
    );
  });

  it("maps every v1 prop to upstream's classes, in a fixed order", () => {
    expect(
      iconElement({
        symbol: "loyalty-up",
        size: "2x",
        cost: true,
        shadow: true,
        half: true,
        fixed: true,
        loyalty: 3,
        class: "mine",
        sprite: "/assets/s.svg"
      }).attributes.class
    ).toBe(
      "ms ms-loyalty-up ms-2x ms-cost ms-shadow ms-half ms-fw ms-loyalty-3 mine"
    );
  });

  it("draws a cost as upstream's circle with the glyph centred, coloured by mana.css through --ms-cost", () => {
    expect(renderToString({ symbol: "w", cost: true })).toBe(
      `<svg class="ms ms-w ms-cost" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="${circle}"></path><use href="/mana.svg#ms-w" x="153.6" y="179.2" width="1024" height="1024"></use></svg>`
    );
  });

  it("splits a hybrid cost into two halves along the diagonal, each glyph small in its corner", () => {
    expect(fills({ symbol: "wu", cost: true })).toEqual([
      "--ms-split-bottom",
      "--ms-split-top"
    ]);
    expect(uses({ symbol: "wu", cost: true })).toEqual([
      {
        href: "/mana.svg#ms-w",
        x: "157.7",
        y: "195.58",
        width: "563.2",
        height: "563.2"
      },
      {
        href: "/mana.svg#ms-u",
        x: "563.2",
        y: "691.2",
        width: "563.2",
        height: "563.2"
      }
    ]);
  });

  it("scales a Phyrexian cost's glyph as upstream's transform does", () => {
    expect(uses({ symbol: "wp", cost: true })).toEqual([
      {
        href: "/mana.svg#ms-wp",
        x: "51.2",
        y: "76.8",
        width: "1228.8",
        height: "1228.8"
      }
    ]);
    // A split Phyrexian cost draws the Phyrexian glyph twice, small.
    expect(
      uses({ symbol: "rgp", cost: true }).map(({ href, width }) => [
        href,
        width
      ])
    ).toEqual([
      ["/mana.svg#ms-h", "675.84"],
      ["/mana.svg#ms-h", "675.84"]
    ]);
  });

  it("draws a snow cost's two glyphs with upstream's colours and halo", () => {
    expect(uses({ symbol: "s", cost: true })).toEqual([
      expect.objectContaining({ color: "#fff", stroke: "#fff" }),
      expect.objectContaining({ color: "#333" })
    ]);
  });

  it("makes shadow imply a cost and draws the two shadows under the circle", () => {
    expect(fills({ symbol: "r", shadow: true })).toEqual([
      "--ms-shadow",
      "--ms-shadow",
      "--ms-cost"
    ]);
    const [first] = descendants(iconElement({ symbol: "r", shadow: true }));
    expect(first!.attributes.d).toMatch(/^M604\.16 71\.68A/);
  });

  it("keeps the right half of a symbol and cuts the drawing with a nested <svg>", () => {
    expect(renderToString({ symbol: "w", half: true })).toBe(
      `<svg class="ms ms-w ms-half" viewBox="0 0 691.2 1024" height="1em" aria-hidden="true"><svg width="691.2" height="1024"><use href="/mana.svg#ms-w" x="-665.6" y="0" width="1024" height="1024"></use></svg></svg>`
    );
    const halfCost = iconElement({ symbol: "w", cost: true, half: true });
    expect(halfCost.attributes.viewBox).toBe(`0 0 ${boxes.half.width} 1331.2`);
    expect(tags({ symbol: "w", cost: true, half: true })).toEqual([
      "path",
      "svg",
      "use"
    ]);
  });

  it("writes loyalty numbers as paths of Mana's numerals, two-digit ones included", () => {
    const element = iconElement({ symbol: "loyalty-up", loyalty: 12 });
    const paths = descendants(element).filter(({ tag }) => tag === "path");
    expect(paths.map(({ attributes }) => attributes.d)).toEqual(
      ["+", "1", "2"].map((char) => numerals[char]!.d)
    );
    expect(paths[0]!.attributes.fill).toBe(
      "env(--ms-number, var(--ms-number, #fff))"
    );
    expect(paths[0]!.attributes.stroke).toBe("none");
    expect(
      descendants(iconElement({ symbol: "loyalty-down", loyalty: 7 }))
        .filter(({ tag }) => tag === "path")
        .map(({ attributes }) => attributes.d)
    ).toEqual(["-", "7"].map((char) => numerals[char]!.d));
    expect(tags({ symbol: "loyalty-start", loyalty: 20 })).toEqual([
      "use",
      "path",
      "path"
    ]);
  });

  it("writes no number where upstream has none, and only the class on other symbols or numbers", () => {
    expect(tags({ symbol: "loyalty-zero", loyalty: 3 })).toEqual(["use"]);
    expect(tags({ symbol: "w", loyalty: 3 })).toEqual(["use"]);
    expect(
      iconElement({ symbol: "loyalty-up", loyalty: 21 }).attributes.class
    ).toBe("ms ms-loyalty-up");
  });

  it("centres the drawing in the fixed width, and makes a fixed cost upstream's 1em pill", () => {
    expect(uses({ symbol: "100", fixed: true })).toEqual([
      {
        href: "/mana.svg#ms-100",
        x: "-408.5",
        y: "0",
        width: "1841",
        height: "1024"
      }
    ]);
    expect(
      iconElement({ symbol: "w", cost: true, fixed: true }).attributes.viewBox
    ).toBe("0 0 1024 1331.2");
  });

  it("leaves sizes, duo layers and frames to the stylesheet's classes", () => {
    expect(renderToString({ symbol: "w", size: "6x" })).toContain(
      `class="ms ms-w ms-6x"`
    );
    expect(renderToString({ symbol: "dfc-day", class: "ms-dfc" })).toBe(
      `<svg class="ms ms-dfc-day ms-dfc" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><use href="/mana.svg#ms-dfc-day"></use></svg>`
    );
    expect(
      iconElement({ symbol: "w", size: "7x" as never }).attributes.class
    ).toBe("ms ms-w");
  });

  it("names the icon when given a title, and hides it otherwise", () => {
    expect(renderToString({ symbol: "w", title: "{W} <white>" })).toBe(
      `<svg class="ms ms-w" viewBox="0 0 1024 1024" height="1em" role="img" aria-label="{W} &lt;white&gt;"><title>{W} &lt;white&gt;</title><use href="/mana.svg#ms-w"></use></svg>`
    );
  });

  it("draws an alias's icon but keeps the class the caller asked for", () => {
    expect(renderToString({ symbol: "energy" })).toBe(
      `<svg class="ms ms-energy" viewBox="${resolveSymbol("e")!.viewBox}" height="1em" aria-hidden="true"><use href="/mana.svg#ms-e"></use></svg>`
    );
  });

  it("accepts codes in any case, as card data has them", () => {
    expect(renderToString({ symbol: "W", cost: true })).toBe(
      renderToString({ symbol: "w", cost: true })
    );
    expect(resolveSymbol("2W")?.code).toBe("2w");
  });

  it("reads card notation, so a cost from card data can be passed as it is", () => {
    const notation = {
      "{W}": "w",
      "{X}": "x",
      "{10}": "10",
      "{W/U}": "wu",
      "{2/W}": "2w",
      "{C/W}": "cw",
      "{W/P}": "wp",
      "{G/W/P}": "gwp",
      "{S}": "s",
      "{C}": "c",
      "{T}": "tap",
      "{Q}": "untap",
      "{E}": "e",
      "{∞}": "infinity",
      "{½}": "1-2",
      "{CHAOS}": "chaos",
      "{PW}": "planeswalker",
      "{A}": "acorn",
      "{TK}": "tk",
      "W/U": "wu",
      "g/w/p": "gwp"
    };
    for (const [written, code] of Object.entries(notation)) {
      expect([written, resolveSymbol(written)?.code]).toEqual([written, code]);
    }
    expect(renderToString({ symbol: "{W/U}", cost: true })).toBe(
      renderToString({ symbol: "wu", cost: true })
    );
  });

  it("does not read card notation into a different symbol", () => {
    // `1/2` is a half, not twelve; a brace-only name is not a code without its braces.
    expect(resolveSymbol("1/2")?.code).toBe("1-2");
    expect(resolveSymbol("12")?.code).toBe("12");
    expect(resolveSymbol("t")).toBeUndefined();
    // A half symbol (`{HW}`) is `half` on its colour, not a symbol of its own.
    expect(resolveSymbol("{HW}")).toBeUndefined();
    expect(resolveSymbol("{W}{U}")).toBeUndefined();
  });

  it("takes a missing symbol while card data loads, or a number from a template, without throwing", () => {
    expect(resolveSymbol(undefined)).toBeUndefined();
    const card = undefined as { cost?: string } | undefined;
    expect(renderToString({ symbol: card?.cost })).toBe(
      renderToString({ symbol: "not a symbol" })
    );
    expect(renderToString({ symbol: 2 as never })).toBe(
      renderToString({ symbol: "2" })
    );
    expect(() => renderToString({ symbol: null as never })).not.toThrow();
    expect(() => resolveSymbol({} as never)).not.toThrow();
  });

  it("uses a number as a title's digits, and treats an empty or missing title as decorative", () => {
    expect(renderToString({ symbol: "w", title: 5 as never })).toContain(
      `aria-label="5"><title>5</title>`
    );
    expect(renderToString({ symbol: "w", title: 0 as never })).toContain(
      `aria-label="0"`
    );
    for (const title of ["", null, Number.NaN, {}]) {
      expect(
        iconElement({ symbol: "w", title: title as never }).attributes
      ).toMatchObject({ "aria-hidden": "true" });
    }
  });

  it("draws nothing for a code it does not know, and does not throw", () => {
    expect(renderToString({ symbol: "not a symbol" })).toBe(
      `<svg class="ms" viewBox="0 0 0 1024" width="0" height="1em" aria-hidden="true"></svg>`
    );
    expect(tags({ symbol: "nope", cost: true })).toEqual(["path"]);
  });
});

describe("inline mode", () => {
  it("renders an icon's layers as paths carrying their paints", () => {
    expect(renderToString({ icon: msW })).toBe(
      `<svg class="ms ms-w" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><path fill="env(--ms-fill, var(--ms-fill, currentColor))" d="${msW.layers[0]!.d}"></path></svg>`
    );
    expect(fills({ icon: msMulticolor })).toEqual(["--ms-fill", "--ms-inner"]);
  });

  it("lays costs out as sprite mode does, moving each layer back from its place in the icon", () => {
    const groups = descendants(iconElement({ icon: msWu, cost: true })).filter(
      ({ tag }) => tag === "g"
    );
    expect(groups.map(({ attributes }) => attributes.transform)).toEqual([
      "matrix(0.55 0 0 0.55 157.7 195.58)",
      `matrix(0.55 0 0 0.55 ${563.2 - 1024 * 0.55} 691.2)`
    ]);
    expect(
      descendants(iconElement({ icon: msS, cost: true }))
        .filter(({ tag }) => tag === "g")
        .map(({ attributes }) => attributes.color)
    ).toEqual(["#fff", "#333"]);
  });

  it("carries the gradient an `ms-mechanic` or `ms-grad` class uses", () => {
    expect(
      tags({ icon: msAbilityFlying, class: "ms-mechanic" }).slice(0, 3)
    ).toEqual(["defs", "linearGradient", "stop"]);
    expect(
      renderToString({
        icon: msMulticolor,
        class: "ms-duo ms-duo-color ms-grad"
      })
    ).toContain(`<linearGradient id="ms-grad-multicolor"`);
    expect(tags({ icon: msW })).toEqual(["path"]);
  });

  it("draws loyalty numbers too", () => {
    expect(tags({ icon: msLoyaltyUp, loyalty: 5 })).toEqual([
      "path",
      "path",
      "path"
    ]);
  });
});

/** The `<svg>`'s attributes, the boxes drawn around the symbol (paths with no layer paint), and how many glyphs are placed: what sprite and inline mode must agree on. */
const layerPaint = /^env\(--ms-(?:fill|unduo|duo|inner|overlay),/;
const summary = (root: SvgElement, duo: boolean) => {
  const all = descendants(root);
  const glyphPaths = (element: SvgElement): SvgElement[] =>
    descendants(element).filter(
      ({ tag, attributes }) =>
        tag === "path" && layerPaint.test(attributes.fill ?? "")
    );
  // A glyph is a <use>, a <g> of an icon's layers, or the layers drawn unmoved. With `ms-duo`, mana.css hides the `symbol-unduo` paint, so a glyph drawn only in it is not drawn.
  const visible = (paths: SvgElement[]): boolean =>
    paths.some(
      ({ attributes }) =>
        !(duo && attributes.fill!.startsWith("env(--ms-unduo"))
    );
  const groups = all.filter(({ tag }) => tag === "g");
  const loose = glyphPaths(root).filter(
    (path) => !groups.some((group) => group.children.includes(path))
  );
  return {
    attributes: root.attributes,
    boxes: all
      .filter(
        ({ tag, attributes }) =>
          tag === "path" && !layerPaint.test(attributes.fill ?? "")
      )
      .map(({ attributes }) => attributes),
    glyphs:
      all.filter(({ tag }) => tag === "use").length +
      groups.filter((group) => visible(glyphPaths(group))).length +
      (visible(loose) ? 1 : 0)
  };
};

const inline = (code: string): IconData =>
  (iconExports as Record<string, IconData>)[identifier("ms", code)]!;

describe("sprite and inline mode", () => {
  it("leave out the glyph `ms-duo` empties in a split cost, in both modes", () => {
    // Upstream's `.ms-duo::after { content: "" }` empties a hybrid's second glyph.
    expect(
      uses({ symbol: "wu", cost: true, class: "ms-duo" }).map(
        ({ href }) => href
      )
    ).toEqual(["/mana.svg#ms-w"]);
    const groups = descendants(
      iconElement({ icon: msWu, cost: true, class: "ms-duo" })
    ).filter(({ tag }) => tag === "g");
    expect(
      groups.map(({ children }) => (children[0] as SvgElement).attributes.fill)
    ).toEqual([
      "env(--ms-fill, var(--ms-fill, currentColor))",
      "env(--ms-unduo, var(--ms-unduo, env(--ms-fill, var(--ms-fill, currentColor))))"
    ]);
    // A split Phyrexian cost draws one glyph twice, from two layers: the second is the one hidden.
    expect(uses({ symbol: "rgp", cost: true, class: "ms-duo" })).toHaveLength(
      1
    );
  });

  it("agree on the box, the boxes drawn around the symbol and the glyphs placed, across a sample of symbols and props", () => {
    const codes = [
      "w",
      "wu",
      "2w",
      "wp",
      "rgp",
      "gwp",
      "s",
      "100",
      "1-2",
      "multicolor",
      "loyalty-up",
      "level",
      "tap"
    ];
    const variants: Omit<ManaProps, "symbol" | "icon" | "sprite">[] = [
      {},
      { cost: true },
      { shadow: true },
      { half: true },
      { cost: true, half: true },
      { fixed: true },
      { cost: true, fixed: true },
      { cost: true, class: "ms-duo" },
      { class: "ms-duo ms-duo-color" },
      { loyalty: 3, size: "2x" }
    ];
    for (const code of codes) {
      for (const variant of variants) {
        const duo = variant.class?.includes("ms-duo") === true;
        expect([
          code,
          variant,
          summary(iconElement({ symbol: code, ...variant }), duo)
        ]).toEqual([
          code,
          variant,
          summary(iconElement({ icon: inline(code), ...variant }), duo)
        ]);
      }
    }
  });
});

describe("sharedDefs", () => {
  it("holds one copy of every gradient, out of the layout and hidden from assistive technology", () => {
    const defs = sharedDefs();
    expect(defs.attributes).toEqual({
      class: "ms-defs",
      width: "0",
      height: "0",
      "aria-hidden": "true"
    });
    expect(
      descendants(defs)
        .filter(({ tag }) => tag === "linearGradient")
        .map(({ attributes }) => attributes.id)
    ).toEqual(Object.values(gradients).map(({ id }) => id));
    expect(serialize(defs)).toMatch(/^<svg class="ms-defs"[^>]*><defs>/);
  });
});

describe("propNames", () => {
  it("lists every prop iconElement reads: each one changes the output", () => {
    const base: ManaProps = { symbol: "loyalty-up" };
    const samples: { [Name in (typeof propNames)[number]]: ManaProps } = {
      symbol: { symbol: "w" },
      icon: { icon: msLoyaltyUp },
      sprite: { symbol: "loyalty-up", sprite: "/other.svg" },
      size: { symbol: "loyalty-up", size: "2x" },
      fixed: { symbol: "loyalty-up", fixed: true },
      cost: { symbol: "loyalty-up", cost: true },
      shadow: { symbol: "loyalty-up", shadow: true },
      half: { symbol: "loyalty-up", half: true },
      loyalty: { symbol: "loyalty-up", loyalty: 3 },
      title: { symbol: "loyalty-up", title: "Loyalty" },
      class: { symbol: "loyalty-up", class: "mine" }
    };
    expect(Object.keys(samples).toSorted()).toEqual([...propNames].toSorted());
    for (const [name, props] of Object.entries(samples)) {
      expect([name, renderToString(props)]).not.toEqual([
        name,
        renderToString(base)
      ]);
    }
  });
});
