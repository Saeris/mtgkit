import { renderToString as renderKeyrune } from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { renderToString as renderMana } from "@mtgkit/mana";
import { msMulticolor } from "@mtgkit/mana/icons";
import { renderToString } from "@vue/server-renderer";
import { createSSRApp, defineComponent, h, type Component } from "vue";
import { describe, expect, it } from "vite-plus/test";
import { Keyrune, Mana, mtgkit, provideSprites } from "../index";
import { normalize } from "./normalize";

/** Server-renders an app whose root uses `template`, compiled at run time as an in-DOM or string template would be. */
const ssrTemplate = async (
  template: string,
  setup: (app: ReturnType<typeof createSSRApp>) => void = () => {},
  components: Record<string, Component> = {}
): Promise<string> => {
  const app = createSSRApp({ template, components });
  setup(app);
  return renderToString(app);
};

/** Renders one icon of each family below `outer` and, inside it, `inner`, both provided with `provideSprites`. */
const nested = async (
  outer: Parameters<typeof provideSprites>[0],
  inner: Parameters<typeof provideSprites>[0]
): Promise<string> => {
  const Inner = defineComponent({
    setup: () => {
      provideSprites(inner);
      return () => [h(Keyrune, { set: "leg" }), h(Mana, { symbol: "w" })];
    }
  });
  const Outer = defineComponent({
    setup: () => {
      provideSprites(outer);
      return () => h(Inner);
    }
  });
  return renderToString(createSSRApp(Outer));
};

describe("mtgkit plugin", () => {
  it("registers both components globally, so templates can use them without importing", async () => {
    await expect(
      ssrTemplate(
        `<div><Keyrune set="leg" /><mana symbol="w" /></div>`,
        (app) => app.use(mtgkit)
      )
    ).resolves.toBe(
      `<div>${renderKeyrune({ set: "leg" })}${renderMana({ symbol: "w" })}</div>`
    );
  });

  it("provides the sprite urls to the whole app", async () => {
    await expect(
      ssrTemplate(
        `<div><Keyrune set="leg" /><Mana symbol="w" /></div>`,
        (app) =>
          app.use(mtgkit, {
            sprites: { keyrune: "/assets/k.svg", mana: "/assets/m.svg" }
          })
      )
    ).resolves.toBe(
      `<div>${renderKeyrune({ set: "leg", sprite: "/assets/k.svg" })}${renderMana({ symbol: "w", sprite: "/assets/m.svg" })}</div>`
    );
  });

  it("keeps v1's way of installing one component as a plugin", async () => {
    await expect(
      ssrTemplate(
        `<div><keyrune set="leg" /><Mana symbol="w" /></div>`,
        (app) => app.use(Keyrune).use(Mana)
      )
    ).resolves.toBe(
      `<div>${renderKeyrune({ set: "leg" })}${renderMana({ symbol: "w" })}</div>`
    );
  });
});

describe("sprite url", () => {
  // The app sets Keyrune's sprite; a subtree sets Mana's; one icon in the subtree passes its own.
  const Subtree = defineComponent({
    setup: () => {
      provideSprites({ mana: "/subtree/mana.svg" });
      return () =>
        h("p", [
          h(Keyrune, { set: "leg" }),
          h(Mana, { symbol: "w" }),
          h(Keyrune, { set: "leg", sprite: "/prop/keyrune.svg" }),
          h(Mana, { symbol: "w", sprite: "/prop/mana.svg" })
        ]);
    }
  });

  it("resolves the prop first, then the nearest provided url, then the core's default", async () => {
    const app = createSSRApp({
      render: () => h("div", [h(Subtree), h(Mana, { symbol: "w" })])
    }).use(mtgkit, { sprites: { keyrune: "/app/keyrune.svg" } });
    await expect(renderToString(app)).resolves.toBe(
      `<div><p>${[
        renderKeyrune({ set: "leg", sprite: "/app/keyrune.svg" }),
        renderMana({ symbol: "w", sprite: "/subtree/mana.svg" }),
        renderKeyrune({ set: "leg", sprite: "/prop/keyrune.svg" }),
        renderMana({ symbol: "w", sprite: "/prop/mana.svg" })
      ].join("")}</p>${renderMana({ symbol: "w", sprite: "/mana.svg" })}</div>`
    );
  });

  it("merges a nested provideSprites over the one above, family by family", async () => {
    await expect(
      nested(
        { keyrune: "/outer/k.svg", mana: "/outer/m.svg" },
        { mana: "/inner/m.svg" }
      )
    ).resolves.toBe(
      `<!--[-->${renderKeyrune({ set: "leg", sprite: "/outer/k.svg" })}${renderMana({ symbol: "w", sprite: "/inner/m.svg" })}<!--]-->`
    );
  });

  // A wrapper that passes on its own optional props (`provideSprites({ keyrune: props.keyruneSprite })`) names a family without setting it; that must not undo the URL from above.
  it("keeps the url from above for a family passed as undefined", async () => {
    await expect(
      nested(
        { keyrune: "/outer/k.svg", mana: "/outer/m.svg" },
        { keyrune: undefined, mana: "/inner/m.svg" }
      )
    ).resolves.toBe(
      `<!--[-->${renderKeyrune({ set: "leg", sprite: "/outer/k.svg" })}${renderMana({ symbol: "w", sprite: "/inner/m.svg" })}<!--]-->`
    );
  });

  it("falls back to /keyrune.svg and /mana.svg with nothing provided", async () => {
    await expect(
      ssrTemplate(
        `<div><Keyrune set="leg" /><Mana symbol="w" /></div>`,
        () => {},
        {
          Keyrune,
          Mana
        }
      )
    ).resolves.toMatch(
      /href="\/keyrune\.svg#[^"]+".*href="\/mana\.svg#[^"]+"/u
    );
  });
});

