<!-- One icon of each family below a layout that sets `sprites`, and below a nested one that sets `inner` when given. -->
<script lang="ts">
  import {
    Keyrune,
    Mana,
    type KeyruneProps,
    type ManaProps,
    type Sprites
  } from "../index";
  import Layout from "./Layout.svelte";

  const {
    sprites,
    inner,
    keyrune,
    mana
  }: {
    sprites: Sprites;
    inner?: Sprites;
    keyrune: KeyruneProps;
    mana: ManaProps;
  } = $props();
</script>

{#snippet icons()}
  <Keyrune {...keyrune} /><Mana {...mana} />
{/snippet}

<Layout {sprites}>
  {#if inner}
    <Layout sprites={inner}>{@render icons()}</Layout>
  {:else}
    {@render icons()}
  {/if}
</Layout>
