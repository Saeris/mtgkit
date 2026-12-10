import { renderToString as renderKeyrune } from "@mtgkit/keyrune";
import { renderToString as renderMana } from "@mtgkit/mana";
import type { ssLeg } from "@mtgkit/keyrune/icons";
import { msMulticolor } from "@mtgkit/mana/icons";
import { render } from "svelte/server";
import { describe, expect, expectTypeOf, it } from "vite-plus/test";
import {
  Keyrune,
  Mana,
  type KeyruneProps,
  type ManaProps,
  type Sprites
} from "../index";
import { normalise } from "./markup";
import WithSprites from "./WithSprites.svelte";

/** The sprite URL of every `<use>` in the markup, without the symbol id (the core's business). */
const hrefs = (body: string): string[] =>
  [...body.matchAll(/href="(?<href>[^"#]*)#/g)].map(
    ({ groups }) => groups?.href ?? ""
  );

describe("class", () => {
  it("appends anything Svelte's class attribute takes to the classes the props give", () => {
    const { body } = render(Keyrune, {
      props: {
        set: "leg",
        rarity: "r",
        class: ["card-set", { "ss-duo": true, hidden: false }]
      }
    });
    expect(normalise(body)).toBe(
      normalise(
        renderKeyrune({ set: "leg", rarity: "r", class: "card-set ss-duo" })
      )
    );
  });

  it("lets Mana see modifier classes given as an object, so an inline icon still gets its gradient", () => {
    const { body } = render(Mana, {
      props: { icon: msMulticolor, class: { "ms-duo": true, "ms-grad": true } }
    });
    expect(normalise(body)).toBe(
      normalise(renderMana({ icon: msMulticolor, class: "ms-duo ms-grad" }))
    );
    expect(body).toContain('<linearGradient id="ms-grad-multicolor"');
  });
});

describe("attributes", () => {
  it("passes other attributes through to the root <svg>", () => {
    const { body } = render(Mana, {
      props: {
        symbol: "w",
        cost: true,
        id: "white",
        style: "--ms-cost: gold",
        "data-colour": "w",
        "aria-describedby": "cost-help"
      }
    });
    expect(normalise(body)).toBe(
      normalise(
        renderMana({ symbol: "w", cost: true }).replace(
          "<svg ",
          '<svg id="white" style="--ms-cost: gold" data-colour="w" aria-describedby="cost-help" '
        )
      )
    );
  });

  it("lets an attribute override what the props give it", () => {
    const { body } = render(Keyrune, {
      props: { set: "leg", height: "2em" }
    });
    expect(normalise(body)).toBe(
      normalise(renderKeyrune({ set: "leg" }).replace('"1em"', '"2em"'))
    );
  });

  it("leaves event handlers out of the server's markup", () => {
    const { body } = render(Keyrune, {
      props: { set: "leg", onclick: () => undefined }
    });
    expect(normalise(body)).toBe(normalise(renderKeyrune({ set: "leg" })));
  });

  it("keeps loyalty out of the root's attributes", () => {
    const { body } = render(Mana, {
      props: { symbol: "loyalty-up", loyalty: 3 }
    });
    expect(body).not.toContain("loyalty=");
  });
});

describe("sprites", () => {
  it("uses the cores' defaults without a sprite prop or context", () => {
    const { body } = render(WithSprites, {
      props: { sprites: {}, keyrune: { set: "leg" }, mana: { symbol: "w" } }
    });
    expect(hrefs(body)).toEqual(["/keyrune.svg", "/mana.svg"]);
  });

  it("takes each family's sprite from the context, falling back per family", () => {
    const { body } = render(WithSprites, {
      props: {
        sprites: { keyrune: "/assets/keyrune.svg" },
        keyrune: { set: "leg" },
        mana: { symbol: "w" }
      }
    });
    expect(hrefs(body)).toEqual(["/assets/keyrune.svg", "/mana.svg"]);
  });

  it("lets the sprite prop win over the context", () => {
    const { body } = render(WithSprites, {
      props: {
        sprites: { keyrune: "/assets/keyrune.svg", mana: "/assets/mana.svg" },
        keyrune: { set: "leg", sprite: "/cdn/keyrune.svg" },
        mana: { symbol: "w", sprite: "/cdn/mana.svg" }
      }
    });
    expect(hrefs(body)).toEqual(["/cdn/keyrune.svg", "/cdn/mana.svg"]);
  });

  it("lets a nested setSprites replace one family and keep the other from above", () => {
    const { body } = render(WithSprites, {
      props: {
        sprites: { keyrune: "/assets/keyrune.svg", mana: "/assets/mana.svg" },
        inner: { mana: "/themes/classic/mana.svg" },
        keyrune: { set: "leg" },
        mana: { symbol: "w" }
      }
    });
    expect(hrefs(body)).toEqual([
      "/assets/keyrune.svg",
      "/themes/classic/mana.svg"
    ]);
  });

  it("has no effect on inline icons, which need no sprite", () => {
    const { body } = render(WithSprites, {
      props: {
        sprites: { mana: "/assets/mana.svg" },
        keyrune: { set: "leg" },
        mana: { icon: msMulticolor }
      }
    });
    expect(hrefs(body)).toEqual(["/keyrune.svg"]);
  });
});

describe("types", () => {
  // One shape in every mtgkit package, and a family may be `undefined`, as a URL from optional config or props often is.
  it("types sprite urls the same in every package, each optional and possibly undefined", () => {
    expectTypeOf<Sprites>().toEqualTypeOf<{
      readonly keyrune?: string | undefined;
      readonly mana?: string | undefined;
    }>();
  });

  it("accept any string as a code, since codes come from card data", () => {
    expectTypeOf<{ set: string }>().toExtend<KeyruneProps>();
    expectTypeOf<{ symbol: string; cost: true }>().toExtend<ManaProps>();
    expectTypeOf<{
      set: "leg";
      rarity: "r";
      class: string[];
    }>().toExtend<KeyruneProps>();
  });

  // Card data has the rarity as a plain string ("mythic", "special") and no set until it loads; an unknown rarity is no rarity, and a missing set draws the fallback.
  it("accept card-shaped data: any rarity string, and a set that is undefined while the card loads", () => {
    expectTypeOf<{ set: string; rarity: string }>().toExtend<KeyruneProps>();
    expectTypeOf<{ set: string | undefined }>().toExtend<KeyruneProps>();
    expectTypeOf<{ rarity: string }>().not.toExtend<KeyruneProps>();
  });

  it("take either a code or an icon, and a sprite only with a code", () => {
    expectTypeOf<{ icon: typeof ssLeg }>().toExtend<KeyruneProps>();
    expectTypeOf<{
      set: "leg";
      icon: typeof ssLeg;
    }>().not.toExtend<KeyruneProps>();
    expectTypeOf<{
      icon: typeof msMulticolor;
      sprite: string;
    }>().not.toExtend<ManaProps>();
  });

  it("type loyalty as a number and the root's attributes as SVG attributes", () => {
    expectTypeOf<{ symbol: "loyalty-up"; loyalty: 3 }>().toExtend<ManaProps>();
    expectTypeOf<{
      symbol: "loyalty-up";
      loyalty: "3";
    }>().not.toExtend<ManaProps>();
    expectTypeOf<{
      set: "leg";
      "aria-describedby": string;
      onclick: () => void;
    }>().toExtend<KeyruneProps>();
  });
});
