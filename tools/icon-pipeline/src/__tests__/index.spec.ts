import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { optimize } from "svgo";
import { afterAll, describe, expect, it } from "vite-plus/test";
import {
  assembleIcon,
  diffFiles,
  identifier,
  optimizePaths,
  pathBounds,
  readSvgFile,
  readSvgFont,
  renderIconFile,
  renderIconsCss,
  renderIconsModule,
  renderSprite,
  writeFiles,
  type Family,
  type Glyph
} from "../index";
import { assertBounds } from "../sources";

// A unit circle of radius 10 around (20, 16), drawn as four cubics the way font tools write circles.
const k = 5.523;
const circle = `M10 16C10 ${16 - k} ${20 - k} 6 20 6S30 ${16 - k} 30 16S${20 + k} 26 20 26S10 ${16 + k} 10 16Z`;

const family: Family = {
  prefix: "xx",
  paints: {
    base: { fill: "env(--xx-fill, var(--xx-fill, currentColor))" },
    inner: {
      fill: "env(--xx-inner, var(--xx-inner, env(--xx-fill, var(--xx-fill, currentColor))))",
      stroke: "none"
    }
  },
  rootAttributes: { "stroke-width": "3" },
  defs: `<linearGradient id="xx-grad"><stop offset="0" stop-color="#000"/></linearGradient>`,
  notice: "Test icons -- not real"
};

const glyph = (width: number, paths: string[], height = 32): Glyph => ({
  source: "test",
  width,
  height,
  paths
});

describe("pathBounds", () => {
  it("measures a curve's extent, not its control points", () => {
    // The control points of the circle reach beyond it on every side; the circle itself spans 10..30 × 6..26.
    const [x0, y0, x1, y1] = pathBounds(circle);
    expect(
      [x0, y0, x1, y1].map((value) => Math.round(value * 100) / 100)
    ).toEqual([10, 6, 30, 26]);
  });

  it("follows relative commands and smooth-curve reflections", () => {
    expect(pathBounds("m2 3h4v5l-1 1z")).toEqual([2, 3, 6, 9]);
  });

  it("measures arcs by their sweep", () => {
    // A half circle of radius 5 from (0, 5) to (10, 5) bulging upwards reaches y = 0.
    const [, y0] = pathBounds("M0 5A5 5 0 0 1 10 5");
    expect(y0).toBeCloseTo(0, 2);
  });

  it("reads arc flags written without separators, as optimisers write them", () => {
    // `0110 0` is the flags 0 and 1, then the end point 10 0: a half circle of radius 5 from (10, 10) to (20, 10), bulging up to y = 5.
    const bounds = pathBounds("M10 10a5 5 0 0110 0");
    expect(bounds.map((value) => Math.round(value * 100) / 100)).toEqual([
      10, 5, 20, 10
    ]);
  });

  it("throws on path data it cannot read instead of returning NaN, which every bounds check would let through", () => {
    expect(() => pathBounds("M10 10a5 5 0 2 1 10 0")).toThrow(/argument 4/);
    expect(() => pathBounds("M10 10L5")).toThrow(/argument 2/);
    expect(() => pathBounds("M0 0z 5 5")).toThrow(/after "z"/);
  });
});

describe("assertBounds", () => {
  it("fails on bounds it cannot compare, since a NaN comparison is false and would pass a drawing that lost its subpaths", () => {
    expect(() =>
      assertBounds("test", [Number.NaN, 0, 10, 10], ["M0 0h10v10H0z"], 32)
    ).toThrow(/cannot measure/);
    expect(() =>
      assertBounds("test", [0, 0, 10, 10], ["M0 0h10v10H0z"], 32)
    ).not.toThrow();
  });
});

describe("optimizePaths", () => {
  it("keeps a circle drawn as curves (SVGO's arc conversion once turned one into an empty arc)", () => {
    const [d] = optimizePaths(
      `<svg xmlns="http://www.w3.org/2000/svg"><path d="${circle}"/></svg>`,
      "circle",
      2
    );
    expect(d).not.toMatch(/[aA]/);
    expect(pathBounds(d!).map((value) => Math.round(value))).toEqual([
      10, 6, 30, 26
    ]);
  });

  it("starts every path with an absolute moveto, so paths can be concatenated", () => {
    const paths = optimizePaths(
      `<svg xmlns="http://www.w3.org/2000/svg"><path d="M1 1h2v2z"/><path fill="red" d="M10 10l2 0 0 2z"/></svg>`,
      "two",
      2
    );
    expect(paths.every((d) => d.startsWith("M"))).toBe(true);
    // Concatenated, the second path still sits at 10..12, not relative to the end of the first.
    expect(pathBounds(paths.join(""))).toEqual([1, 1, 12, 12]);
  });

  it("applies a transform to the path data", () => {
    const [d] = optimizePaths(
      `<svg xmlns="http://www.w3.org/2000/svg"><path transform="matrix(1 0 0 -1 0 10)" d="M0 0h4v4H0z"/></svg>`,
      "flip",
      2
    );
    expect(pathBounds(d!)).toEqual([0, 6, 4, 10]);
  });
});

