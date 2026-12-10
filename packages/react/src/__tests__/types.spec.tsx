import { createRef, type ReactElement } from "react";
import type { SetCode } from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";
import type { SymbolCode } from "@mtgkit/mana";
import { msW } from "@mtgkit/mana/icons";
import { describe, expectTypeOf, it } from "vite-plus/test";
import {
  Keyrune,
  Mana,
  SpriteProvider,
  type KeyruneProps,
  type ManaProps,
  type Sprites
} from "../index";
import * as server from "../server";

// These assertions are checked by the type checker (`vp check`); at run time the elements are only created, never rendered. A stale `@ts-expect-error` is itself a type error, so each one proves its line is rejected.
// Codes as card data has them: typed as plain strings.
const card: Record<"set" | "symbol", string> = { set: "LEG", symbol: "W" };
const style = { color: "red" };
const onClick = (): void => undefined;
const svgRef = createRef<SVGSVGElement>();
const divRef = createRef<HTMLDivElement>();
const sprites: Sprites = { keyrune: "/k.svg", mana: "/m.svg" };
const lorcana = { lorcana: "/l.svg" };
/** A set symbol for a card as an API returns it, rendered before and after it loads. */
const cardLine = (loaded?: { set: string; rarity: string }): ReactElement => (
  <Keyrune set={loaded?.set} rarity={loaded?.rarity} />
);

describe("keyrune props", () => {
  it("accepts a code from the set list or any string, since codes come from card data", () => {
    expectTypeOf<SetCode>().toExtend<NonNullable<KeyruneProps["set"]>>();
    // Still a union of literals plus a string, not widened to `string`, so editors list the codes.
    expectTypeOf<Extract<KeyruneProps["set"], "leg">>().toEqualTypeOf<"leg">();
    expectTypeOf(<Keyrune set="leg" />).not.toBeAny();
    expectTypeOf(<Keyrune set={card.set} rarity="m" />).not.toBeAny();
  });

  it("keeps every v1 prop", () => {
    expectTypeOf(
      <Keyrune
        set="leg"
        rarity="mythic"
        size="2x"
        fixed
        gradient
        foil
        className="x"
      />
    ).not.toBeAny();
    expectTypeOf(<Keyrune set="leg" rarity="t" />).not.toBeAny();
  });

  // Card data has the rarity as a plain string ("mythic", "special") and no set until it loads; an unknown rarity is no rarity, and a missing set draws the fallback.
  it("accepts card-shaped data: any rarity string, and a set that is undefined while the card loads", () => {
    expectTypeOf(cardLine).returns.not.toBeAny();
  });

  it("takes an icon from @mtgkit/keyrune/icons in inline mode", () => {
    expectTypeOf(<Keyrune icon={ssLeg} title="Legends" />).not.toBeAny();
  });

  it("rejects what can be caught statically", () => {
    // @ts-expect-error: `set` and `icon` are two modes, not one.
    expectTypeOf(<Keyrune set="leg" icon={ssLeg} />).not.toBeAny();
    // @ts-expect-error: one of them is required.
    expectTypeOf(<Keyrune rarity="r" />).not.toBeAny();
    // @ts-expect-error: an inline icon has no sprite.
    expectTypeOf(<Keyrune icon={ssLeg} sprite="/k.svg" />).not.toBeAny();
    // @ts-expect-error: not a size.
    expectTypeOf(<Keyrune set="leg" size="7x" />).not.toBeAny();
    // @ts-expect-error: React's name is className.
    expectTypeOf(<Keyrune set="leg" class="x" />).not.toBeAny();
    // @ts-expect-error: a Mana icon is not a Keyrune icon.
    expectTypeOf(<Keyrune icon={msW} />).not.toBeAny();
    // @ts-expect-error: the icon draws its own children.
    expectTypeOf(<Keyrune set="leg">text</Keyrune>).not.toBeAny();
  });
});

describe("mana props", () => {
  it("accepts a code from the symbol list or any string", () => {
    expectTypeOf<SymbolCode>().toExtend<NonNullable<ManaProps["symbol"]>>();
    expectTypeOf<Extract<ManaProps["symbol"], "w">>().toEqualTypeOf<"w">();
    expectTypeOf(<Mana symbol={card.symbol} cost />).not.toBeAny();
  });

  it("keeps every v1 prop, with loyalty as a number", () => {
    expectTypeOf(
      <Mana symbol="loyalty-up" size="3x" cost shadow half fixed loyalty={3} />
    ).not.toBeAny();
    expectTypeOf<ManaProps["loyalty"]>().toEqualTypeOf<number | undefined>();
  });

  it("rejects what can be caught statically", () => {
    // @ts-expect-error: `symbol` and `icon` are two modes, not one.
    expectTypeOf(<Mana symbol="w" icon={msW} />).not.toBeAny();
    // @ts-expect-error: one of them is required.
    expectTypeOf(<Mana cost />).not.toBeAny();
    // @ts-expect-error: loyalty is a number.
    expectTypeOf(<Mana symbol="loyalty-up" loyalty="3" />).not.toBeAny();
    // @ts-expect-error: a Keyrune icon is not a Mana icon.
    expectTypeOf(<Mana icon={ssLeg} />).not.toBeAny();
    // @ts-expect-error: Keyrune's props are not Mana's.
    expectTypeOf(<Mana symbol="w" rarity="r" />).not.toBeAny();
  });
});

describe("svg attributes and refs", () => {
  it("passes svg attributes and event handlers through", () => {
    expectTypeOf(
      <Keyrune
        set="leg"
        style={style}
        id="x"
        aria-describedby="y"
        data-set="leg"
        onClick={onClick}
      />
    ).not.toBeAny();
    expectTypeOf(
      <Mana symbol="w" style={style} focusable="false" />
    ).not.toBeAny();
  });

  it("types the ref as the root svg element", () => {
    expectTypeOf(<Keyrune ref={svgRef} set="leg" />).not.toBeAny();
    expectTypeOf(<Mana ref={svgRef} symbol="w" />).not.toBeAny();
    // @ts-expect-error: the root is an svg, not a div.
    expectTypeOf(<Keyrune ref={divRef} set="leg" />).not.toBeAny();
  });
});

describe("sprite provider and server entry", () => {
  // One shape in every mtgkit package, and a family may be `undefined`, as a URL from optional config or props often is.
  it("types sprite urls the same in every package, each optional and possibly undefined", () => {
    expectTypeOf<Sprites>().toEqualTypeOf<{
      readonly keyrune?: string | undefined;
      readonly mana?: string | undefined;
    }>();
  });

  it("takes a url per family", () => {
    expectTypeOf(
      <SpriteProvider sprites={sprites}>x</SpriteProvider>
    ).not.toBeAny();
    // @ts-expect-error: only the two families.
    const other = <SpriteProvider sprites={lorcana}>x</SpriteProvider>;
    expectTypeOf(other).not.toBeAny();
  });

  it("gives the react server components entry the same api", () => {
    expectTypeOf(server.Keyrune).toEqualTypeOf(Keyrune);
    expectTypeOf(server.Mana).toEqualTypeOf(Mana);
    expectTypeOf(server.SpriteProvider).toEqualTypeOf(SpriteProvider);
  });
});
