// Writes the Figma Community listing images in plugins/figma/listing: the icon at 128 and 512 px, the 1920 × 1080 thumbnail (`cover.png`) and the three carousel slides. The plugin window in them is a screenshot from `plugins/figma/listing/ui/`, an input this script does not make (see the listing's README). Run `vp run figma-listing` after changing the copy, the icons or a screenshot. Needs no build: the cores, the fonts and the plugin's stylesheet replay are read from source.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ssDmu,
  ssDom,
  ssEld,
  ssKhm,
  ssLeg,
  ssLtr,
  ssM19,
  ssMh2,
  ssNeo,
  ssOne,
  ssWar,
  ssWoe,
  ssZnr
} from "@mtgkit/keyrune/icons";
import type { IconData as ManaIcon } from "@mtgkit/mana";
import {
  ms2,
  msB,
  msC,
  msG,
  msR,
  msTap,
  msU,
  msW,
  msWu
} from "@mtgkit/mana/icons";
import type { ReactElement, ReactNode } from "react";
import {
  dark,
  headingFont,
  Keyrune,
  light,
  Mana,
  Mark,
  Page,
  renderPng,
  type Theme
} from "./shared";

const listing = join(import.meta.dirname, "../../plugins/figma/listing");

const rarities = ["common", "uncommon", "rare", "mythic"] as const;

/** The 1920 × 1080 layout every listing image but the icon shares: the copy in a column on the left, the plugin window on the right. */
const Slide = ({
  theme,
  screenshot,
  children
}: {
  theme: Theme;
  /** A file in `listing/ui/`, without its extension. */
  screenshot: string;
  children: ReactNode;
}): ReactElement => (
  <Page theme={theme} stripeHeight={16}>
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 44,
        position: "absolute",
        left: 128,
        top: 0,
        bottom: 0,
        width: 1040
      }}
    >
      {children}
    </div>
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        position: "absolute",
        right: 128,
        top: 96,
        width: 548,
        borderRadius: 26,
        overflow: "hidden",
        background: theme.card,
        boxShadow: `0 0 0 1px ${theme.line}, 0 40px 80px -20px rgb(20 40 58 / 0.35), 0 12px 24px -12px rgb(20 40 58 / 0.25)`
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          height: 64,
          padding: "0 24px",
          borderBottom: `1px solid ${theme.line}`,
          fontSize: 24,
          fontWeight: 600,
          lineHeight: 1
        }}
      >
        <div style={{ display: "flex", color: theme.brand }}>
          <Mark height={28} />
        </div>
        mtgkit Icons
      </div>
      <img
        src={`data:image/png;base64,${readFileSync(join(listing, "ui", `${screenshot}.png`)).toString("base64")}`}
        style={{ width: "100%" }}
      />
    </div>
  </Page>
);

/** A slide's small heading: the mark and a label. */
const Eyebrow = ({
  theme,
  children
}: {
  theme: Theme;
  children: ReactNode;
}): ReactElement => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 18,
      fontFamily: headingFont,
      fontWeight: 700,
      fontSize: 34,
      lineHeight: 1,
      letterSpacing: 1,
      color: theme.soft
    }}
  >
    <Mark height={44} />
    {children}
  </div>
);

const Heading = ({
  size,
  children
}: {
  size: number;
  children: ReactNode;
}): ReactElement => (
  <div
    style={{
      fontFamily: headingFont,
      fontWeight: 700,
      fontSize: size,
      lineHeight: 1.06,
      letterSpacing: -0.5,
      textWrap: "balance"
    }}
  >
    {children}
  </div>
);

const Text = ({
  theme,
  children
}: {
  theme: Theme;
  children: ReactNode;
}): ReactElement => (
  <div
    style={{
      fontSize: 40,
      lineHeight: 1.35,
      color: theme.soft,
      maxWidth: 940,
      textWrap: "pretty"
    }}
  >
    {children}
  </div>
);

/** A row of icons, one em tall at `size`. */
const Row = ({
  size,
  gap,
  children
}: {
  size: number;
  gap: number;
  children: ReactNode;
}): ReactElement => (
  <div style={{ display: "flex", alignItems: "center", gap, fontSize: size }}>
    {children}
  </div>
);

