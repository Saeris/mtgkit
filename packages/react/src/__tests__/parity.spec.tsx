import * as keyrune from "@mtgkit/keyrune";
import * as keyruneIcons from "@mtgkit/keyrune/icons";
import * as mana from "@mtgkit/mana";
import * as manaIcons from "@mtgkit/mana/icons";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vite-plus/test";
import { Keyrune, KeyruneDefs, Mana, ManaDefs } from "../index";
import * as server from "../server";
import { reactNames } from "../svg";
import { ssr, withRoot } from "./markup";

const { ss40k, ssLeg } = keyruneIcons;
const { msAbilityFlying, msLoyaltyUp, msMulticolor, msS, msW, msWu } =
  manaIcons;

/** `Keyrune` rendered with the core's props (`class` becomes `className`), normalised. */
const renderKeyrune = ({
  class: className,
  ...props
}: keyrune.KeyruneProps): string =>
  ssr(<Keyrune {...props} className={className} />);
const renderMana = ({ class: className, ...props }: mana.ManaProps): string =>
  ssr(<Mana {...props} className={className} />);

/** A `class` prop as plain JavaScript can pass it, past the types. */
const untypedClass: object = { class: "b" };

const letters: readonly keyrune.RarityAlias[] = ["c", "u", "r", "m", "t"];
const keyruneStyle = { color: "red", fontSize: 24 };
const manaStyle = { verticalAlign: "middle" };
const title = `Urza's <Saga> & "Friends"`;

const keyruneCases: readonly [string, keyrune.KeyruneProps][] = [
  // PLAN.md's markup listing.
  ["a rare set symbol", { set: "leg", rarity: "r" }],
  [
    "every prop with an upper-case code",
    { set: "LEG", rarity: "m", size: "2x", fixed: true, title: "Legends" }
  ],
  ["an alias in foil", { set: "xdnd", foil: true }],
  ["an unknown code", { set: "zzz" }],
  ["an inline gradient", { icon: ssLeg, rarity: "uncommon", gradient: true }],
  ["an inline duo icon", { icon: ss40k, rarity: "rare", class: "ss-duo" }],
  [
    "a custom sprite and class",
    { set: "leg", sprite: "/assets/keyrune.svg", class: "card-set" }
  ],
  // Every rarity and alias, both modes.
  ...[...keyrune.rarities, ...letters].flatMap(
    (rarity): [string, keyrune.KeyruneProps][] => [
      [`rarity ${rarity}`, { set: "leg", rarity }],
      [
        `inline rarity ${rarity} with a gradient`,
        { icon: ssLeg, rarity, gradient: true }
      ]
    ]
  ),
  // Every size, both modes.
  ...keyrune.sizes.flatMap((size): [string, keyrune.KeyruneProps][] => [
    [`size ${size}`, { set: "leg", size }],
    [`inline size ${size}`, { icon: ssLeg, size, fixed: true }]
  ]),
  ["a gradient without a rarity", { set: "leg", gradient: true }],
  ["foil over a rarity", { set: "leg", rarity: "m", foil: true }],
  ["inline foil", { icon: ssLeg, rarity: "m", foil: true }],
  [
    "duo and border classes",
    { set: "40k", rarity: "m", class: "ss-duo ss-border" }
  ],
  [
    "inline duo and border classes",
    { icon: ss40k, rarity: "u", class: "ss-duo ss-border" }
  ],
  ["a title that needs escaping", { set: "leg", title }],
  ["an inline title", { icon: ssLeg, title: "Legends", foil: true }],
  ["an unknown code with a title", { set: "zzz", title: "Unknown" }]
];

