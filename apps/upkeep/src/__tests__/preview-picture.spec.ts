import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import { createElement } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import { isDark, startPainter, type Painter } from "../preview-picture.tsx";

const wasm = readFileSync(
  join(
    dirname(createRequire(import.meta.url).resolve("@takumi-rs/wasm")),
    "../pkg/takumi_wasm_bg.wasm"
  )
);

let painter: Painter;

/** Half of a picture, of one colour. */
const half = (background: string) =>
  createElement("div", { style: { flexGrow: 1, background } });

/** Art of Scryfall's crop's proportions, `top` over its upper half and `bottom` under it. */
const art = async (top: string, bottom = top): Promise<Uint8Array> => {
  const { node } = await fromJsx(
    createElement(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          width: "100%",
          height: "100%"
        }
      },
      half(top),
      half(bottom)
    )
  );
  return painter.renderer.render(node, {
    width: 626,
    height: 457,
    format: "png"
  });
};

describe("whether the picture is drawn dark", () => {
  beforeAll(async () => {
    painter = await startPainter(wasm);
  });

  // Dark words on dark art would be lost where the wash is thin; light art keeps the light page the rest of the app has.
  it("is dark for dark art and light for light art", async () => {
    await expect(isDark(painter.renderer, await art("#1b2430"))).resolves.toBe(
      true
    );
    await expect(isDark(painter.renderer, await art("#d8e4ee"))).resolves.toBe(
      false
    );
  });

  // The deck's name and its curve are at the top, where the wash lets the art through most: what is under the list, washed out, does not decide.
  it("goes by the top of the art, where the name is", async () => {
    await expect(
      isDark(painter.renderer, await art("#1b2430", "#f4f6f8"))
    ).resolves.toBe(true);
    await expect(
      isDark(painter.renderer, await art("#f4f6f8", "#1b2430"))
    ).resolves.toBe(false);
  });
});
