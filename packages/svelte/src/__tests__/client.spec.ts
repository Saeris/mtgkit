// @vitest-environment happy-dom
import { resolve } from "node:path";
import {
  renderToString as renderKeyrune,
  serialize as serializeKeyrune,
  sharedDefs as keyruneDefs
} from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";
import {
  renderToString as renderMana,
  serialize as serializeMana,
  sharedDefs as manaDefs
} from "@mtgkit/mana";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { flushSync, hydrate, mount, unmount, type Component } from "svelte";
import type { render } from "svelte/server";
import { createServer, normalizePath, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { resolveSource } from "../../../../scripts/source-condition";
import * as client from "../index";
import { normalise } from "./markup";
import { reactive } from "./state.svelte";
import Refs from "./Refs.svelte";
import WithSprites from "./WithSprites.svelte";

describe("in the browser", () => {
  it("creates every element in the SVG namespace, so the browser draws it", async () => {
    const target = document.createElement("div");
    const props = { symbol: "w", cost: true, half: true, title: "{W}" };
    const component = mount(client.Mana, { target, props });
    const elements = [...target.querySelectorAll("*")];
    expect(elements.map(({ tagName }) => tagName)).toEqual([
      "svg",
      "title",
      "path",
      "svg",
      "use"
    ]);
    expect(elements.map(({ namespaceURI }) => namespaceURI)).toEqual(
      elements.map(() => "http://www.w3.org/2000/svg")
    );
    expect(normalise(target.innerHTML)).toBe(normalise(renderMana(props)));
    await unmount(component);
  });

  // A gradient created outside the SVG namespace is no paint server, and the icons that point at it would paint nothing.
  it.each([
    ["keyrune", client.KeyruneDefs, serializeKeyrune(keyruneDefs())],
    ["mana", client.ManaDefs, serializeMana(manaDefs())]
  ] as const)(
    "creates the defs in the SVG namespace (%s)",
    async (_, defs, markup) => {
      const target = document.createElement("div");
      const component = mount(defs, { target });
      const elements = [...target.querySelectorAll("*")];
      expect(target.querySelector("linearGradient")).not.toBeNull();
      expect(elements.map(({ namespaceURI }) => namespaceURI)).toEqual(
        elements.map(() => "http://www.w3.org/2000/svg")
      );
      expect(normalise(target.innerHTML)).toBe(normalise(markup));
      await unmount(component);
    }
  );

  it("updates the markup in place when props change", async () => {
    const target = document.createElement("div");
    const props = reactive<client.KeyruneProps>({ set: "leg" });
    const component = mount(client.Keyrune, { target, props });
    const svg = target.querySelector("svg");
    props.rarity = "m";
    props.title = "Legends";
    props.style = "color: red;";
    flushSync();
    expect(target.querySelector("svg")).toBe(svg);
    expect(normalise(target.innerHTML)).toBe(
      normalise(
        renderKeyrune({ set: "leg", rarity: "m", title: "Legends" }).replace(
          "<svg ",
          '<svg style="color: red;" '
        )
      )
    );
    await unmount(component);
  });

  it("binds ref to each component's root <svg>, not an attribute", async () => {
    const target = document.createElement("div");
    const onrefs =
      vi.fn<(keyrune?: SVGSVGElement, mana?: SVGSVGElement) => void>();
    const component = mount(Refs, { target, props: { onrefs } });
    flushSync();
    const [keyrune, mana] = target.querySelectorAll("svg");
    expect(onrefs).toHaveBeenLastCalledWith(keyrune, mana);
    expect(keyrune).toBeInstanceOf(SVGSVGElement);
    expect(target.querySelector("[ref]")).toBeNull();
    await unmount(component);
  });

  it("follows sprite URLs that change after the icons render", async () => {
    const target = document.createElement("div");
    const props = reactive({
      sprites: { keyrune: "/a/keyrune.svg" },
      keyrune: { set: "leg" },
      mana: { symbol: "w" }
    });
    const component = mount(WithSprites, { target, props });
    props.sprites = { keyrune: "/b/keyrune.svg" };
    flushSync();
    expect(
      [...target.querySelectorAll("use")].map(
        (use) => use.getAttribute("href")?.split("#")[0]
      )
    ).toEqual(["/b/keyrune.svg", "/mana.svg"]);
    await unmount(component);
  });
});

describe("hydration", () => {
  // The server half of the round trip: this package compiled for SSR by a Vite server, as SvelteKit would load it, with the renderer that goes with it. The entry's id has a real directory so its imports resolve.
  const entry = normalizePath(resolve("ssr-entry.js"));
  let server: ViteDevServer;
  let ssr: typeof client & { render: typeof render };
  beforeAll(async () => {
    server = await createServer({
      configFile: false,
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false, ws: false },
      plugins: [
        svelte(),
        resolveSource(),
        {
          name: "ssr-entry",
          resolveId: (id) => (id === "ssr-entry" ? entry : undefined),
          load: (id) =>
            id === entry
              ? 'export { render } from "svelte/server"; export * from "@mtgkit/svelte";'
              : undefined
        }
      ]
    });
    ssr = (await server.ssrLoadModule("ssr-entry")) as typeof ssr;
    // Starting a Vite server and compiling the package takes about 4 s alone and several times that when the whole workspace is testing at once.
  }, 60_000);
  afterAll(async () => {
    await server.close();
  });

  /** Server-renders `props`, hydrates the result, and returns the elements before and after. */
  const roundTrip = <Props extends object>(
    onServer: Component<Props>,
    inBrowser: Component<Props>,
    props: NoInfer<Props>
  ): { before: Element[]; after: Element[] } => {
    const target = document.createElement("div");
    target.innerHTML = ssr.render(onServer, { props }).body;
    const before = [...target.querySelectorAll("*")];
    const component = hydrate(inBrowser, { target, props });
    const after = [...target.querySelectorAll("*")];
    void unmount(component);
    return { before, after };
  };

  it("adopts the server's markup without warnings or new nodes", () => {
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    for (const { before, after } of [
      roundTrip(ssr.Keyrune, client.Keyrune, {
        icon: ssLeg,
        rarity: "rare",
        gradient: true,
        title: "Legends"
      }),
      roundTrip(ssr.Mana, client.Mana, {
        symbol: "s",
        cost: true,
        half: true,
        title: "{S}"
      }),
      roundTrip(ssr.KeyruneDefs, client.KeyruneDefs, {}),
      roundTrip(ssr.ManaDefs, client.ManaDefs, {})
    ]) {
      expect(after).toHaveLength(before.length);
      expect(after.every((node, index) => node === before[index])).toBe(true);
    }
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
