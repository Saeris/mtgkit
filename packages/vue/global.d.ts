// Opt-in template types for `app.use(mtgkit)`, which registers `Keyrune` and `Mana` globally. Not part of the main entry, so a project that imports the components where it uses them gets an error for a bare `<Keyrune>` it never registered rather than a failure at run time. Add it with `/// <reference types="@mtgkit/vue/global" />` or `"types": ["@mtgkit/vue/global"]`.
import type { Keyrune, Mana } from "@mtgkit/vue";

declare module "vue" {
  interface GlobalComponents {
    Keyrune: typeof Keyrune;
    Mana: typeof Mana;
  }
}
