<!-- Every gradient Keyrune's inline icons use, once, in a zero-size `<svg class="ss-defs">` (`@mtgkit/keyrune/css` takes it out of the layout). Render it once in the root layout, before any icon and outside anything that can be hidden: inline gradient icons each carry a copy of their gradient under a shared id, and the page paints all of them with the first copy, which paints nothing when it sits in `display: none`. -->
<script lang="ts">
  import { sharedDefs } from "@mtgkit/keyrune";
  import { clsx } from "clsx";
  import Svg from "./Svg.svelte";
  import type { DefsProps } from "./types";

  const { class: className, ...attributes }: DefsProps = $props();

  const defs = sharedDefs();
  // The caller's classes go after the core's, which keeps the element out of the layout.
  const element = $derived({
    ...defs,
    attributes: {
      ...defs.attributes,
      class: clsx(defs.attributes.class, className)
    }
  });
</script>

<Svg {element} {attributes} />