/** The Legends symbol in each rarity's gradient, then foil. */
const LegendsRarities = (): ReactNode => [
  ...rarities.map((rarity) => (
    <Keyrune key={rarity} icon={ssLeg} rarity={rarity} gradient />
  )),
  <Keyrune key="foil" icon={ssLeg} foil gradient />
];

const costs = (icons: readonly ManaIcon[]): ReactNode =>
  icons.map((icon) => <Mana key={icon.code} icon={icon} cost shadow />);

const slides: Record<string, ReactElement> = {
  cover: (
    <Slide theme={light} screenshot="light-default">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 28,
          fontFamily: headingFont,
          fontWeight: 700,
          fontSize: 84,
          lineHeight: 1,
          color: light.brand
        }}
      >
        <Mark height={96} />
        MTGKit Icons
      </div>
      <Heading size={118}>Every set symbol and mana symbol, in Figma.</Heading>
      <Text theme={light}>
        989 Magic: The Gathering icons as editable vectors. Search, style, then
        click or drag onto the canvas.
      </Text>
      <Row size={84} gap={30}>
        <LegendsRarities />
        <Keyrune icon={ssDom} rarity="rare" gradient />
        <Keyrune icon={ssWar} rarity="mythic" gradient />
        <Keyrune icon={ssNeo} rarity="uncommon" gradient />
        <Keyrune icon={ssMh2} rarity="rare" gradient />
      </Row>
      <Row size={66} gap={26}>
        {costs([msW, msU, msB, msR, msG, msC, msWu, ms2, msTap])}
      </Row>
    </Slide>
  ),
  "slide-1-search": (
    <Slide theme={light} screenshot="light-search">
      <Eyebrow theme={light}>Search</Eyebrow>
      <Heading size={100}>
        Find any symbol by name, code or card notation.
      </Heading>
      <Text theme={light}>
        Type a set name, a set code, a category, or a cost the way cards write
        it, such as {"{W/U}"} or {"{2/B}"}. Recently used icons stay at the top.
      </Text>
      <Row size={84} gap={30}>
        {[ssDom, ssDmu, ssM19, ssEld, ssKhm, ssZnr, ssLtr, ssOne, ssWoe].map(
          (icon) => (
            <Keyrune key={icon.code} icon={icon} />
          )
        )}
      </Row>
    </Slide>
  ),
  "slide-2-set-symbols": (
    <Slide theme={light} screenshot="light-mythic-gradient">
      <Eyebrow theme={light}>Set symbols</Eyebrow>
      <Heading size={100}>
        Rarity colours, gradients and foil, as cards print them.
      </Heading>
      <Text theme={light}>
        Pick a rarity, turn on the gradient or foil, choose a size, and every
        one of the 429 set symbols is inserted with real fills you can edit.
      </Text>
      <Row size={120} gap={44}>
        <LegendsRarities />
      </Row>
    </Slide>
  ),
  "slide-3-mana": (
    <Slide theme={dark} screenshot="dark-mana-cost">
      <Eyebrow theme={dark}>Mana and card symbols</Eyebrow>
      <Heading size={100}>Mana costs with their circles and shadows.</Heading>
      <Text theme={dark}>
        560 symbols: mana, hybrid and Phyrexian costs, tap, loyalty, card types,
        guilds and more. Follows Figma's light and dark themes, and works in
        Figma Design, FigJam and Slides.
      </Text>
      <Row size={84} gap={30}>
        {costs([msW, msU, msB, msR, msG, msWu, msTap])}
      </Row>
    </Slide>
  )
};

// The icon: the mark in the wordmark's light ink on its slate blue, drawn at 128 px and at four times the density.
const icon = (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      width: "100%",
      height: "100%",
      background: light.brand,
      color: dark.brand
    }}
  >
    <Mark height={82} />
  </div>
);

await Promise.all([
  ...Object.entries(slides).map(async ([name, slide]) =>
    renderPng(slide, join(listing, `${name}.png`), {
      width: 1920,
      height: 1080
    })
  ),
  ...[1, 4].map(async (scale) =>
    renderPng(icon, join(listing, `icon-${128 * scale}.png`), {
      width: 128 * scale,
      height: 128 * scale,
      scale
    })
  )
]);
