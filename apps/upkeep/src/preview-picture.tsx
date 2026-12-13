// The picture a link to a deck unfurls with: 1200 × 630, the size every platform that shows a link's picture large takes (Open Graph's, X's summary_large_image, Discord's, Bluesky's). The deck's name and whose it is, its colours, size, the formats it is legal in, its mana curve and the cards it plays most, beside the art of the card that stands for it with the artist's name, which Scryfall asks for wherever the art is shown without its card. It is drawn by takumi on the server (durable-objects/account.ts), where a platform's crawler can fetch it, and not in a browser as the whole list's picture is (src/picture.tsx).
// The elements here are not rendered by React: takumi reads them as a description of the picture, which is why their styles are objects of the few properties takumi lays out.
import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff2?inline";
import inter600 from "@fontsource/inter/files/inter-latin-600-normal.woff2?inline";
import beleren from "@mtgkit/beleren/files/beleren-latin-700-normal.woff2?inline";
import { tint } from "@mtgkit/decklist-tile/view";
import { iconElement as keyruneElement } from "@mtgkit/keyrune";
import keyruneCss from "@mtgkit/keyrune/css?raw";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { iconElement as manaElement, resolveSymbol } from "@mtgkit/mana";
import manaCss from "@mtgkit/mana/css?raw";
import * as icons from "@mtgkit/mana/icons";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import { init, Renderer, type InitInput } from "@takumi-rs/wasm";
import type { ReactElement } from "react";
import {
  icon,
  parseStylesheet,
  type Rules
} from "../../../scripts/images/icon";
import { HEIGHT, WIDTH, type Preview } from "./preview.ts";

// The light palette of the repository's own images (scripts/images/shared.tsx), as the whole list's picture has it.
const ink = "#14283a";
const brand = "#284558";
const soft = "#4a6173";
const paper = "#f8fafc";
const hairline = "#d9e0e6";

const PAD = 56;
const BAND = 14;
const FOOT = 64;
const ART_WIDTH = 440;

const byCode = new Map(
  Object.values(icons).map((drawn) => [drawn.code, drawn])
);

/** A cost's symbols, `size` pixels high. One the icons do not have is left out. */
const Cost = ({
  codes,
  rules,
  size
}: {
  codes: readonly string[];
  rules: Rules;
  size: number;
}): ReactElement => (
  <div style={{ display: "flex", gap: Math.round(size / 8), fontSize: size }}>
    {codes.flatMap((code) => {
      const drawn = byCode.get(resolveSymbol(code)?.icon ?? "");
      return drawn
        ? [icon(manaElement({ icon: drawn, cost: true }), rules)]
        : [];
    })}
  </div>
);

/** The deck's mana curve, a bar for each mana value from 0 to 7 and more. */
const Curve = ({ curve }: { curve: readonly number[] }): ReactElement => {
  const tallest = Math.max(1, ...curve);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
      {curve.map((count, value) => (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 6,
            width: 40,
            height: 112,
            fontSize: 18,
            color: soft
          }}
        >
          <span style={{ fontSize: 16 }}>{count > 0 ? count : ""}</span>
          <div
            style={{
              width: "100%",
              height: Math.max(3, Math.round((count / tallest) * 64)),
              background: brand,
              borderRadius: 4
            }}
          />
          <span>{value === 7 ? "7+" : value}</span>
        </div>
      ))}
    </div>
  );
};

/** One of the cards the deck plays most, with its count and cost. */
const Card = ({
  card: { quantity, name, costs },
  rules
}: {
  card: Preview["cards"][number];
  rules: Rules;
}): ReactElement => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 12,
      height: 34,
      fontSize: 23
    }}
  >
    <span style={{ width: 26, flexShrink: 0, color: soft }}>{quantity}</span>
    <span
      style={{
        flexShrink: 1,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap"
      }}
    >
      {name}
    </span>
    <Cost codes={costs[0] ?? []} rules={rules} size={20} />
  </div>
);

