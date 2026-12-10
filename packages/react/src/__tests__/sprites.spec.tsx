import { renderToStaticMarkup } from "react-dom/server";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { describe, expect, it } from "vite-plus/test";
import { Keyrune, Mana, SpriteProvider, type Sprites } from "../index";
import * as server from "../server";

/** The `href` of every `<use>` in the markup. */
const hrefs = (markup: string): string[] =>
  [...markup.matchAll(/<use href="(?<href>[^"#]*)#/gu)].map(
    ({ groups }) => groups?.href ?? ""
  );

const both = (
  <>
    <Keyrune set="leg" />
    <Mana symbol="w" />
  </>
);
const custom: Sprites = { keyrune: "/static/k.svg", mana: "/static/m.svg" };
const keyruneOnly: Sprites = { keyrune: "/static/k.svg" };
const manaOnly: Sprites = { mana: "/section/m.svg" };

describe("sprite url resolution", () => {
  it("falls back to each core's default without a provider", () => {
    expect(hrefs(renderToStaticMarkup(both))).toEqual([
      "/keyrune.svg",
      "/mana.svg"
    ]);
  });

  it("takes each family's url from a provider", () => {
    expect(
      hrefs(
        renderToStaticMarkup(
          <SpriteProvider sprites={custom}>{both}</SpriteProvider>
        )
      )
    ).toEqual(["/static/k.svg", "/static/m.svg"]);
  });

  it("lets the sprite prop win over a provider", () => {
    expect(
      hrefs(
        renderToStaticMarkup(
          <SpriteProvider sprites={custom}>
            <Keyrune set="leg" sprite="/own/k.svg" />
            <Mana symbol="w" sprite="/own/m.svg" />
          </SpriteProvider>
        )
      )
    ).toEqual(["/own/k.svg", "/own/m.svg"]);
  });

  it("keeps the default for a family the provider leaves out", () => {
    expect(
      hrefs(
        renderToStaticMarkup(
          <SpriteProvider sprites={keyruneOnly}>{both}</SpriteProvider>
        )
      )
    ).toEqual(["/static/k.svg", "/mana.svg"]);
  });

  it("merges nested providers, the inner one overriding only what it names", () => {
    expect(
      hrefs(
        renderToStaticMarkup(
          <SpriteProvider sprites={custom}>
            <SpriteProvider sprites={manaOnly}>{both}</SpriteProvider>
          </SpriteProvider>
        )
      )
    ).toEqual(["/static/k.svg", "/section/m.svg"]);
  });

  it("does not touch inline icons, which need no sprite", () => {
    const markup = renderToStaticMarkup(
      <SpriteProvider sprites={custom}>
        <Keyrune icon={ssLeg} />
      </SpriteProvider>
    );
    expect(markup).not.toContain("<use");
    expect(markup).toContain(`d="${ssLeg.layers[0]?.d ?? "missing"}"`);
  });

  it("ignores the provider in the react server components entry, which cannot read context", () => {
    // What a server component gets: the sprite prop, else the default. The provider still reaches client components below it.
    expect(
      hrefs(
        renderToStaticMarkup(
          <SpriteProvider sprites={custom}>
            <server.Keyrune set="leg" />
            <server.Mana symbol="w" />
            <server.Keyrune set="leg" sprite="/own/k.svg" />
            <server.Mana symbol="w" sprite="/own/m.svg" />
          </SpriteProvider>
        )
      )
    ).toEqual(["/keyrune.svg", "/mana.svg", "/own/k.svg", "/own/m.svg"]);
  });
});
