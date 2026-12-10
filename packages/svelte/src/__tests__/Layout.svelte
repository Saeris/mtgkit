<!-- A layout as an app would write one: sets the sprites for everything below it. -->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { setSprites, type Sprites } from "../index";

  const { sprites, children }: { sprites: Sprites; children: Snippet } =
    $props();

  // Getters keep the context following the prop, as a layout passing on its data would.
  setSprites({
    get keyrune(): string | undefined {
      return sprites.keyrune;
    },
    get mana(): string | undefined {
      return sprites.mana;
    }
  });
</script>

{@render children()}
