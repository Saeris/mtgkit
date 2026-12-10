// Writes the site's social cards, the 1200 × 630 images a link to mtgkit.dev unfurls with. There is one today, docs/public/og.png, which every page uses. A page that should have its own gets an entry in `cards` and passes the file's path to the layout (`<Base image="/og/….png">` in docs/src/layouts/Base.astro). Run `vp run social-card` after changing the copy or the icons. Needs no build: the cores, the fonts and the plugin's stylesheet replay are read from source.
import { join } from "node:path";
import {
  ssDom,
  ssKhm,
  ssLeg,
  ssMh2,
  ssNeo,
  ssWar
} from "@mtgkit/keyrune/icons";
import {
  ms2b,
  msB,
  msC,
  msG,
  msGp,
  msR,
  msTap,
  msU,
  msW,
  msWu
} from "@mtgkit/mana/icons";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import {
  headingFont,
  Keyrune,
  light,
  Mana,
  Mark,
  Page,
  renderPng
} from "./shared";

/** One card: the file it is written to, under docs/public, and its headline. */
interface Card {
  file: string;
  /** A line break in the text is kept; longer lines wrap. */
  headline: string;
}

const cards: Card[] = [
  { file: "og.png", headline: "Every set symbol and\nmana symbol, as SVG." }
];

/** Every icon takes the same width, so the two rows line up; a narrower drawing is centred in it. */
const cell: CSSProperties = { width: 58 };

const Row = ({ children }: { children: ReactNode }): ReactElement => (
  <div style={{ display: "flex", alignItems: "center", gap: 22, fontSize: 58 }}>
    {children}
  </div>
);

/** The card: the wordmark, the headline, two rows of symbols and the site's address. */
const SocialCard = ({ headline }: { headline: string }): ReactElement => (
  <Page theme={light} stripeHeight={10}>
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 44,
        position: "absolute",
        left: 80,
        right: 80,
        top: 10,
        bottom: 0
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 22,
          fontFamily: headingFont,
          fontWeight: 700,
          fontSize: 64,
          lineHeight: 1,
          color: light.brand
        }}
      >
        <Mark height={72} />
        MTGKit
      </div>
      <div
        style={{
          fontFamily: headingFont,
          fontWeight: 700,
          fontSize: 80,
          lineHeight: 1.08,
          letterSpacing: -0.4,
          whiteSpace: "pre-line"
        }}
      >
        {headline}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <Row>
          {(["common", "uncommon", "rare", "mythic"] as const).map((rarity) => (
            <Keyrune
              key={rarity}
              icon={ssLeg}
              rarity={rarity}
              gradient
              style={cell}
            />
          ))}
          <Keyrune icon={ssLeg} foil gradient style={cell} />
          <Keyrune icon={ssDom} rarity="rare" gradient style={cell} />
          <Keyrune icon={ssWar} rarity="mythic" gradient style={cell} />
          <Keyrune icon={ssKhm} rarity="rare" gradient style={cell} />
          <Keyrune icon={ssNeo} rarity="uncommon" gradient style={cell} />
          <Keyrune icon={ssMh2} rarity="rare" gradient style={cell} />
        </Row>
        <Row>
          {[msW, msU, msB, msR, msG, msC, msWu, ms2b, msGp, msTap].map(
            (icon) => (
              <Mana key={icon.code} icon={icon} cost shadow style={cell} />
            )
          )}
        </Row>
      </div>
    </div>
    <div
      style={{
        position: "absolute",
        right: 80,
        bottom: 64,
        fontSize: 24,
        color: light.soft
      }}
    >
      mtgkit.dev
    </div>
  </Page>
);

await Promise.all(
  cards.map(async ({ file, headline }) =>
    renderPng(
      <SocialCard headline={headline} />,
      join(import.meta.dirname, "../../docs/public", file),
      { width: 1200, height: 630 }
    )
  )
);
