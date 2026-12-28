// The picture a link to a deck unfurls with: 1200 × 630, the size every platform that shows a link's picture large takes (Open Graph's, X's summary_large_image, Discord's, Bluesky's). The deck's name, its colours, size and the formats it is legal in, its commanders, its mana curve by card type and its list by type, over the art of the card that stands for it with the artist's name, which Scryfall asks for wherever the art is shown without its card. It is drawn by takumi on the server (durable-objects/account.ts), where a platform's crawler can fetch it, and not in a browser as the whole list's picture is (src/picture.tsx).
// The elements here are not rendered by React: takumi reads them as a description of the picture, which is why their styles are objects of the few properties takumi lays out.
import inter300 from "@fontsource/inter/files/inter-latin-300-normal.woff2?inline";
import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff2?inline";
import inter500 from "@fontsource/inter/files/inter-latin-500-normal.woff2?inline";
import inter600 from "@fontsource/inter/files/inter-latin-600-normal.woff2?inline";
import beleren from "@mtgkit/beleren/files/beleren-latin-700-normal.woff2?inline";
import { FRAMED, tint } from "@mtgkit/decklist-tile/view";
import { iconElement as keyruneElement } from "@mtgkit/keyrune";
import keyruneCss from "@mtgkit/keyrune/css?raw";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { iconElement as manaElement, resolveSymbol } from "@mtgkit/mana";
import manaCss from "@mtgkit/mana/css?raw";
import * as icons from "@mtgkit/mana/icons";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import { init, Renderer, type InitInput } from "@takumi-rs/wasm";
import type { CSSProperties, ReactElement } from "react";
import {
  icon,
  parseStylesheet,
  type Rules
} from "../../../scripts/images/icon";
import {
  COLUMNS,
  HEIGHT,
  WIDTH,
  type Line,
  type Listed,
  type Preview,
  type Summed
} from "./preview.ts";

// The colour of each card type, in the curve's bars and beside the list's groups: the deck's page's own (pages/decks/deck.module.css), light and dark, chosen there to be told apart pair by pair by people who see colour fully and by people who do not. A card of none of these types has the page's neutral.
const types = {
  light: {
    Creatures: "#0f8f6c",
    Planeswalkers: "#9b1254",
    Battles: "#d45725",
    Instants: "#287ee2",
    Sorceries: "#215891",
    Artifacts: "#854b0b",
    Enchantments: "#9f65a7"
  },
  dark: {
    Creatures: "#45ae8b",
    Planeswalkers: "#c63d76",
    Battles: "#f26a36",
    Instants: "#4b9bfe",
    Sorceries: "#3c72ad",
    Artifacts: "#a35f17",
    Enchantments: "#bd7ec7"
  }
};

/** How the picture is coloured: dark words on art washed light, or light words on art washed dark, whichever the art is more of. */
interface Theme {
  ink: string;
  soft: string;
  /** The wash over the art, and the glow round everything on it, as the channels of an `rgba()`. */
  shade: string;
  /** How opaque the wash is from the top of the art down to its middle, below which it stays as it is. */
  wash: readonly number[];
  pill: { background: string; border: string };
  /** The rule a mana value no spell has stands on. */
  empty: string;
  /** The colour of each card type, and of a card of none of them. */
  types: Record<string, string>;
  neutral: string;
}

const light: Theme = {
  ink: "#192738",
  soft: "#4f606f",
  shade: "255, 255, 255",
  wash: [0, 0.04, 0.32, 0.58, 0.74, 0.84],
  pill: {
    background: "rgba(255, 255, 255, 0.8)",
    border: "rgba(25, 39, 56, 0.25)"
  },
  empty: "#2f4455",
  types: types.light,
  // The page's --border-strong.
  neutral: "#aeb9c2"
};

const dark: Theme = {
  ink: "#eef2f5",
  soft: "#b4bec8",
  shade: "13, 20, 28",
  wash: [0.1, 0.12, 0.45, 0.7, 0.8, 0.88],
  pill: {
    background: "rgba(13, 20, 28, 0.55)",
    border: "rgba(238, 242, 245, 0.35)"
  },
  empty: "rgba(238, 242, 245, 0.45)",
  types: types.dark,
  neutral: "#4a5763"
};

// Where along the art's height, as a percentage, the wash reaches each of its opacities.
const washAt = [0, 11, 17, 23, 31, 50];

// The picture without art: a light page, as the repository's own images have it.
const paper = "#f8fafc";
const hairline = "#d9e0e6";

