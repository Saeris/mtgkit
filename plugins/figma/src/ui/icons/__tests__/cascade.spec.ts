/**
 * The stylesheet replay behind the concrete colours. It must pick the value a browser would pick for the root `<svg>`, and refuse what it cannot model rather than guess.
 */

import { describe, expect, it } from "vite-plus/test";
import { computeStyle, parseStylesheet, resolveValue } from "../cascade.js";

const svg = (...classes: string[]) => ({
  classes: new Set(classes),
  attributes: new Set<string>()
});

const style = (css: string, ...classes: string[]): Map<string, string> =>
  computeStyle(parseStylesheet(css), svg(...classes));

describe("computeStyle", () => {
  it("lets a more specific rule win over a later one", () => {
    expect(
      style(".a.b { color: red } .a { color: blue }", "a", "b").get("color")
    ).toBe("red");
  });

  it("lets a later rule win a tie", () => {
    expect(
      style(".a { color: red } .b { color: blue }", "a", "b").get("color")
    ).toBe("blue");
  });

  it("matches any selector in a list", () => {
    expect(style(".x, .b { --c: 1 }", "b").get("--c")).toBe("1");
  });

  it("gives :where() no specificity and :is() its argument's", () => {
    expect(
      style(
        ".a.b { color: red } :where(.a.b.c) { color: blue }",
        "a",
        "b",
        "c"
      ).get("color")
    ).toBe("red");
    expect(
      style(".a:is(.b, .c) { color: red } .a.c { color: blue }", "a", "c").get(
        "color"
      )
    ).toBe("blue");
  });

  it("ignores rules for CSS image icons and pseudo-elements, which are not the <svg>", () => {
    expect(
      style(".a:not(svg) { color: red } .a::before { color: blue }", "a").has(
        "color"
      )
    ).toBe(false);
    expect(style("svg.a { color: green }", "a").get("color")).toBe("green");
  });

  it("skips the linked-parameters branch, which only styles CSS image icons", () => {
    expect(
      style(
        "@supports (link-parameters: param(--x, red)) { .a { color: red } } .a { --d: 2 }",
        "a"
      )
    ).toEqual(new Map([["--d", "2"]]));
  });

  it("reads the cores' layer, which holds their whole stylesheet, as if unlayered", () => {
    expect(
      style(
        "@layer mtgkit { .a.b { color: red } .a { color: blue; --d: 2 } @supports (link-parameters: param(--x, red)) { .a { color: green } } }",
        "a",
        "b"
      )
    ).toEqual(
      new Map([
        ["color", "red"],
        ["--d", "2"]
      ])
    );
  });

  it("refuses a stylesheet with rules both in and out of the layer, where the unlayered rules would win regardless of specificity", () => {
    expect(() =>
      parseStylesheet(
        "@layer mtgkit { .a.b { color: red } } .a { color: blue }"
      )
    ).toThrow(/layered and unlayered/iu);
  });

  it("refuses any other at-rule, which could change the winning colour", () => {
    expect(() =>
      parseStylesheet(
        "@media (prefers-color-scheme: dark) { .a { color: red } }"
      )
    ).toThrow(/unsupported at-rule/iu);
    expect(() =>
      parseStylesheet("@supports (x: y) { .a { color: red } }")
    ).toThrow(/unsupported at-rule/iu);
    expect(() => parseStylesheet("@layer icons { .a { color: red } }")).toThrow(
      /unsupported at-rule/iu
    );
  });

  it("refuses selectors it cannot evaluate on the root alone", () => {
    expect(() => style(".a .b { color: red }", "a")).toThrow(
      /unsupported selector/iu
    );
  });

  it("refuses !important rather than ignoring it", () => {
    expect(() => parseStylesheet(".a { color: red !important }")).toThrow(
      /important/iu
    );
  });
});

describe("resolveValue", () => {
  const props = new Map([
    ["--fill", "url(#g)"],
    ["--duo", "var(--fill, currentColor)"]
  ]);

  it("takes env()'s fallback, since importers have no linked parameters", () => {
    expect(resolveValue("env(--x, #fff)", props, "#000")).toBe("#fff");
  });

  it("reads custom properties through var(), following their own references", () => {
    expect(resolveValue("env(--duo, var(--duo, none))", props, "#000")).toBe(
      "url(#g)"
    );
    expect(
      resolveValue(
        "var(--unset, var(--also-unset, currentColor))",
        props,
        "#123"
      )
    ).toBe("#123");
  });

  it("refuses a reference with no value and no fallback", () => {
    expect(() => resolveValue("var(--unset)", props, "#000")).toThrow(
      /cannot resolve/iu
    );
  });
});
