<!-- Binds each component's `ref` as an app would, and reports the elements whenever they change. -->
<script lang="ts">
  import { Keyrune, Mana } from "../index";

  const {
    onrefs
  }: {
    onrefs: (keyrune: SVGSVGElement | undefined, mana: SVGSVGElement | undefined) => void;
  } = $props();

  let keyrune: SVGSVGElement | undefined = $state();
  let mana: SVGSVGElement | undefined = $state();

  $effect(() => {
    onrefs(keyrune, mana);
  });
</script>

<Keyrune set="leg" bind:ref={keyrune} /><Mana symbol="w" cost bind:ref={mana} />
