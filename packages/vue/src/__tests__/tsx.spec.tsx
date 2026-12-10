import { renderToString as renderKeyrune, type SetCode } from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";
import { renderToString as renderMana } from "@mtgkit/mana";
import { msW } from "@mtgkit/mana/icons";
import { renderToString } from "@vue/server-renderer";
import { createSSRApp, type GlobalComponents, type VNode } from "vue";
import { describe, expect, expectTypeOf, it } from "vite-plus/test";
import { Keyrune, Mana, type KeyruneProps, type Sprites } from "../index";

const ssr = async (render: () => VNode): Promise<string> =>
  renderToString(createSSRApp({ render }));

/** A set symbol for a card as an API returns it, rendered before and after it loads. */
const cardLine = (loaded?: { set: string; rarity: string }): VNode => (
  <Keyrune set={loaded?.set} rarity={loaded?.rarity} />
);

describe("tsx", () => {
  it("renders v1's JSX examples", async () => {
    await expect(
      ssr(() => <Keyrune set="leg" rarity="mythic" gradient fixed size="2x" />)
    ).resolves.toBe(
      renderKeyrune({
        set: "leg",
        rarity: "mythic",
        gradient: true,
        fixed: true,
        size: "2x"
      })
    );
    await expect(
      ssr(() => <Mana symbol="g" shadow fixed size="2x" />)
    ).resolves.toBe(
      renderMana({ symbol: "g", shadow: true, fixed: true, size: "2x" })
    );
  });

  it("takes icon data, class and style", async () => {
    await expect(
      ssr(() => (
        <Keyrune
          icon={ssLeg}
          title="Legends"
          class="card-set"
          style={{ color: "red" }}
        />
      ))
    ).resolves.toBe(
      renderKeyrune({
        icon: ssLeg,
        title: "Legends",
        class: "card-set"
      }).replace(
        ` aria-label="Legends"`,
        ` aria-label="Legends" style="color:red;"`
      )
    );
  });

  // Card data has the rarity as a plain string ("mythic", "special") and no set until it loads; an unknown rarity is no rarity, and a missing set draws the fallback.
  it("accepts card-shaped data: any rarity string, and a set that is undefined while the card loads", () => {
    expectTypeOf(cardLine).returns.not.toBeAny();
  });

  it("types the props: known codes, any string, and nothing that cannot work", () => {
    // Codes from card data are plain strings, and known codes autocomplete.
    const card: { set: string; cost: string } = { set: "LEG", cost: "W" };
    expectTypeOf<"leg">().toExtend<KeyruneProps["set"]>();
    expectTypeOf<SetCode>().toExtend<NonNullable<KeyruneProps["set"]>>();
    const valid = [
      <Keyrune set={card.set} />,
      <Keyrune set="leg" rarity="m" foil size="6x" sprite="/k.svg" />,
      <Keyrune icon={ssLeg} gradient />,
      <Mana symbol={card.cost} cost />,
      <Mana symbol="loyalty-up" loyalty={3} />,
      <Mana icon={msW} shadow half title="White" />,
      <Keyrune set="leg" data-set="leg" aria-describedby="name" />
    ];
    expect(valid).toHaveLength(7);
    const invalid = [
      // @ts-expect-error -- a set code or icon data is required
      <Keyrune rarity="r" />,
      // @ts-expect-error -- sprite mode and inline mode are exclusive
      <Keyrune set="leg" icon={ssLeg} />,
      // @ts-expect-error -- an inline icon has no sprite
      <Keyrune icon={ssLeg} sprite="/k.svg" />,
      // @ts-expect-error -- not a size
      <Keyrune set="leg" size="7x" />,
      // @ts-expect-error -- a Mana icon is not a Keyrune prop
      <Keyrune set="leg" cost />,
      // @ts-expect-error -- loyalty is a number
      <Mana symbol="loyalty-up" loyalty="3" />,
      // @ts-expect-error -- a symbol code or icon data is required
      <Mana cost />
    ];
    expect(invalid).toHaveLength(7);
  });

  // One shape in every mtgkit package, and a family may be `undefined`, as a URL from optional config or props often is.
  it("types sprite urls the same in every package, each optional and possibly undefined", () => {
    expectTypeOf<Sprites>().toEqualTypeOf<{
      readonly keyrune?: string | undefined;
      readonly mana?: string | undefined;
    }>();
  });

  // A project that imports the components where it uses them must not have a bare `<Keyrune>` type-check and then fail at run time; `@mtgkit/vue/global` adds them for `app.use(mtgkit)` (src/__tests__/global).
  it("leaves the global components alone unless @mtgkit/vue/global is added", () => {
    expectTypeOf<GlobalComponents>().not.toHaveProperty("Keyrune");
    expectTypeOf<GlobalComponents>().not.toHaveProperty("Mana");
  });
});
