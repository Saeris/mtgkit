<script lang="ts">
  import {
    iconElement,
    propNames,
    type ManaProps as CoreProps
  } from "@mtgkit/mana";
  import { clsx } from "clsx";
  import { partition } from "./partition";
  import { getSprites } from "./sprites";
  import Svg from "./Svg.svelte";
  import type { ManaProps } from "./types";

  let { class: className, ref = $bindable(), ...props }: ManaProps = $props();

  const sprites = getSprites();

  // The core's props, by the core's own list; everything else is an attribute for the <svg>.
  const parts = $derived(partition(props, propNames));
  const element = $derived.by(() => {
    const [core] = parts;
    const own = { ...core, class: clsx(className) };
    // The cast is sound: the keys are the core's own, from a props type built on the core's.
    return iconElement(
      (core.icon ? own : { ...own, sprite: core.sprite ?? sprites.mana }) as CoreProps
    );
  });
</script>

<Svg {element} attributes={parts[1]} bind:ref />