const PAD = 32;
const BAND = 16;
// The tallest bar of the curve.
const BAR = 64;

// How the art fills the picture: all of its width, cropped at the foot and not the top, where what a card's art is of is more often than not, so that the top of a head or a creature is not cut off.
const crop: CSSProperties = { objectFit: "cover", objectPosition: "top" };

/**
 * The art over the whole of what it is in, cropped to fill it, nothing of it stretched. What it is in has to be `position: relative`, and to hide what is past its own edges.
 *
 * Framed art, a planeswalker's, has the card's frame down its sides (`Art`, in @mtgkit/decklist-tile's view): it is drawn larger from the middle of its top, which puts the frame past the edges and leaves the top of the art where it was.
 */
export const Cover = ({
  framed = false
}: {
  framed?: boolean;
}): ReactElement => (
  <img
    src="cover"
    style={{
      position: "absolute",
      top: 0,
      ...(framed
        ? {
            left: `${-((FRAMED - 1) / 2) * 100}%`,
            width: `${FRAMED * 100}%`,
            height: `${FRAMED * 100}%`
          }
        : { left: 0, width: "100%", height: "100%" }),
      ...crop
    }}
  />
);

const typeColour = (theme: Theme, group: string): string =>
  theme.types[group] ?? theme.neutral;

/** A glow round whatever `filter` is set on, in the colour of the wash, so that words and marks stand clear of the art behind them wherever it shows through. */
const glow = ({ shade }: Theme): CSSProperties => ({
  filter: [
    [20, 0.9],
    [10, 0.75],
    [3, 0.6]
  ]
    .map(
      ([blur, alpha]) => `drop-shadow(0 0 ${blur}px rgba(${shade}, ${alpha}))`
    )
    .join(" ")
});

const byCode = new Map(
  Object.values(icons).map((drawn) => [drawn.code, drawn])
);

/** A cost's symbols, `size` pixels across. One the icons do not have is left out. */
const Cost = ({
  codes,
  rules,
  size,
  gap
}: {
  codes: readonly string[];
  rules: Rules;
  size: number;
  gap: number;
}): ReactElement => (
  // A cost's circle is the stylesheet's 1.3em at 0.95em.
  <div style={{ display: "flex", flexShrink: 0, gap, fontSize: size / 1.235 }}>
    {codes.flatMap((code) => {
      const drawn = byCode.get(resolveSymbol(code)?.icon ?? "");
      return drawn
        ? [icon(manaElement({ icon: drawn, cost: true }), rules)]
        : [];
    })}
  </div>
);

/** The mark of a format the deck is legal in. */
const Check = ({ colour }: { colour: string }): ReactElement => (
  <svg width={14} height={14} viewBox="0 0 14 14">
    <path
      d="M3 7.5 6 10.5 11.5 4"
      fill="none"
      stroke={colour}
      stroke-width={2}
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);

/** The deck's mana curve, a bar for each mana value from 0 to 7 and more, each bar its spells by type, the first type at the foot. */
const Curve = ({
  curve,
  theme
}: {
  curve: NonNullable<Preview["curve"]>;
  theme: Theme;
}): ReactElement => {
  const totals = Array.from({ length: 8 }, (_, value) =>
    curve.reduce((total, { counts }) => total + (counts[value] ?? 0), 0)
  );
  const tallest = Math.max(1, ...totals);
  return (
    <div
      style={{
        display: "flex",
        flexShrink: 0,
        alignItems: "flex-end",
        gap: 8,
        ...glow(theme)
      }}
    >
      {totals.map((total, value) => {
        const parts = curve.flatMap(({ type, counts }) => {
          const count = counts[value] ?? 0;
          return count > 0 ? [{ type, count }] : [];
        });
        const room = Math.max(
          3 * parts.length,
          Math.round((total / tallest) * BAR)
        );
        return (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 4,
              width: 40,
              fontSize: 16,
              lineHeight: 1.2,
              color: theme.ink
            }}
          >
            {total > 0 ? <span>{total}</span> : null}
            <div
              style={{
                display: "flex",
                flexDirection: "column-reverse",
                gap: 2,
                width: "100%"
              }}
            >
              {total > 0 ? (
                parts.map(({ type, count }) => (
                  <div
                    style={{
                      height: Math.max(
                        3,
                        Math.round((count / total) * room) - 2
                      ),
                      background: typeColour(theme, type),
                      borderRadius: 2
                    }}
                  />
                ))
              ) : (
                <div
                  style={{
                    height: 3,
                    background: theme.empty,
                    borderRadius: 2
                  }}
                />
              )}
            </div>
            <span>{value === 7 ? "7+" : value}</span>
          </div>
        );
      })}
    </div>
  );
};

