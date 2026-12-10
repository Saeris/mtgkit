import { defineComponent, type App, type VNode } from "vue";
import {
  iconElement,
  sharedDefs,
  type ManaProps as CoreProps,
  type propNames
} from "@mtgkit/mana";
import {
  extraClass,
  render,
  type DefsProps,
  type WithAttributes
} from "./render";
import { injectSprites } from "./sprites";

/**
 * Props of `Mana`: `symbol` (a code, sprite mode) or `icon` (data from `@mtgkit/mana/icons`, inline mode), never both; `size`, `fixed`, `cost`, `shadow`, `half`, `loyalty` (a number), `title`, and `sprite` in sprite mode. `class`, `style` and any other `<svg>` attribute fall through to the root `<svg>`.
 */
export type ManaProps = WithAttributes<CoreProps>;

/** A Magic mana or card symbol as an `<svg>`: a `<use>` of the Mana sprite for a `symbol` code, the paths themselves for an `icon`. Also a plugin, as in v1: `app.use(Mana)` registers it globally. */
// Both calls are marked pure: bundlers cannot see Vue's own annotation on `defineComponent` when Vue is external, and the built package is one module, so an unused component is only dropped if every call that makes it is known to be pure.
export const Mana = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ defineComponent(
    (props: ManaProps, { attrs }) => {
      const sprites = injectSprites();
      return (): VNode => {
        // The core reads `class` too: `ms-grad` and `ms-mechanic` give an inline icon its gradient.
        const extra = extraClass(attrs);
        return render(
          props.icon
            ? iconElement({ ...props, class: extra })
            : iconElement({
                ...props,
                sprite: props.sprite ?? sprites.mana,
                class: extra
              }),
          attrs
        );
      };
    },
    {
      name: "Mana",
      // `class` goes through the core, which puts it after its own classes; everything else is added to the root by `render`.
      inheritAttrs: false,
      // Booleans are declared as such so a bare attribute (`<Mana symbol="g" shadow />`) means `true`. `loyalty` is a number, so Vue warns in development about `loyalty="3"` (write `:loyalty="3"`). The others accept any value at run time (the core ignores what it does not know); their types come from `ManaProps`.
      props: {
        symbol: null,
        icon: null,
        sprite: null,
        size: null,
        fixed: Boolean,
        cost: Boolean,
        shadow: Boolean,
        half: Boolean,
        loyalty: Number,
        title: String
        // Every key the core reads but `class`, which arrives as a fallthrough attribute: a compile error here means the core has a prop this list lacks (it would land on the <svg> as an attribute) or the list has one the core dropped.
      } satisfies Record<Exclude<(typeof propNames)[number], "class">, unknown>
    }
  ),
  {
    install: (app: App): void => {
      app.component("Mana", Mana);
    }
  }
);

/**
 * Both gradients Mana's inline icons use (`ms-grad`, `ms-mechanic`), once, in a zero-size `<svg class="ms-defs">` (`@mtgkit/mana/css` takes it out of the layout). Render it once in the root component, before any icon and outside anything that can be hidden: inline gradient icons each carry a copy of their gradient under a shared id, and the page paints all of them with the first copy, which paints nothing when it sits in `display: none`.
 */
// No runtime props, so every attribute falls through to the root `<svg>`, where Vue appends `class` to the core's and lets the others win.
export const ManaDefs = /* @__PURE__ */ defineComponent(
  (_: DefsProps) => (): VNode => render(sharedDefs(), {}),
  { name: "ManaDefs" }
);