describe("readers", () => {
  const temp = mkdtempSync(join(tmpdir(), "icon-pipeline-"));
  afterAll(() => rmSync(temp, { recursive: true, force: true }));

  it("reads an IcoMoon SVG export's advance box and paths", () => {
    const file = join(temp, "box.svg");
    writeFileSync(
      file,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 32"><title>box</title><path fill="#444" d="M2 2h24v28H2z"/></svg>`
    );
    const read = readSvgFile(file);
    expect([read.width, read.height]).toEqual([28, 32]);
    expect(pathBounds(read.paths.join(""))).toEqual([2, 2, 26, 30]);
  });

  it("flips font glyphs into SVG coordinates on the requested em, with every glyph name", () => {
    const file = join(temp, "font.svg");
    writeFileSync(
      file,
      `<svg xmlns="http://www.w3.org/2000/svg"><defs><font id="f" horiz-adv-x="1024"><font-face units-per-em="1024" ascent="960" descent="-64"/>
<glyph unicode="&#x20;" horiz-adv-x="512" d=""/>
<glyph unicode="&#xe600;" glyph-name="a, alias" horiz-adv-x="512" d="M0 0h512v960H0z"/>
<glyph unicode="&#xe601;" glyph-name="b" d="M0 -64h1024v1024H0z"/></font></defs></svg>`
    );
    const font = readSvgFont(file, { emHeight: 1024, precision: 0 });
    expect([...font.keys()]).toEqual(["e600", "e601"]);
    const a = font.get("e600")!;
    expect(a.names).toEqual(["a", "alias"]);
    // The ascent (960) is the top of the em; the baseline (0) lands 960 units down.
    expect([a.glyph.width, a.glyph.height]).toEqual([512, 1024]);
    expect(pathBounds(a.glyph.paths.join(""))).toEqual([0, 0, 512, 960]);
    // Scaled to IcoMoon's 32-unit em by default.
    expect(
      pathBounds(readSvgFont(file).get("e601")!.glyph.paths.join(""))
    ).toEqual([0, 0, 32, 32]);
  });

  it("keys glyphs by their one character, skipping ligatures that reach a glyph by typed text", () => {
    const file = join(temp, "ligatures.svg");
    writeFileSync(
      file,
      `<svg xmlns="http://www.w3.org/2000/svg"><defs><font id="f" horiz-adv-x="1000"><font-face units-per-em="1000" ascent="800" descent="-200"/>
<glyph unicode="{w}" glyph-name="w" d="M0 0h500v500H0z"/>
<glyph unicode="&#xea91;&#x2b;" glyph-name="pair" d="M0 0h500v500H0z"/>
<glyph unicode="3" glyph-name="three" horiz-adv-x="552" d="M0 0h500v500H0z"/>
<glyph unicode="&#xe600;" glyph-name="w" d="M0 0h500v500H0z"/></font></defs></svg>`
    );
    const font = readSvgFont(file, { emHeight: 1000, precision: 0 });
    expect([...font.keys()]).toEqual(["33", "e600"]);
    expect(font.get("33")!.glyph.width).toBe(552);
  });
});

describe("assembleIcon", () => {
  it("uses the base glyph's advance box as the viewBox, whatever the layers draw", () => {
    const icon = assembleIcon({
      code: "duo",
      name: "Duo",
      base: glyph(24, ["M0 0h24v32H0z"]),
      // The inner layer overhangs the advance box; upstream lays out the advance, so the box does not grow.
      layers: [
        { role: "base", glyph: glyph(24, ["M0 0h24v32H0z"]) },
        { role: "inner", glyph: glyph(24, ["M-2 4h30v8H-2z", "M4 20h4v4H4z"]) }
      ]
    });
    expect(icon.viewBox).toEqual([0, 0, 24, 32]);
    expect(icon.layers.map(({ role }) => role)).toEqual(["base", "inner"]);
    expect(icon.layers[1]!.d).toBe("M-2 4h30v8H-2zM4 20h4v4H4z");
  });

  it("refuses layers drawn on a different em", () => {
    expect(() =>
      assembleIcon({
        code: "x",
        name: "X",
        base: glyph(32, ["M0 0h1v1z"]),
        layers: [{ role: "base", glyph: glyph(32, ["M0 0h1v1z"], 1024) }]
      })
    ).toThrow(/1024 tall/);
  });
});