/** A card of the list: how many of it, in a column where `counted` and otherwise before its name where it is more than one, its name, cut short where it is long, and its cost. */
const Entry = ({
  card,
  counted,
  size,
  rules
}: {
  card: Listed;
  counted: boolean;
  size: number;
  rules: Rules;
}): ReactElement => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 12,
      height: size + 5,
      fontSize: size
    }}
  >
    {counted ? (
      <span style={{ width: 27, flexShrink: 0, fontWeight: 300 }}>
        {card.quantity}
      </span>
    ) : null}
    <span
      style={{
        flexGrow: 1,
        flexShrink: 1,
        minWidth: 0,
        overflow: "hidden",
        textOverflow: "ellipsis",
        whiteSpace: "nowrap"
      }}
    >
      {counted || card.quantity === 1
        ? card.name
        : `${card.quantity} ${card.name}`}
    </span>
    <Cost codes={card.costs[0] ?? []} rules={rules} size={20} gap={3} />
  </div>
);

/** A group's name and how many cards it has. */
const Heading = ({
  title,
  count
}: {
  title: string;
  count: number;
}): ReactElement => (
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      height: 24,
      fontSize: 20
    }}
  >
    <span style={{ fontWeight: 500 }}>{title}</span>
    <span style={{ fontWeight: 300 }}>{count}</span>
  </div>
);

/** Cards of one group, beside a bar in the group's colour. */
const Run = ({
  colour,
  gap,
  children
}: {
  colour: string;
  gap: number;
  children: ReactElement[];
}): ReactElement => (
  <div style={{ display: "flex", gap: 10 }}>
    <div
      style={{
        width: 4,
        flexShrink: 0,
        background: colour,
        borderRadius: 2
      }}
    />
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flexGrow: 1,
        minWidth: 0,
        gap
      }}
    >
      {children}
    </div>
  </div>
);

/** A column of the whole list: its headings, and the cards under each beside its group's bar. A group carried over from the column before goes on under no heading. */
const Column = ({
  lines,
  counted,
  theme,
  rules
}: {
  lines: readonly Line[];
  counted: boolean;
  theme: Theme;
  rules: Rules;
}): ReactElement => {
  const parts: Array<
    { heading: string; count: number } | { group: string; cards: Listed[] }
  > = [];
  for (const line of lines) {
    const last = parts.at(-1);
    if ("heading" in line) {
      parts.push({ heading: line.heading, count: line.count });
    } else if (last && "cards" in last && last.group === line.card.group) {
      last.cards.push(line.card);
    } else {
      parts.push({ group: line.card.group, cards: [line.card] });
    }
  }
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flexGrow: 1,
        flexBasis: 0,
        minWidth: 0,
        gap: 8,
        ...glow(theme)
      }}
    >
      {parts.map((part) =>
        "heading" in part ? (
          <Heading title={part.heading} count={part.count} />
        ) : (
          <Run colour={typeColour(theme, part.group)} gap={6}>
            {part.cards.map((card) => (
              <Entry card={card} counted={counted} size={20} rules={rules} />
            ))}
          </Run>
        )
      )}
    </div>
  );
};

/** One group of the list in short: its heading, the cards of it likely to matter most to the deck, and how many more it has. */
const Group = ({
  group,
  counted,
  theme,
  rules
}: {
  group: Summed;
  counted: boolean;
  theme: Theme;
  rules: Rules;
}): ReactElement => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      width: 266,
      gap: 8,
      ...glow(theme)
    }}
  >
    <Heading title={group.title} count={group.count} />
    <Run colour={typeColour(theme, group.title)} gap={6}>
      {[
        ...group.cards.map((card) => (
          <Entry card={card} counted={counted} size={18} rules={rules} />
        )),
        ...(group.more > 0
          ? [
              <span
                style={{
                  height: 22,
                  fontSize: 18,
                  fontWeight: 300,
                  color: theme.soft
                }}
              >
                {`+${group.more} more`}
              </span>
            ]
          : [])
      ]}
    </Run>
  </div>
);

