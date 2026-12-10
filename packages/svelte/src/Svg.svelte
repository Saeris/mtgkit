<!-- Renders a core's element description as real SVG elements. The namespace option makes every element here, the dynamic ones included, an SVG element on the client; a snippet would otherwise reset them to HTML. -->
<svelte:options namespace="svg" />

<script lang="ts">
  import type { SvgElement as KeyruneElement } from "@mtgkit/keyrune";
  import type { SvgElement as ManaElement } from "@mtgkit/mana";
  import type { SvgAttributes } from "./types";

  type Element = KeyruneElement | ManaElement;

  let {
    element,
    attributes,
    ref = $bindable()
  }: {
    element: Element;
    /** Passed through to the root `<svg>`, after the core's own attributes. */
    attributes: Omit<SvgAttributes, "class">;
    /** The root `<svg>` once mounted. */
    ref?: SVGSVGElement | undefined;
  } = $props();
</script>

{#snippet node({ tag, attributes: own, children }: Element)}
  <svelte:element this={tag} {...own}>
    {#each children as child}
      {#if typeof child === "string"}{child}{:else}{@render node(child)}{/if}
    {/each}
  </svelte:element>
{/snippet}

<!-- The root is always an <svg>; written out so that only it is bound to `ref`. -->
<svg {...element.attributes} {...attributes} bind:this={ref}>
  {#each element.children as child}
    {#if typeof child === "string"}{child}{:else}{@render node(child)}{/if}
  {/each}
</svg>
