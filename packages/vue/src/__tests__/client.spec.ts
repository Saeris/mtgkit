// @vitest-environment happy-dom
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
import { msW } from "@mtgkit/mana/icons";
import { renderToString } from "@vue/server-renderer";
import {
  createApp,
  createSSRApp,
  defineComponent,
  h,
  nextTick,
  reactive,
  shallowRef,
  type Component
} from "vue";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  Keyrune,
  KeyruneDefs,
  Mana,
  ManaDefs,
  provideSprites,
  type KeyruneProps,
  type ManaProps,
  type Sprites
} from "../index";
import { normalize } from "./normalize";

const unmounts: (() => void)[] = [];
const cleanUp = (): void => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.restoreAllMocks();
};

/** Mounts `root` into a fresh element on the client and returns that element. */
const mount = (root: Component): HTMLElement => {
  const target = document.createElement("div");
  const app = createApp(root);
  app.mount(target);
  unmounts.push(() => app.unmount());
  return target;
};

/** Mounts `component` with the props `props` returns, read on every render, so a test can swap them as a parent passing new data would. */
const mountWith = (
  component: Component,
  props: () => Record<string, unknown>
): HTMLElement => mount({ render: () => h(component, props()) });

describe("in the browser", () => {
  afterEach(cleanUp);

  const keyruneSprite = { set: "leg", rarity: "m", title: "Legends" } as const;
  const keyruneInline = { icon: ssLeg, rarity: "u", gradient: true } as const;
  const manaSprite = { symbol: "w", cost: true, half: true } as const;
  const manaInline = { icon: msW, cost: true, shadow: true } as const;

  it.each([
    ["keyrune sprite", Keyrune, keyruneSprite, renderKeyrune(keyruneSprite)],
    ["keyrune inline", Keyrune, keyruneInline, renderKeyrune(keyruneInline)],
    ["mana sprite", Mana, manaSprite, renderMana(manaSprite)],
    ["mana inline", Mana, manaInline, renderMana(manaInline)],
    // A gradient created outside the SVG namespace is no paint server, and the icons that point at it would paint nothing.
    ["keyrune defs", KeyruneDefs, {}, serializeKeyrune(keyruneDefs())],
    ["mana defs", ManaDefs, {}, serializeMana(manaDefs())]
  ] as const)(
    "mounts the core's markup in the SVG namespace (%s)",
    (_, component, props, markup) => {
      const target = mountWith(component, () => props);
      const elements = [...target.querySelectorAll("*")];
      // An element created outside the SVG namespace is not drawn.
      expect(elements.map(({ namespaceURI }) => namespaceURI)).toEqual(
        elements.map(() => "http://www.w3.org/2000/svg")
      );
      expect(normalize(target.innerHTML)).toBe(normalize(markup));
    }
  );

  it("updates the same <svg> in place when props change", async () => {
    const props = shallowRef<Record<string, unknown>>({ set: "leg" });
    const target = mountWith(Keyrune, () => props.value);
    const svg = target.querySelector("svg");
    props.value = {
      set: "leg",
      rarity: "m",
      title: "Legends",
      class: "card-set"
    };
    await nextTick();
    expect(target.querySelector("svg")).toBe(svg);
    expect(normalize(target.innerHTML)).toBe(
      normalize(
        renderKeyrune({
          set: "leg",
          rarity: "m",
          title: "Legends",
          class: "card-set"
        })
      )
    );
  });

  // Card data can arrive as a code first and icon data later (or the other way round): the component has to drop one mode's children for the other's.
  it.each([
    ["keyrune", Keyrune, { set: "leg" }, { icon: ssLeg, gradient: true }],
    ["mana", Mana, { symbol: "w", cost: true }, { icon: msW, cost: true }]
  ] as const)(
    "switches between sprite and inline mode (%s)",
    async (_, component, sprite, inline) => {
      const expected = (props: object): string =>
        normalize(
          component === Keyrune
            ? renderKeyrune(props as KeyruneProps)
            : renderMana(props as ManaProps)
        );
      const props = shallowRef<Record<string, unknown>>(sprite);
      const target = mountWith(component, () => props.value);
      const replace = async (next: Record<string, unknown>): Promise<void> => {
        props.value = next;
        await nextTick();
      };
      await replace(inline);
      expect(normalize(target.innerHTML)).toBe(expected(inline));
      expect(target.querySelector("use")).toBeNull();
      await replace(sprite);
      expect(normalize(target.innerHTML)).toBe(expected(sprite));
      expect(target.querySelector("use")).not.toBeNull();
    }
  );

  it("follows a reactive provideSprites object that changes after the icons render", async () => {
    const sprites = reactive<{ keyrune?: string; mana?: string }>({
      keyrune: "/a/keyrune.svg"
    });
    const target = mount(
      defineComponent({
        setup: () => {
          provideSprites(sprites satisfies Sprites);
          return () => [h(Keyrune, { set: "leg" }), h(Mana, { symbol: "w" })];
        }
      })
    );
    sprites.keyrune = "/b/keyrune.svg";
    sprites.mana = "/b/mana.svg";
    await nextTick();
    expect(
      [...target.querySelectorAll("use")].map((use) => use.getAttribute("href"))
    ).toEqual([
      expect.stringMatching(/^\/b\/keyrune\.svg#/u),
      expect.stringMatching(/^\/b\/mana\.svg#/u)
    ]);
  });
});

describe("hydration", () => {
  afterEach(cleanUp);

  it("adopts the server's markup without warnings or new nodes", async () => {
    const root = {
      render: () =>
        h("div", [
          h(KeyruneDefs),
          h(ManaDefs),
          h(Keyrune, {
            icon: ssLeg,
            rarity: "rare",
            gradient: true,
            title: "Legends",
            class: ["card-set", { owned: true }],
            style: { color: "red" }
          }),
          h(Keyrune, { set: "leg", rarity: "m" }),
          h(Mana, { symbol: "s", cost: true, half: true, title: "{S}" }),
          h(Mana, { icon: msW, cost: true, shadow: true }),
          h(Mana, { symbol: "loyalty-up", loyalty: 12 })
        ])
    };
    const target = document.createElement("div");
    target.innerHTML = await renderToString(createSSRApp(root));
    const before = [...target.querySelectorAll("*")];
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    const app = createSSRApp(root);
    app.mount(target);
    unmounts.push(() => app.unmount());
    const after = [...target.querySelectorAll("*")];
    expect(after).toHaveLength(before.length);
    expect(after.every((node, index) => node === before[index])).toBe(true);
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