/** The deck's colours as a band along the picture's foot, each as wide as its share of what the deck's costs ask for, blending into the next. */
const band = (colours: Preview["colours"]): string => {
  const stops = (colours?.codes ?? []).map((code) => tint(code) ?? hairline);
  if (stops.length < 2) {
    return stops[0] ?? hairline;
  }
  const weights = colours?.weights ?? [];
  const whole = weights.reduce((total, weight) => total + weight, 0);
  // How far either side of where two colours meet the band blends them.
  const blend = 3.5;
  let from = 0;
  return `linear-gradient(90deg, ${stops
    .flatMap((stop, at) => {
      const to = from + ((weights[at] ?? 0) / whole) * 100;
      const span = [
        `${stop} ${at === 0 ? 0 : (from + blend).toFixed(2)}%`,
        `${stop} ${at === stops.length - 1 ? 100 : (to - blend).toFixed(2)}%`
      ];
      from = to;
      return span;
    })
    .join(", ")})`;
};

/** The picture of `preview`, in `theme`. `art` says whether the cover's art could be had: without it, the picture is a light page with no art and no credit for it. */
const Picture = ({
  preview,
  art,
  theme,
  rules
}: {
  preview: Preview;
  art: boolean;
  theme: Theme;
  rules: { mana: Rules; keyrune: Rules };
}): ReactElement => {
  const cover = art ? preview.cover : undefined;
  const shown =
    "columns" in preview.list
      ? preview.list.columns
          .flat()
          .flatMap((line) => ("card" in line ? [line.card] : []))
      : preview.list.summed.flatMap(({ cards }) => cards);
  // A column of how many of each card, where the deck has more than one of any card but a land. A deck of one of each, as Commander's are, has none: there a basic land says how many before its name.
  const counted = shown.some(
    ({ quantity, group }) => quantity > 1 && group !== "Lands"
  );
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: paper,
        color: theme.ink,
        fontFamily: "Inter"
      }}
    >
      <div
        style={{
          display: "flex",
          position: "relative",
          flexGrow: 1,
          minHeight: 0,
          overflow: "hidden"
        }}
      >
        {cover ? (
          <>
            <Cover framed={cover.framed === true} />
            {/* Washed out where the words are, less where the art has the picture to itself. */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                backgroundImage: `linear-gradient(180deg, ${theme.wash
                  .map(
                    (alpha, at) =>
                      `rgba(${theme.shade}, ${alpha}) ${washAt[at]}%`
                  )
                  .join(", ")})`
              }}
            />
          </>
        ) : null}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 24,
            padding: `44px ${PAD}px 14px`
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 56
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                flexGrow: 1,
                flexShrink: 1,
                minWidth: 0,
                gap: 14,
                ...glow(theme)
              }}
            >
              <span
                style={{
                  fontFamily: "Beleren",
                  fontSize: preview.name.length > 22 ? 52 : 64,
                  lineHeight: 1.2,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap"
                }}
              >
                {preview.name}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {preview.colours && preview.colours.codes.length > 0 ? (
                  <Cost
                    codes={preview.colours.codes.map((colour) => `{${colour}}`)}
                    rules={rules.mana}
                    size={32}
                    gap={8}
                  />
                ) : null}
                <span style={{ fontSize: 24, flexShrink: 0 }}>
                  {preview.summary.replace(/ · .*/u, "")}
                </span>
                {preview.legal.slice(0, 3).map((format) => (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexShrink: 0,
                      gap: 6,
                      padding: "2px 12px 2px 10px",
                      background: theme.pill.background,
                      border: `1.5px solid ${theme.pill.border}`,
                      borderRadius: 999,
                      fontSize: 18,
                      fontWeight: 600
                    }}
                  >
                    <Check colour={theme.ink} />
                    <span>{format}</span>
                  </div>
                ))}
              </div>
              {preview.commanders.length > 0 ? (
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span
                    style={{
                      flexShrink: 0,
                      fontSize: 15,
                      fontWeight: 600,
                      letterSpacing: 1.2,
                      color: theme.soft
                    }}
                  >
                    {preview.commanders.length > 1 ? "COMMANDERS" : "COMMANDER"}
                  </span>
                  {preview.commanders.map((commander) => (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        flexShrink: 1,
                        minWidth: 0,
                        gap: 12
                      }}
                    >
                      <div
                        style={{
                          width: 4,
                          height: 24,
                          flexShrink: 0,
                          background: typeColour(theme, commander.group),
                          borderRadius: 2
                        }}
                      />
                      <span
                        style={{
                          flexShrink: 1,
                          minWidth: 0,
                          fontSize: 20,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {commander.name}
                      </span>
                      <Cost
                        codes={commander.costs[0] ?? []}
                        rules={rules.mana}
                        size={20}
                        gap={2}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            {preview.curve ? (
              <Curve curve={preview.curve} theme={theme} />
            ) : null}
          </div>
          {"columns" in preview.list ? (
            <div
              style={{
                display: "flex",
                flexGrow: 1,
                minHeight: 0,
                gap: 28
              }}
            >
              {Array.from({ length: COLUMNS }, (_, at) => (
                <Column
                  lines={
                    "columns" in preview.list
                      ? (preview.list.columns[at] ?? [])
                      : []
                  }
                  counted={counted}
                  theme={theme}
                  rules={rules.mana}
                />
              ))}
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexGrow: 1,
                minHeight: 0,
                flexWrap: "wrap",
                alignContent: "flex-start",
                columnGap: 24,
                rowGap: 20
              }}
            >
              {preview.list.summed.map((group) => (
                <Group
                  group={group}
                  counted={counted}
                  theme={theme}
                  rules={rules.mana}
                />
              ))}
            </div>
          )}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 24,
              height: 24,
              ...glow(theme)
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 20,
                color: theme.soft
              }}
            >
              {/* The project's mark, the Legends set symbol. */}
              {icon(keyruneElement({ icon: ssLeg }), rules.keyrune, {
                fontSize: 21
              })}
              <span style={{ color: theme.ink }}>upkeep.mtgkit.dev</span>
              {preview.by === undefined ? null : (
                <span>{`· deck by ${preview.by}`}</span>
              )}
            </div>
            {/* Scryfall asks that art shown without its card is shown with the artist's name and the copyright. */}
            {cover ? (
              <span style={{ fontSize: 16 }}>
                {`Art by ${cover.artist} © Wizards of the Coast`}
              </span>
            ) : null}
          </div>
        </div>
      </div>
      {/* The deck's colours, as a band along the foot. */}
      <div
        style={{
          flexShrink: 0,
          height: BAND,
          background: band(preview.colours)
        }}
      />
    </div>
  );
};

