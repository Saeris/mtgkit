// Writes the mana-cost emoji for the mtgkit Discord application, in .github/assets/discord-emoji: one 128 × 128 lossless WebP per symbol a mana cost can show, drawn by the Mana core as a cost with its shadow; `emoji.json`, which maps each symbol in Scryfall's notation to its emoji name and the id Discord gives it on upload; and `contact-sheet.png`, every emoji at 48 and 22 px on Discord's light and dark backgrounds, for review. Run `vp run discord-emoji` after changing the set, the names or the Mana core. The ids already in `emoji.json` are kept for every name that stays. Needs no build: the core, the fonts and the plugin's stylesheet replay are read from source.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { join } from "node:path";
import { pathBounds } from "@mtgkit/icon-pipeline";
import {
  iconElement,
  resolveSymbol,
  type IconData,
  type InlineProps
} from "@mtgkit/mana";
import * as icons from "@mtgkit/mana/icons";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type SVGProps
} from "react";
import { icon } from "./icon";
import { headingFont, light, Page, render, stylesheets } from "./shared";

const folder = join(import.meta.dirname, "../../.github/assets/discord-emoji");
const images = join(folder, "webp");

/** Discord's application emoji are 128 × 128. */
const size = 128;
/** Room left on every side, so the anti-aliased edge of the shadow is not cut. */
const margin = 1;

const colours = ["W", "U", "B", "R", "G"];
/** The two-colour pairs, in Scryfall's order: each colour with its next neighbour, then with the one after. */
const pairs = [
  "W/U",
  "W/B",
  "U/B",
  "U/R",
  "B/R",
  "B/G",
  "R/W",
  "R/G",
  "G/W",
  "G/U"
];

interface Entry {
  /** The symbol in Scryfall's notation. */
  symbol: string;
  /** The Mana code that draws it, where card notation does not lead to it. */
  code?: string;
  /** Only the right half of the cost, for half mana. */
  half?: true;
}

/** Every symbol a mana cost can show, in the order of Scryfall's symbology. */
const entries: Entry[] = [
  ...[...colours, "C", "S", "X", "Y", "Z"].map((symbol) => ({
    symbol: `{${symbol}}`
  })),
  ...[...Array.from({ length: 21 }, (_, n) => n), 100, 1_000_000].map((n) => ({
    symbol: `{${n}}`
  })),
  { symbol: "{½}" },
  { symbol: "{∞}" },
  ...pairs.map((pair) => ({ symbol: `{${pair}}` })),
  ...colours.map((colour) => ({ symbol: `{2/${colour}}` })),
  ...colours.map((colour) => ({ symbol: `{C/${colour}}` })),
  ...colours.map((colour) => ({ symbol: `{${colour}/P}` })),
  ...pairs.map((pair) => ({ symbol: `{${pair}/P}` })),
  // Scryfall's {H} is generic Phyrexian mana ("one colored mana or two life"). Mana's `p` is its Phyrexian symbol laid out as a cost, as the coloured ones (`wp`) are; `h`, where card notation leads, is the same glyph unscaled, a watermark.
  { symbol: "{H}", code: "p" },
  { symbol: "{HW}", code: "w", half: true },
  { symbol: "{HR}", code: "r", half: true }
];

/** Scryfall's notation as an emoji name: `mana_` and the symbol in lower case without its braces and slashes, with a word for a symbol that is not a letter or a digit. */
const words: Readonly<Record<string, string>> = {
  "½": "half",
  "∞": "infinity"
};
const nameOf = (symbol: string): string => {
  const inner = symbol.slice(1, -1);
  return `mana_${words[inner] ?? inner.toLowerCase().replaceAll("/", "")}`;
};

const byCode = new Map(
  Object.values(icons).map((data: IconData) => [data.code, data])
);

const emoji = entries.map(({ symbol, code, half }) => {
  const data = byCode.get(code ?? resolveSymbol(symbol)?.icon ?? "");
  if (!data) throw new Error(`Mana draws no ${symbol}`);
  const name = nameOf(symbol);
  // Discord's rule for an emoji name.
  if (!/^\w{2,32}$/u.test(name)) throw new Error(`${name} is no emoji name`);
  return {
    symbol,
    name,
    props: { icon: data, cost: true, shadow: true, half }
  };
});
const names = new Set(emoji.map(({ name }) => name));
if (names.size !== emoji.length) throw new Error("Two symbols share a name");

/** Whether `element`'s one child is an element: `icon`'s box around its `<svg>`. */
const holdsElement = (
  element: ReactElement
): element is ReactElement<{
  children: ReactElement<SVGProps<SVGSVGElement>>;
}> =>
  typeof element.props === "object" &&
  element.props !== null &&
  "children" in element.props &&
  isValidElement(element.props.children);