const icons = [
  assembleIcon({
    code: "10e",
    name: "Tenth",
    base: glyph(28, ["M0 0h28v32H0z"]),
    layers: [{ role: "base", glyph: glyph(28, ["M0 0h28v32H0z"]) }]
  }),
  assembleIcon({
    code: "sta-jpn",
    name: "Two */ layers",
    aliases: ["jpn"],
    base: glyph(32, ["M0 0h32v32H0z"]),
    layers: [
      { role: "base", glyph: glyph(32, ["M0 0h32v32H0z"]) },
      { role: "inner", glyph: glyph(32, ["M8 8h16v16H8z"]) }
    ]
  })
];

describe("renderSprite", () => {
  const sprite = renderSprite(icons, family);

  it("is well-formed XML", () => {
    expect(() => optimize(sprite, { plugins: [] })).not.toThrow();
  });

  it("has one symbol per icon, painted by role, for <use>", () => {
    expect(
      [...sprite.matchAll(/<symbol id="(?<id>[^"]+)"/g)].map(
        ({ groups }) => groups?.id
      )
    ).toEqual(["xx-10e", "xx-sta-jpn"]);
    // Paints stay presentation attributes: a <style> in the sprite would not reach <use> clones in Firefox.
    expect(sprite).toContain(
      `<symbol id="xx-sta-jpn" viewBox="0 0 32 32" overflow="visible"><path fill="env(--xx-fill, var(--xx-fill, currentColor))" d="M0 0h32v32H0z"/><path fill="env(--xx-inner, var(--xx-inner, env(--xx-fill, var(--xx-fill, currentColor))))" stroke="none" d="M8 8h16v16H8z"/></symbol>`
    );
    expect(sprite).not.toContain("<style");
  });

  it("gives each icon a view onto its own grid cell, for <img> and CSS images", () => {
    const uses = [
      ...sprite.matchAll(
        /<use href="#(?<code>[^"]+)" x="(?<x>\d+)" y="(?<y>\d+)" width="(?<width>[\d.]+)" height="(?<height>[\d.]+)"\/><view id="(?<view>[^"]+)" viewBox="(?<viewBox>[^"]+)"\/>/g
      )
    ];
    expect(uses.map(({ groups }) => groups?.code)).toEqual([
      "xx-10e",
      "xx-sta-jpn"
    ]);
    for (const { groups } of uses) {
      const { code, x, y, width, height, view, viewBox } = groups ?? {};
      expect(view).toBe(`${code}-view`);
      expect(viewBox).toBe(`${x} ${y} ${width} ${height}`);
    }
    // Cells do not touch: the second starts a quarter em past the widest icon.
    expect(uses[1]?.groups?.x).toBe("40");
  });

  it("carries the family's defs, root attributes and notice, with no `--` inside the comment", () => {
    expect(sprite).toContain(`<defs>${family.defs}</defs>`);
    expect(sprite).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[^"]+" stroke-width="3">/
    );
    expect(sprite).toContain("<!-- Test icons — not real -->");
  });

  it("fails on duplicate ids and unknown roles", () => {
    expect(() => renderSprite([icons[0]!, icons[0]!], family)).toThrow(
      /Duplicate sprite id "xx-10e"/
    );
    expect(() =>
      renderSprite(
        [{ ...icons[0]!, layers: [{ role: "nope", d: "M0 0" }] }],
        family
      )
    ).toThrow(/no paint for role "nope"/);
  });
});

describe("renderIconFile", () => {
  it("is a standalone 32px-tall SVG", () => {
    const file = renderIconFile(icons[0]!, family);
    expect(file).toMatch(
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 28 32" width="28" height="32" stroke-width="3">/
    );
    expect(() => optimize(file, { plugins: [] })).not.toThrow();
  });

  it("gives renderers that cannot read env() or var() each layer's plain fallback, and browsers the full paint in a <style>", () => {
    const file = renderIconFile(icons[1]!, family);
    // The attribute is what librsvg, Figma and other non-browser renderers draw: the base in the text colour, the optional layer hidden.
    expect(file).toContain(
      `<path data-role="base" fill="currentColor" d="M0 0h32v32H0z"/><path data-role="inner" fill="currentColor" stroke="none" d="M8 8h16v16H8z"/>`
    );
    // An author rule beats a presentation attribute, so a browser still reads linked parameters and custom properties; constant paints need no rule.
    expect(file).toContain(
      `<style>[data-role="base"]{fill:env(--xx-fill, var(--xx-fill, currentColor))}[data-role="inner"]{fill:env(--xx-inner, var(--xx-inner, env(--xx-fill, var(--xx-fill, currentColor))))}</style>`
    );
    expect(() => optimize(file, { plugins: [] })).not.toThrow();
  });
});