/** `atob` rather than `Uint8Array.fromBase64`, which Node 24, where the tests also run, does not have. */
const font = (inline: string): Uint8Array =>
  Uint8Array.from(atob(inline.slice(inline.indexOf(",") + 1)), (c) =>
    c.charCodeAt(0)
  );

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
    ...(
      [
        [300, inter300],
        [400, inter400],
        [500, inter500],
        [600, inter600]
      ] as const
    ).map(async ([weight, data]) =>
      renderer.registerFont({ name: "Inter", weight, data: font(data) })
    )
  ]);
  return {
    renderer,
    rules: {
      keyrune: parseStylesheet(keyruneCss),
      mana: parseStylesheet(manaCss)
    }
  };
};

// How light the top of the art may be, at most, for the picture to be dark: the wash is thinnest there, where the deck's name is.
const DARK = 0.4;

/** Whether `art` is more dark than light where the picture's name and curve go, the top half of it as the picture crops it, `framed` art without its frame: there the wash lets most of it through, and dark words would be lost on dark art. */
export const isDark = async (
  renderer: Renderer,
  art: Uint8Array,
  framed = false
): Promise<boolean> => {
  const [width, height] = [48, 25];
  const { node } = await fromJsx(
    <div
      style={{
        display: "flex",
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden"
      }}
    >
      <Cover framed={framed} />
    </div>
  );
  const pixels = await renderer.render(node, {
    width,
    height,
    format: "raw",
    images: [{ src: "cover", data: art }]
  });
  const rows = Math.ceil(height / 2);
  let total = 0;
  for (let at = 0; at < width * rows; at += 1) {
    const [r = 0, g = 0, b = 0] = pixels.subarray(at * 4, at * 4 + 3);
    total += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }
  return total / (width * rows) < DARK;
};

/** The preview as a JPEG, {@link WIDTH} × {@link HEIGHT}: a photograph's worth of art is several times smaller as a JPEG than as a PNG, and Bluesky takes a link's picture only under 1,000,000 bytes. Without `art`, the picture is a light page without it. */
export const drawPreview = async (
  { renderer, rules }: Painter,
  preview: Preview,
  art?: Uint8Array
): Promise<Uint8Array> => {
  const theme =
    art !== undefined &&
    (await isDark(renderer, art, preview.cover?.framed === true))
      ? dark
      : light;
  const { node, css } = await fromJsx(
    <Picture
      preview={preview}
      art={art !== undefined}
      theme={theme}
      rules={rules}
    />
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