const manaCases: readonly [string, mana.ManaProps][] = [
  // PLAN.md's markup listing.
  ["a symbol", { symbol: "w" }],
  [
    "every plain prop with an upper-case code",
    { symbol: "W", size: "2x", fixed: true, title: "{W}" }
  ],
  ["a cost", { symbol: "r", cost: true }],
  ["a split cost", { symbol: "wu", cost: true }],
  ["a Phyrexian cost", { symbol: "wp", cost: true }],
  ["a snow cost", { symbol: "s", cost: true }],
  ["a shadow", { symbol: "r", shadow: true }],
  ["a half cost", { symbol: "w", cost: true, half: true }],
  ["a fixed-width cost", { symbol: "w", cost: true, fixed: true }],
  ["a two-digit loyalty number", { symbol: "loyalty-up", loyalty: 12 }],
  ["loyalty zero", { symbol: "loyalty-zero", loyalty: 0 }],
  ["a dfc class", { symbol: "dfc-day", class: "ms-dfc" }],
  [
    "duo colour classes",
    { symbol: "school-witherbloom", class: "ms-duo ms-duo-color" }
  ],
  ["an alias", { symbol: "energy" }],
  ["an unknown code", { symbol: "zzz" }],
  ["an unknown code as a cost", { symbol: "zzz", cost: true }],
  ["an inline split cost", { icon: msWu, cost: true }],
  [
    "an inline gradient",
    { icon: msMulticolor, class: "ms-duo ms-duo-color ms-grad" }
  ],
  ["an inline loyalty number", { icon: msLoyaltyUp, loyalty: 3 }],
  [
    "a custom sprite and class",
    {
      symbol: "w",
      sprite: "/assets/mana.svg",
      class: "card-cost",
      cost: true,
      size: "3x"
    }
  ],
  // Beyond the listing.
  ...mana.sizes.flatMap((size): [string, mana.ManaProps][] => [
    [`size ${size}`, { symbol: "g", size }],
    [`inline cost size ${size}`, { icon: msW, cost: true, size }]
  ]),
  ["an inline snow cost", { icon: msS, cost: true }],
  ["an inline half cost", { icon: msW, cost: true, half: true }],
  ["an inline shadow", { icon: msW, shadow: true, fixed: true }],
  ["a half symbol without a cost", { symbol: "w", half: true }],
  ["a split half cost", { symbol: "wu", cost: true, half: true }],
  ["loyalty twenty", { symbol: "loyalty-down", loyalty: 20 }],
  ["loyalty start", { symbol: "loyalty-start", loyalty: 5 }],
  ["loyalty out of range", { symbol: "loyalty-up", loyalty: 21 }],
  ["a negative loyalty", { symbol: "loyalty-up", loyalty: -1 }],
  ["a fractional loyalty", { symbol: "loyalty-up", loyalty: 2.5 }],
  ["loyalty on another symbol", { symbol: "w", loyalty: 3 }],
  [
    "a loyalty outline",
    { symbol: "loyalty-up", loyalty: 7, class: "ms-loyalty-outline" }
  ],
  [
    "an inline mechanic gradient",
    { icon: msAbilityFlying, class: "ms-mechanic" }
  ],
  ["a title that needs escaping", { symbol: "w", cost: true, title }],
  ["an inline title", { icon: msW, title: "{W}" }],
  ["an unknown code with a title", { symbol: "zzz", title: "Unknown" }]
];

/** Every attribute name anywhere in `element`. */
const attributeNames = (
  element: keyrune.SvgElement | mana.SvgElement
): string[] => [
  ...Object.keys(element.attributes),
  ...element.children.flatMap((child) =>
    typeof child === "string" ? [] : attributeNames(child)
  )
];

