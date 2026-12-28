import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import { createElement } from "react";
import { beforeAll, describe, expect, it } from "vitest";
import type { Preview } from "../preview.ts";
import {
  Cover,
  drawPreview,
  isDark,
  startPainter,
  type Painter
} from "../preview-picture.tsx";

const wasm = readFileSync(
  join(
    dirname(createRequire(import.meta.url).resolve("@takumi-rs/wasm")),
    "../pkg/takumi_wasm_bg.wasm"
  )
);

let painter: Painter;

/** A part of a picture, of one colour, `share` of its height. */
const part = (background: string, share: number) =>
  createElement("div", { style: { flexGrow: share, background } });

/** Art of Scryfall's crop's proportions, `top` over the upper `split` of it and `bottom` under it. */
const art = async (
  top: string,
  bottom = top,
  split = 0.5
): Promise<Uint8Array> => {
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
      part(top, split),
      part(bottom, 1 - split)
    )
  );
  return painter.renderer.render(node, {
    width: 626,
    height: 457,
    format: "png"
  });
};

/** Art as Scryfall crops a planeswalker's: the card's frame, black, 3.6% in from each side, and between `top` over the upper 2% and `rest` under it. */
const framedArt = async (top: string, rest: string): Promise<Uint8Array> => {
  const { node } = await fromJsx(
    createElement(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          width: "100%",
          height: "100%",
          background: "#000000",
          padding: "0 23px"
        }
      },
      part(top, 0.02),
      part(rest, 0.98)
    )
  );
  return painter.renderer.render(node, {
    width: 626,
    height: 457,
    format: "png"
  });
};

const [WIDE, TALL] = [240, 123];

/** The colours of the art as the picture shows it, at the picture's proportions: each of `at`, a place in it as shares of its width and height. */
const shown = async (
  crop: Uint8Array,
  framed: boolean,
  at: [number, number][]
): Promise<string[]> => {
  const { node } = await fromJsx(
    createElement(
      "div",
      {
        style: {
          display: "flex",
          position: "relative",
          width: "100%",
          height: "100%",
          overflow: "hidden"
        }
      },
      createElement(Cover, { framed })
    )
  );
  const pixels = await painter.renderer.render(node, {
    width: WIDE,
    height: TALL,
    format: "raw",
    images: [{ src: "cover", data: crop }]
  });
  return at.map(([x, y]) => {
    const from =
      (Math.round(y * (TALL - 1)) * WIDE + Math.round(x * (WIDE - 1))) * 4;
    return [...pixels.subarray(from, from + 3)]
      .map((channel) => channel.toString(16).padStart(2, "0"))
      .join("");
  });
};

describe("the art of a card whose frame is in the corners of its crop", () => {
  beforeAll(async () => {
    painter = await startPainter(wasm);
  });

  const corners: [number, number][] = [
    [0, 0],
    [1, 0],
    [0, 0.5],
    [1, 0.5]
  ];

  // Scryfall's crop of a planeswalker's art is a rectangle around a box that is narrower at its top, so the card's black frame is down the sides of it. Shown whole, a deck whose cover is a planeswalker has dark corners on its link picture, which read as a fault in the picture.
  it("is shown without its sides, where the frame is", async () => {
    const crop = await framedArt("#3060c0", "#3060c0");

    await expect(shown(crop, true, corners)).resolves.toEqual(
      corners.map(() => "3060c0")
    );
    // Art that is not framed is all art, and all of its width is shown.
    await expect(shown(crop, false, [[0, 0]])).resolves.toEqual(["000000"]);
  });

  // What a card's art is of is more often at its top, which is why the picture keeps the top and cuts the foot. The frame is not along the top, so none of the top is given up to be rid of it: drawn larger about its middle, such art loses the top of a head, as a planeswalker whose eyes are at the top of its art lost them.
  it("keeps its top", async () => {
    const crop = await framedArt("#30c060", "#3060c0");

    await expect(shown(crop, true, [[0.5, 0]])).resolves.toEqual(["30c060"]);
  });
});

const previewOver = (framed: boolean): Preview => ({
  name: "Simic Flash",
  summary: "60 cards",
  commanders: [],
  list: { columns: [] },
  legal: [],
  cards: [],
  cover: {
    name: "Nissa, Who Shakes the World",
    artist: "Chris Rallis",
    url: "https://cards.scryfall.io/art/front/f/8/nissa.webp?1",
    ...(framed ? { framed: true as const } : {})
  }
});

/** How light the picture's upper left corner is, from 0 to 255: the mean of the three channels of its first pixel. */
const cornerOf = async (jpeg: Uint8Array): Promise<number> => {
  const { node } = await fromJsx(
    createElement("img", {
      src: "picture",
      style: { width: "100%", height: "100%" }
    })
  );
  const pixels = await painter.renderer.render(node, {
    width: 1200,
    height: 630,
    format: "raw",
    images: [{ src: "picture", data: jpeg }]
  });
  return (pixels[0]! + pixels[1]! + pixels[2]!) / 3;
};

describe("a deck's picture over the art of a planeswalker", () => {
  beforeAll(async () => {
    painter = await startPainter(wasm);
  });

  // The picture is where the frame was noticed: a link to a deck led by Nissa unfurled with a black wedge in each upper corner. It is the view of the deck that says the art is framed, and the picture has to act on it; the same art said to be all art is drawn whole, wedges and all.
  it("has no black in its corners, where the art is said to have the card's frame", async () => {
    const crop = await framedArt("#b0c8e8", "#b0c8e8");

    await expect(
      cornerOf(await drawPreview(painter, previewOver(true), crop))
    ).resolves.toBeGreaterThan(128);
    await expect(
      cornerOf(await drawPreview(painter, previewOver(false), crop))
    ).resolves.toBeLessThan(64);
  });
});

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

  // The art is wider than Scryfall's crop is, so some of its height is cut: from its foot, since what a card's art is of is more often at its top, and a head cut off at the top looks wrong. Dark art only along its top 30% is most of the top half of what is kept from the top, and under half of what a crop from the middle would keep.
  it("keeps the top of the art", async () => {
    await expect(
      isDark(painter.renderer, await art("#1b2430", "#f4f6f8", 0.3))
    ).resolves.toBe(true);
  });
});
