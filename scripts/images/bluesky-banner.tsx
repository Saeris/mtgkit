// Writes the Bluesky profile banner, .github/assets/bluesky-banner.png: 3000 × 1000, laid out at 1500 × 500 and drawn at twice the density. The profile picture covers the bottom-left corner (about x < 400, y > 330 in the layout), so nothing is drawn there. Run `vp run bluesky-banner` after changing the copy or the icons. Needs no build: the cores, the fonts and the plugin's stylesheet replay are read from source.
import { join } from "node:path";
import { ssDom, ssLeg, ssNeo, ssWar } from "@mtgkit/keyrune/icons";
import { msB, msG, msR, msTap, msU, msW, msWu } from "@mtgkit/mana/icons";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { headingFont, Keyrune, light, Mana, Page, renderPng } from "./shared";

/** Every icon in the grid takes the same width, so the columns line up; a narrower drawing is centred in it. */
const cell: CSSProperties = { width: 68 };

const Row = ({ children }: { children: ReactNode }): ReactElement => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 28,
      fontSize: 68
    }}
  >
    {children}
  </div>
);

const banner = (
  <Page theme={light} stripeHeight={10}>
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 20,
        position: "absolute",
        left: 96,
        top: 92,
        width: 800
      }}
    >
      <div
        style={{
          fontFamily: headingFont,
          fontWeight: 700,
          fontSize: 64,
          lineHeight: 1.1,
          letterSpacing: -0.3,
          whiteSpace: "pre-line"
        }}
      >
        {"Every set symbol and\nmana symbol, as SVG."}
      </div>
      <div
        style={{
          fontSize: 25,
          lineHeight: 1.35,
          color: light.soft,
          whiteSpace: "nowrap"
        }}
      >
        Magic: The Gathering icons for React, Vue, Svelte, Astro and Figma.
      </div>
    </div>
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 30,
        position: "absolute",
        right: 96,
        top: 0,
        bottom: 0,
        paddingTop: 10
      }}
    >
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
      </Row>
      <Row>
        {[msW, msU, msB, msR, msG].map((icon) => (
          <Mana key={icon.code} icon={icon} cost shadow style={cell} />
        ))}
      </Row>
      <Row>
        <Keyrune icon={ssDom} rarity="rare" gradient style={cell} />
        <Keyrune icon={ssWar} rarity="mythic" gradient style={cell} />
        <Keyrune icon={ssNeo} rarity="uncommon" gradient style={cell} />
        <Mana icon={msWu} cost shadow style={cell} />
        <Mana icon={msTap} cost shadow style={cell} />
      </Row>
    </div>
  </Page>
);

await renderPng(
  banner,
  join(import.meta.dirname, "../../.github/assets/bluesky-banner.png"),
  { width: 3000, height: 1000, scale: 2 }
);