/** The emoji: the cost, shadow and all, as large as the canvas holds and centred on it. */
const Emoji = ({ props }: { props: InlineProps }): ReactElement => {
  const element = iconElement(props);
  // What the cost paints: its circle and the shadow under it, which reaches past the circle's box.
  const [minX, minY, maxX, maxY] = element.children
    .flatMap((child) =>
      typeof child !== "string" && child.tag === "path"
        ? [pathBounds(child.attributes.d!)]
        : []
    )
    .reduce((a, b) => [
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.max(a[2], b[2]),
      Math.max(a[3], b[3])
    ]);
  // A square around it, with the margin, in the icon's own units.
  const side =
    (Math.max(maxX - minX, maxY - minY) * size) / (size - 2 * margin);
  const viewBox = [
    (minX + maxX - side) / 2,
    (minY + maxY - side) / 2,
    side,
    side
  ].join(" ");
  // `icon` lays the icon out as in a line of text, in a box whose size takumi rounds to whole pixels, which moves the drawing by up to half a pixel. So only its <svg>, its paints resolved, is kept, and given the square as its viewBox and the canvas as its size.
  const box = icon(element, stylesheets.mana);
  if (!holdsElement(box)) {
    throw new Error("Expected the icon's <svg> in its box");
  }
  return cloneElement(box.props.children, {
    viewBox,
    style: { width: size, height: size }
  });
};

const drawn = await Promise.all(
  emoji.map(async (entry) => ({
    ...entry,
    webp: await render(<Emoji props={entry.props} />, {
      width: size,
      height: size,
      format: "webp"
    })
  }))
);

mkdirSync(images, { recursive: true });
// The images, and nothing else in their folder: a renamed or dropped symbol's old file goes.
for (const file of existsSync(images) ? readdirSync(images) : []) {
  if (!names.has(file.replace(/\.webp$/u, ""))) rmSync(join(images, file));
}
for (const { name, webp } of drawn) {
  writeFileSync(join(images, `${name}.webp`), webp);
}

// The mapping, keeping the ids the owner has filled in.
interface Mapping {
  name: string;
  id: string;
}
const mappingPath = join(folder, "emoji.json");
const previous: Record<string, Mapping> = existsSync(mappingPath)
  ? JSON.parse(readFileSync(mappingPath, "utf8"))
  : {};
const ids = new Map(Object.values(previous).map(({ name, id }) => [name, id]));
const mapping = Object.fromEntries(
  emoji.map(({ symbol, name }) => [symbol, { name, id: ids.get(name) ?? "" }])
);
writeFileSync(mappingPath, `${JSON.stringify(mapping, null, 2)}\n`);

// The contact sheet: each emoji at the size Discord shows it in a message's text and at a larger one, on its light and dark chat backgrounds and on the darkest theme's.
const backgrounds = [
  { label: "Light", colour: "#ffffff" },
  { label: "Dark", colour: "#313338" },
  { label: "Onyx", colour: "#070709" }
];
const columns = 6;
const sheet = (
  <Page theme={light} stripeHeight={8}>
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 24,
        padding: "48px 40px 40px",
        width: "100%"
      }}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
        <div style={{ fontFamily: headingFont, fontWeight: 700, fontSize: 40 }}>
          Mana-cost emoji
        </div>
        <div style={{ fontSize: 20, color: light.soft }}>
          {`${drawn.length} emoji, each at 48 and 22 px on ${backgrounds.map(({ label, colour }) => `${label} ${colour}`).join(", ")}`}
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
        {drawn.map(({ symbol, name, webp }) => {
          const src = `data:image/webp;base64,${webp.toString("base64")}`;
          return (
            <div
              key={name}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                width: `calc((100% - ${16 * (columns - 1)}px) / ${columns})`
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 17
                }}
              >
                <div style={{ fontWeight: 600 }}>{name}</div>
                <div style={{ color: light.soft }}>{symbol}</div>
              </div>
              <div
                style={{
                  display: "flex",
                  borderRadius: 8,
                  overflow: "hidden",
                  boxShadow: `0 0 0 1px ${light.line}`
                }}
              >
                {backgrounds.map(({ colour }) => (
                  <div
                    key={colour}
                    style={{
                      display: "flex",
                      flexGrow: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 12,
                      height: 68,
                      background: colour
                    }}
                  >
                    <img src={src} style={{ width: 48, height: 48 }} />
                    <img src={src} style={{ width: 22, height: 22 }} />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  </Page>
);
const rows = Math.ceil(drawn.length / columns);
writeFileSync(
  join(folder, "contact-sheet.png"),
  await render(sheet, { width: 1800, height: 128 + rows * (68 + 6 + 22 + 16) })
);