describe("templates", () => {
  it("reads v1's bare boolean attributes as true", async () => {
    await expect(
      ssrTemplate(
        `<div><Keyrune set="leg" rarity="mythic" gradient fixed size="2x" /><Mana symbol="g" shadow fixed size="2x" /><Mana symbol="w" cost half /></div>`,
        () => {},
        { Keyrune, Mana }
      )
    ).resolves.toBe(
      `<div>${[
        renderKeyrune({
          set: "leg",
          rarity: "mythic",
          gradient: true,
          fixed: true,
          size: "2x"
        }),
        renderMana({ symbol: "g", shadow: true, fixed: true, size: "2x" }),
        renderMana({ symbol: "w", cost: true, half: true })
      ].join("")}</div>`
    );
  });

  it("takes a bound loyalty number", async () => {
    await expect(
      ssrTemplate(`<Mana symbol="loyalty-up" :loyalty="12" />`, () => {}, {
        Mana
      })
    ).resolves.toBe(renderMana({ symbol: "loyalty-up", loyalty: 12 }));
  });

  it("renders icon data bound from setup inline", async () => {
    const app = createSSRApp({
      components: { Keyrune },
      setup: () => ({ ssLeg }),
      template: `<Keyrune :icon="ssLeg" rarity="u" gradient title="Legends" />`
    });
    await expect(renderToString(app)).resolves.toBe(
      renderKeyrune({
        icon: ssLeg,
        rarity: "u",
        gradient: true,
        title: "Legends"
      })
    );
  });
});

describe("fallthrough attributes", () => {
  it("appends class, in any of Vue's forms, after the core's classes, once", async () => {
    await expect(
      ssrTemplate(
        `<Keyrune set="leg" rarity="r" class="card-set" :class="['ss-duo', { 'ss-border': true, hidden: false }]" />`,
        () => {},
        { Keyrune }
      )
    ).resolves.toBe(
      renderKeyrune({
        set: "leg",
        rarity: "r",
        class: "card-set ss-duo ss-border"
      })
    );
  });

  it("lets the core see the classes it reads, such as ms-grad on an inline icon", async () => {
    const markup = await renderToString(
      createSSRApp({
        render: () =>
          h(Mana, {
            icon: msMulticolor,
            class: { "ms-duo": true, "ms-grad": true }
          })
      })
    );
    expect(markup).toBe(
      renderMana({ icon: msMulticolor, class: "ms-duo ms-grad" })
    );
    expect(markup).toContain(`<linearGradient id="ms-grad-multicolor"`);
  });

  it("puts style, id, data and aria attributes on the root <svg>", async () => {
    const markup = await renderToString(
      createSSRApp({
        render: () =>
          h(Keyrune, {
            set: "leg",
            style: { color: "rebeccapurple", "--ss-inner": "gold" },
            id: "set",
            "data-set": "leg",
            "aria-describedby": "set-name",
            onClick: () => {}
          })
      })
    );
    expect(normalize(markup)).toBe(
      normalize(
        renderKeyrune({ set: "leg" }).replace(
          "<svg ",
          `<svg style="color:rebeccapurple;--ss-inner:gold;" id="set" data-set="leg" aria-describedby="set-name" `
        )
      )
    );
  });

  it("keeps title a prop, not a title attribute (which would add a second tooltip)", async () => {
    const markup = await renderToString(
      createSSRApp({ render: () => h(Mana, { symbol: "w", title: "{W}" }) })
    );
    expect(markup).toBe(renderMana({ symbol: "w", title: "{W}" }));
    expect(markup).not.toContain(` title=`);
  });
});