describe("react-dom/server output", () => {
  // React reports what it does not accept (an unknown attribute name, a misspelt one such as `stop-color`) through console.error and renders it anyway, so parity alone would not catch it: make that throw out of the render.
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      throw new Error(args.map(String).join(" "));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("keyrune", () => {
    it.each(keyruneCases)("renders %s as the core does", (_, props) => {
      expect(renderKeyrune(props)).toBe(
        withRoot(keyrune.renderToString(props))
      );
    });

    it("passes other attributes through to the root svg", () => {
      expect(
        ssr(
          <Keyrune
            set="leg"
            id="legends"
            data-testid="set"
            aria-describedby="legend-note"
            style={keyruneStyle}
            tabIndex={-1}
            focusable="false"
          />
        )
      ).toBe(
        withRoot(keyrune.renderToString({ set: "leg" }), {
          id: "legends",
          "data-testid": "set",
          "aria-describedby": "legend-note",
          style: "color:red;font-size:24px",
          tabindex: "-1",
          focusable: "false"
        })
      );
    });

    // The types forbid `class`, but JavaScript callers (and code ported from other frameworks) pass it; React would write it beside `className` as a second class attribute.
    it("merges a class passed from untyped code into className", () => {
      expect(ssr(<Keyrune set="leg" className="a" {...untypedClass} />)).toBe(
        withRoot(keyrune.renderToString({ set: "leg", class: "a b" }))
      );
      expect(ssr(<Keyrune set="leg" {...untypedClass} />)).toBe(
        withRoot(keyrune.renderToString({ set: "leg", class: "b" }))
      );
    });

    it("lets a pass-through attribute override the core's on the root", () => {
      expect(ssr(<Keyrune set="leg" height="2em" />)).toBe(
        withRoot(keyrune.renderToString({ set: "leg" }).replace("1em", "2em"))
      );
    });
  });

  describe("mana", () => {
    it.each(manaCases)("renders %s as the core does", (_, props) => {
      expect(renderMana(props)).toBe(withRoot(mana.renderToString(props)));
    });

    it("passes other attributes through to the root svg", () => {
      expect(
        ssr(
          <Mana
            symbol="w"
            cost
            id="white"
            data-testid="cost"
            style={manaStyle}
          />
        )
      ).toBe(
        withRoot(mana.renderToString({ symbol: "w", cost: true }), {
          id: "white",
          "data-testid": "cost",
          style: "vertical-align:middle"
        })
      );
    });

    it("merges a class passed from untyped code into className", () => {
      expect(ssr(<Mana symbol="w" className="a" {...untypedClass} />)).toBe(
        withRoot(mana.renderToString({ symbol: "w", class: "a b" }))
      );
    });
  });

  describe("defs", () => {
    it("renders each core's shared gradients as the core does", () => {
      expect(ssr(<KeyruneDefs />)).toBe(
        withRoot(keyrune.serialize(keyrune.sharedDefs()))
      );
      expect(ssr(<ManaDefs />)).toBe(
        withRoot(mana.serialize(mana.sharedDefs()))
      );
    });

    // The core's class is what keeps the element out of the layout, so a caller's className is added to it, not put in its place.
    it("appends className to the core's class and passes other attributes through", () => {
      expect(
        ssr(<KeyruneDefs className="page-defs" data-testid="defs" />)
      ).toBe(
        withRoot(
          keyrune
            .serialize(keyrune.sharedDefs())
            .replace('class="ss-defs"', 'class="ss-defs page-defs"'),
          { "data-testid": "defs" }
        )
      );
    });

    // Server components resolve `react-server` to server.ts: it has to offer the same components.
    it("is the same component in the react server components entry", () => {
      expect(server.KeyruneDefs).toBe(KeyruneDefs);
      expect(server.ManaDefs).toBe(ManaDefs);
    });
  });

  describe("every icon", () => {
    // Codes come from the cores' metadata, inline icons from every `./icons` export, each in several modes, so a drawing the matrix above misses still has to render as the core does.
    const keyruneSweep: keyrune.KeyruneProps[] = [
      ...keyrune.sets.flatMap(({ code }): keyrune.KeyruneProps[] => [
        { set: code },
        { set: code, rarity: "m", foil: true, class: "ss-duo ss-border" }
      ]),
      ...Object.values(keyruneIcons).flatMap((icon): keyrune.KeyruneProps[] => [
        { icon },
        { icon, rarity: "r", gradient: true, class: "ss-duo ss-border" }
      ])
    ];
    const manaSweep: mana.ManaProps[] = [
      ...mana.symbols.flatMap(({ code }): mana.ManaProps[] => [
        { symbol: code },
        { symbol: code, cost: true, loyalty: 10 },
        { symbol: code, shadow: true, half: true }
      ]),
      ...Object.values(manaIcons).flatMap((icon): mana.ManaProps[] => [
        { icon, loyalty: 10, class: "ms-grad ms-mechanic" },
        { icon, cost: true },
        { icon, shadow: true, half: true, fixed: true }
      ])
    ];

    it("renders every keyrune set and icon as the core does", () => {
      const mismatches = keyruneSweep.filter(
        (props) =>
          renderKeyrune(props) !== withRoot(keyrune.renderToString(props))
      );
      expect(mismatches).toEqual([]);
    });

    it("renders every mana symbol and icon as the core does", () => {
      const mismatches = manaSweep.filter(
        (props) => renderMana(props) !== withRoot(mana.renderToString(props))
      );
      expect(mismatches).toEqual([]);
    });

    it("knows every attribute name the cores emit that react spells differently", () => {
      // React takes `aria-*` and single-word or camelCase names as they are; any other hyphenated name needs an entry in `reactNames`, or React would warn and the parity above would only hold by accident.
      const names = new Set([
        ...keyruneSweep.flatMap((props) =>
          attributeNames(keyrune.iconElement(props))
        ),
        ...manaSweep.flatMap((props) => attributeNames(mana.iconElement(props)))
      ]);
      const unmapped = [...names].filter(
        (name) =>
          (name === "class" ||
            (name.includes("-") && !name.startsWith("aria-"))) &&
          !(name in reactNames)
      );
      expect(unmapped).toEqual([]);
      expect(
        [...names].filter((name) => name in reactNames).toSorted()
      ).toEqual(Object.keys(reactNames).toSorted());
    });
  });
});
