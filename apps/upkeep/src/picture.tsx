// The picture a deck is shared as, where a platform shows pictures and nothing richer: the deck's name, colours, mana curve and whole list, from the same view of the deck the page shows (@mtgkit/decklist-tile's view.ts). It is drawn in the visitor's own browser, by takumi (https://takumi.kane.tw) compiled to WebAssembly: a drawing takes several times the 10 ms of CPU a request to a Worker on Cloudflare's free plan may spend. So this module, with takumi and the fonts it fetches, is loaded only when someone asks for the picture (pages/decks/_share.tsx).
// The elements here are not rendered by React: takumi reads them as a description of the picture, which is why their styles are objects of the few properties takumi lays out.
import inter400 from "@fontsource/inter/files/inter-latin-400-normal.woff2?url";
import inter600 from "@fontsource/inter/files/inter-latin-600-normal.woff2?url";
import beleren from "@mtgkit/beleren/files/beleren-latin-700-normal.woff2?url";
import {
  byType,
  inColumns,
  sum,
  type DeckView,
  type Row
} from "@mtgkit/decklist-tile/view";
import { iconElement as keyruneElement } from "@mtgkit/keyrune";
import keyruneCss from "@mtgkit/keyrune/css?raw";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { iconElement as manaElement, resolveSymbol } from "@mtgkit/mana";
import manaCss from "@mtgkit/mana/css?raw";
import * as icons from "@mtgkit/mana/icons";
import { fromJsx } from "@takumi-rs/helpers/jsx";
import { init, Renderer } from "@takumi-rs/wasm";
import wasm from "@takumi-rs/wasm/takumi_wasm_bg.wasm?url";
import type { CSSProperties, ReactElement } from "react";
import { icon, parseStylesheet } from "../../../scripts/images/icon";

// The light palette of the repository's own images (scripts/images/shared.tsx).
const ink = "#14283a";
const brand = "#284558";
const soft = "#4a6173";
const paper = "#f8fafc";
const hairline = "#d9e0e6";

// Mana's own colours for the five colours of Magic, as the band along the top.
const identity: Record<string, string> = {
  W: "#f0f2c0",
  U: "#b5cde3",
  B: "#aca29a",
  R: "#db8664",
  G: "#93b483"
};

const WIDTH = 1200;
const LINE = 34;
const COLUMNS = 3;
const HEAD = 200;
const FOOT = 64;

// The icons' colours are in the cores' stylesheets, which takumi does not read: icon.tsx resolves them.
const rules = {
  keyrune: parseStylesheet(keyruneCss),
  mana: parseStylesheet(manaCss)
};

const byCode = new Map(
  Object.values(icons).map((drawn) => [drawn.code, drawn])
);

/** A cost's symbols. One the icons do not have is left out. */
const Cost = ({ codes }: { codes: readonly string[] }): ReactElement => (
  <div style={{ display: "flex", gap: 3 }}>
    {codes.flatMap((code) => {
      const drawn = byCode.get(resolveSymbol(code)?.icon ?? "");
      return drawn
        ? [icon(manaElement({ icon: drawn, cost: true }), rules.mana)]
        : [];
    })}
  </div>
);

/** One line of the list: a group's heading, or a card. */
type Line = { heading: string; count: number; board: boolean } | { row: Row };

const linesOf = ({ boards }: DeckView): Line[] =>
  boards.flatMap(({ title, rows }) => [
    { heading: title, count: sum(rows), board: true },
    ...byType(rows).flatMap((group) => [
      { heading: group.title, count: sum(group.rows), board: false },
      ...group.rows.map((row) => ({ row }))
    ])
  ]);

/** The list in the picture's columns. A heading is never the last line of one: it would be over no cards, and its cards under no heading. */
const columnsOf = (view: DeckView): Line[][] => {
  const columns = inColumns(
    linesOf(view),
    COLUMNS,
    (line) => "heading" in line
  );
  // A short list has fewer columns than the picture: the ones it has stay a third of it wide.
  return Array.from({ length: COLUMNS }, (_, at) => columns[at] ?? []);
};