/** The picture of `preview`. `art` says whether the cover's art could be had: without it, the picture has its words and its curve and no empty frame. */
const Picture = ({
  preview,
  art,
  rules
}: {
  preview: Preview;
  art: boolean;
  rules: { mana: Rules; keyrune: Rules };
}): ReactElement => {
  const stops = (preview.colours?.codes ?? []).map(
    (colour) => tint(colour) ?? hairline
  );
  const cover = art ? preview.cover : undefined;
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: paper,
        color: ink,
        fontFamily: "Inter"
      }}
    >
      {/* The deck's colours, as a band along the top. */}
      <div
        style={{
          flexShrink: 0,
          height: BAND,
          background:
            stops.length > 1
              ? `linear-gradient(90deg, ${stops.join(", ")})`
              : (stops[0] ?? hairline)
        }}
      />
      <div
        style={{
          display: "flex",
          flexGrow: 1,
          minHeight: 0,
          gap: 48,
          padding: `36px ${PAD}px 0`
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flexGrow: 1,
            flexBasis: 0,
            minWidth: 0,
            gap: 16
          }}
        >
          <span
            style={{
              fontFamily: "Beleren",
              fontSize: 58,
              lineHeight: 1.08,
              // Two lines at most: a longer name ends in an ellipsis.
              lineClamp: 2,
              overflow: "hidden",
              textOverflow: "ellipsis"
            }}
          >
            {preview.name}
          </span>
          {preview.by === undefined ? null : (
            <span style={{ fontSize: 26, color: brand, fontWeight: 600 }}>
              {preview.by}
            </span>
          )}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              fontSize: 24,
              color: soft
            }}
          >
            {preview.colours && preview.colours.codes.length > 0 ? (
              <Cost
                codes={preview.colours.codes.map((colour) => `{${colour}}`)}
                rules={rules.mana}
                size={26}
              />
            ) : null}
            <span>
              {[preview.colours?.name, preview.summary]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          {preview.legal.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {preview.legal.slice(0, 3).map((format) => (
                <span
                  style={{
                    padding: "3px 14px",
                    border: `2px solid ${hairline}`,
                    borderRadius: 999,
                    fontSize: 19,
                    fontWeight: 600,
                    color: brand
                  }}
                >
                  {format}
                </span>
              ))}
            </div>
          ) : null}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 4
            }}
          >
            {preview.cards.map((card) => (
              <Card card={card} rules={rules.mana} />
            ))}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: ART_WIDTH,
            flexShrink: 0
          }}
        >
          {cover ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {/* The art as Scryfall crops it, its whole width and at its own proportions: nothing of it is cut off or stretched. */}
              <img
                src="cover"
                style={{ width: ART_WIDTH, height: "auto", borderRadius: 10 }}
              />
              {/* Scryfall asks that art shown without its card is shown with the artist's name and the copyright. */}
              <span style={{ fontSize: 16, color: soft }}>
                {`Art by ${cover.artist} · © Wizards of the Coast`}
              </span>
            </div>
          ) : (
            <div />
          )}
          {preview.curve ? <Curve curve={preview.curve} /> : null}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexShrink: 0,
          alignItems: "center",
          gap: 10,
          height: FOOT,
          padding: `0 ${PAD}px`,
          color: soft,
          fontSize: 20
        }}
      >
        {/* The project's mark, the Legends set symbol. */}
        {icon(keyruneElement({ icon: ssLeg }), rules.keyrune, { fontSize: 24 })}
        <span>Upkeep · upkeep.mtgkit.dev</span>
      </div>
    </div>
  );
};

const font = (inline: string): Uint8Array =>
  Uint8Array.fromBase64(inline.slice(inline.indexOf(",") + 1));

/** What drawing a preview needs: takumi started, its fonts (Beleren Bold for the name, Inter for the rest), and the icons' colours, which are in the cores' stylesheets that takumi does not read. */
export interface Painter {
  renderer: Renderer;
  rules: { mana: Rules; keyrune: Rules };
}

/** takumi started from `wasm` (the module a Worker imports, or its bytes), with the fonts. Done once and kept: it is most of the work of a first picture. */
export const startPainter = async (wasm: InitInput): Promise<Painter> => {
  await init({ module_or_path: wasm });
  const renderer = new Renderer();
  await Promise.all([
    renderer.registerFont({
      name: "Beleren",
      weight: 700,
      data: font(beleren)
    }),
    renderer.registerFont({ name: "Inter", weight: 400, data: font(inter400) }),
    renderer.registerFont({ name: "Inter", weight: 600, data: font(inter600) })
  ]);
  return {
    renderer,
    rules: {
      keyrune: parseStylesheet(keyruneCss),
      mana: parseStylesheet(manaCss)
    }
  };
};

/** The preview as a JPEG, {@link WIDTH} × {@link HEIGHT}: a photograph's worth of art is several times smaller as a JPEG than as a PNG, and Bluesky takes a link's picture only under 1,000,000 bytes. Without `art`, the picture has the cards where the art would be. */
export const drawPreview = async (
  { renderer, rules }: Painter,
  preview: Preview,
  art?: Uint8Array
): Promise<Uint8Array> => {
  const { node, css } = await fromJsx(
    <Picture preview={preview} art={art !== undefined} rules={rules} />
  );
  return renderer.render(node, {
    width: WIDTH,
    height: HEIGHT,
    format: "jpeg",
    quality: 88,
    css,
    ...(art === undefined ? {} : { images: [{ src: "cover", data: art }] })
  });
};
