import { defineComponent, type App, type VNode } from "vue";
import {
  iconElement,
  sharedDefs,
  type KeyruneProps as CoreProps,
  type propNames
} from "@mtgkit/keyrune";
import {
  extraClass,
  render,
  type DefsProps,
  type WithAttributes
} from "./render";
import { injectSprites } from "./sprites";

/**
 * Props of `Keyrune`: `set` (a code, sprite mode) or `icon` (data from `@mtgkit/keyrune/icons`, inline mode), never both; `rarity`, `size`, `fixed`, `gradient`, `foil`, `title`, and `sprite` in sprite mode. `class`, `style` and any other `<svg>` attribute fall through to the root `<svg>`.
 */
export type KeyruneProps = WithAttributes<CoreProps>;

/** A Magic set symbol as an `<svg>`: a `<use>` of the Keyrune sprite for a `set` code, the paths themselves for an `icon`. Also a plugin, as in v1: `app.use(Keyrune)` registers it globally. */
// Both calls are marked pure: bundlers cannot see Vue's own annotation on `defineComponent` when Vue is external, and the built package is one module, so an unused component is only dropped if every call that makes it is known to be pure.
export const Keyrune = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ defineComponent(
    (props: KeyruneProps, { attrs }) => {
      const sprites = injectSprites();
      return (): VNode => {
        const extra = extraClass(attrs);
        return render(
          props.icon
            ? iconElement({ ...props, class: extra })
            : iconElement({
                ...props,
                sprite: props.sprite ?? sprites.keyrune,
                class: extra
              }),
          attrs
        );
      };
    },
    {
      name: "Keyrune",
      // `class` goes through the core, which puts it after its own classes; everything else is added to the root by `render`.
      inheritAttrs: false,
      // Booleans are declared as such so a bare attribute (`<Keyrune set="leg" foil />`) means `true`. The others accept any value at run time (the cores ignore what they do not know); their types come from `KeyruneProps`.
      props: {
        set: null,
        icon: null,
        sprite: null,
        rarity: null,
        size: null,
        fixed: Boolean,
        gradient: Boolean,
        foil: Boolean,
        title: String
        // Every key the core reads but `class`, which arrives as a fallthrough attribute: a compile error here means the core has a prop this list lacks (it would land on the <svg> as an attribute) or the list has one the core dropped.
      } satisfies Record<Exclude<(typeof propNames)[number], "class">, unknown>
    }
  ),
  {
    install: (app: App): void => {
      app.component("Keyrune", Keyrune);
    }
  }
);

/**
 * Every gradient Keyrune's inline icons use, once, in a zero-size `<svg class="ss-defs">` (`@mtgkit/keyrune/css` takes it out of the layout). Render it once in the root component, before any icon and outside anything that can be hidden: inline gradient icons each carry a copy of their gradient under a shared id, and the page paints all of them with the first copy, which paints nothing when it sits in `display: none`.
 */
// No runtime props, so every attribute falls through to the root `<svg>`, where Vue appends `class` to the core's and lets the others win.
export const KeyruneDefs = /* @__PURE__ */ defineComponent(
  (_: DefsProps) => (): VNode => render(sharedDefs(), {}),
  { name: "KeyruneDefs" }
);