describe("renderIconsModule", () => {
  const module = renderIconsModule(icons, family, {
    typeName: "IconData",
    typeImport: "../types"
  });

  it("names icons with the prefix so codes starting with a digit are identifiers", () => {
    expect(identifier("ss", "10e")).toBe("ss10e");
    expect(identifier("ss", "sta-jpn")).toBe("ssStaJpn");
    expect(identifier("ms", "ability-flying")).toBe("msAbilityFlying");
    expect(identifier("ms", "1-2")).toBe("ms1_2");
    expect(identifier("ms", "12")).toBe("ms12");
  });

  it("exports one constant per icon and re-exports aliases, so unused icons tree-shake", () => {
    expect(module).toContain(
      `export const xx10e: IconData = {"code":"10e","name":"Tenth","viewBox":"0 0 28 32","layers":[{"role":"base","d":"M0 0h28v32H0z"}]};`
    );
    expect(module).toContain("export { xxStaJpn as xxJpn };");
    // A name containing a comment terminator cannot end the doc comment early.
    expect(module).toContain("/** Two *\\/ layers */");
  });

  it("fails when two codes produce the same identifier", () => {
    const clash = { ...icons[0]!, code: "sta_jpn", aliases: [] };
    expect(() =>
      renderIconsModule([icons[1]!, clash], family, {
        typeName: "T",
        typeImport: "t"
      })
    ).toThrow(/Duplicate identifier "xxStaJpn"/);
  });
});

describe("renderIconsCss", () => {
  const css = renderIconsCss(icons, family, {
    sprite: "sprite.svg",
    fallback: "10e"
  });

  it("points each icon's classes at its sprite view, sized by its aspect ratio, and skips <svg>", () => {
    expect(css).toContain(
      ".xx-sta-jpn:not(svg),.xx-jpn:not(svg){--xx-w:1;mask-image:url(sprite.svg#xx-sta-jpn-view);background-image:url(sprite.svg#xx-sta-jpn-view)}"
    );
    expect(css).toContain(".xx-10e:not(svg){--xx-w:0.875;");
  });

  it("draws the fallback for an element with no known icon class, without outranking icon classes", () => {
    expect(css).toContain(
      ":where(.xx:not(svg)){--xx-w:0.875;mask-image:url(sprite.svg#xx-10e-view)"
    );
    expect(() =>
      renderIconsCss(icons, family, { sprite: "s.svg", fallback: "nope" })
    ).toThrow(/fallback/);
  });
});

describe("writeFiles and diffFiles", () => {
  const temp = mkdtempSync(join(tmpdir(), "icon-pipeline-"));
  afterAll(() => rmSync(temp, { recursive: true, force: true }));

  it("replaces the folder exactly and reports what differs", () => {
    const dir = join(temp, "out");
    writeFiles(
      dir,
      new Map([
        ["a.txt", "a"],
        ["nested/b.txt", "b"]
      ])
    );
    expect(
      diffFiles(
        dir,
        new Map([
          ["a.txt", "a"],
          ["nested/b.txt", "b"]
        ])
      )
    ).toEqual([]);
    expect(
      diffFiles(
        dir,
        new Map([
          ["a.txt", "changed"],
          ["c.txt", "c"]
        ])
      )
    ).toEqual(["a.txt", "c.txt", "nested/b.txt"]);
    writeFiles(dir, new Map([["c.txt", "c"]]));
    expect(diffFiles(dir, new Map([["c.txt", "c"]]))).toEqual([]);
    // The folder that held only b.txt goes too.
    expect(existsSync(join(dir, "nested"))).toBe(false);
  });

  it("writes before it deletes, so a write that fails midway (Windows' EBUSY) leaves the previous output in place", () => {
    const dir = join(temp, "busy");
    writeFiles(
      dir,
      new Map([
        ["old.txt", "old"],
        ["blocked/inside.txt", "x"]
      ])
    );
    // `blocked` is a folder, so writing a file there fails like a locked file would.
    expect(() =>
      writeFiles(
        dir,
        new Map([
          ["blocked", "x"],
          ["new.txt", "new"]
        ])
      )
    ).toThrow();
    expect(readFileSync(join(dir, "old.txt"), "utf8")).toBe("old");
  });
});