const Entry = ({ line }: { line: Line }): ReactElement => {
  const base: CSSProperties = {
    display: "flex",
    alignItems: "center",
    height: LINE,
    gap: 10
  };
  if ("heading" in line) {
    return (
      <div
        style={{
          ...base,
          color: line.board ? ink : brand,
          fontWeight: 600,
          fontSize: line.board ? 17 : 20,
          letterSpacing: line.board ? 2 : 0,
          textTransform: line.board ? "uppercase" : "none",
          borderBottom: line.board ? `1px solid ${hairline}` : "none"
        }}
      >
        <span>{line.heading}</span>
        <span style={{ color: soft, fontWeight: 400 }}>{line.count}</span>
      </div>
    );
  }
  const { quantity, name, costs } = line.row;
  return (
    <div style={{ ...base, fontSize: 22 }}>
      <span style={{ width: 28, flexShrink: 0, color: soft }}>{quantity}</span>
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
        {name}
      </span>
      <div style={{ display: "flex", gap: 6, fontSize: 19, flexShrink: 0 }}>
        {costs.flatMap((face, at) => [
          // A split card's two costs, with the two strokes its name has between them.
          ...(at > 0 ? [<span style={{ color: soft }}>{"//"}</span>] : []),
          <Cost codes={face} />
        ])}
      </div>
    </div>
  );
};

/** The picture: the deck's name, colours and curve over its list in `columns`. */
const Picture = ({
  view,
  by,
  columns
}: {
  view: DeckView;
  /** Whose deck it is, as the picture says it. */
  by: string | undefined;
  columns: Line[][];
}): ReactElement => {
  const tallest = Math.max(1, ...view.curve);
  const stops = view.colours.map((colour) => identity[colour] ?? hairline);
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
      <div
        style={{
          height: 12,
          background:
            stops.length > 1
              ? `linear-gradient(90deg, ${stops.join(", ")})`
              : (stops[0] ?? hairline)
        }}
      />
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          height: HEAD - 12,
          padding: "0 56px 24px"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={{ fontFamily: "Beleren", fontSize: 64, lineHeight: 1 }}>
            {view.name}
          </span>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              fontSize: 24,
              color: soft
            }}
          >
            <Cost codes={view.colours.map((colour) => `{${colour}}`)} />
            <span>
              {by === undefined ? view.summary : `${view.summary} · ${by}`}
            </span>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 6 }}>
          {view.curve.map((count, value) => (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 4,
                width: 30,
                height: 110,
                fontSize: 15,
                color: soft
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: Math.max(2, Math.round((count / tallest) * 84)),
                  background: soft,
                  borderRadius: 3
                }}
              />
              <span>{value === 7 ? "7+" : value}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", flexGrow: 1, gap: 40, padding: "0 56px" }}>
        {columns.map((column) => (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              flexGrow: 1,
              flexBasis: 0,
              // Without it a long name widens its column, and the third is pushed off the picture.
              minWidth: 0
            }}
          >
            {column.map((line) => (
              <Entry line={line} />
            ))}
          </div>
        ))}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          height: FOOT,
          padding: "0 56px",
          color: soft,
          fontSize: 18
        }}
      >
        {/* The project's mark, the Legends set symbol. */}
        {icon(keyruneElement({ icon: ssLeg }), rules.keyrune, { fontSize: 22 })}
        <span>upkeep.mtgkit.dev</span>
      </div>
    </div>
  );
};

const bytes = async (url: string): Promise<Uint8Array> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
};

/** takumi, started and holding the picture's fonts: Beleren Bold for the name, Inter for the rest. */
const start = async (): Promise<Renderer> => {
  const [heading, regular, semibold] = await Promise.all([
    bytes(beleren),
    bytes(inter400),
    bytes(inter600),
    init({ module_or_path: wasm })
  ]);
  const renderer = new Renderer();
  await Promise.all([
    renderer.registerFont({ name: "Beleren", weight: 700, data: heading }),
    renderer.registerFont({ name: "Inter", weight: 400, data: regular }),
    renderer.registerFont({ name: "Inter", weight: 600, data: semibold })
  ]);
  return renderer;
};

let started: Promise<Renderer> | undefined;

/** The deck as a PNG, {@link WIDTH} pixels wide and as tall as its longest column. takumi and the fonts are fetched the first time, and kept for the next. */
export const drawDeck = async (view: DeckView, by?: string): Promise<Blob> => {
  started ??= start();
  let renderer;
  try {
    renderer = await started;
  } catch (error) {
    // The next try starts again, where this one may have failed for want of a network.
    started = undefined;
    throw error;
  }
  const columns = columnsOf(view);
  const rows = Math.max(...columns.map((column) => column.length));
  const { node, css } = await fromJsx(
    <Picture view={view} by={by} columns={columns} />
  );
  const png = await renderer.render(node, {
    width: WIDTH,
    height: HEAD + FOOT + rows * LINE,
    css
  });
  return new Blob([png], { type: "image/png" });
};
