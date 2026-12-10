<!-- Type-level test, checked by vue-tsc in strict template mode (the package's build task): what a `<script setup>` template may and may not write. Every `@vue-expect-error` must be an error, and everything else must not. -->
<script setup lang="ts">
import { ssLeg } from "@mtgkit/keyrune/icons";
import { msW } from "@mtgkit/mana/icons";
import { Keyrune, KeyruneDefs, Mana, ManaDefs } from "../../index";

// Codes from card data are plain strings, and so is the rarity ("mythic", "special"); an unknown rarity is no rarity.
const card: { set: string; cost: string; rarity: string } = {
  set: "LEG",
  cost: "W",
  rarity: "mythic"
};
// Card data that has not loaded yet.
const loading: { set: string } | undefined = card.set === "" ? card : undefined;
const onClick = (): void => {};
</script>

<template>
  <KeyruneDefs />
  <ManaDefs id="mana-defs" class="page-defs" />
  <Keyrune :set="card.set" :rarity="card.rarity" />
  <Keyrune :set="loading?.set" />
  <Keyrune set="leg" rarity="m" gradient foil fixed size="2x" title="Legends" />
  <Keyrune :icon="ssLeg" rarity="uncommon" :gradient="true" />
  <Keyrune set="leg" sprite="/assets/keyrune.svg" />
  <Keyrune
    set="leg"
    class="card-set"
    :class="['ss-duo', { 'ss-border': true }]"
    :style="{ color: 'red' }"
  />
  <Keyrune set="leg" id="set" aria-describedby="name" @click="onClick" />
  <Mana :symbol="card.cost" cost shadow half fixed size="3x" />
  <Mana symbol="loyalty-up" :loyalty="3" />
  <Mana :icon="msW" title="White" class="ms-duo" />

  <!-- @vue-expect-error a set code or icon data is required -->
  <Keyrune rarity="r" />
  <!-- @vue-expect-error sprite mode and inline mode are exclusive -->
  <Keyrune set="leg" :icon="ssLeg" />
  <!-- @vue-expect-error an inline icon has no sprite -->
  <Keyrune :icon="ssLeg" sprite="/assets/keyrune.svg" />
  <!-- @vue-expect-error not a size -->
  <Keyrune set="leg" size="7x" />
  <!-- @vue-expect-error loyalty is a number: bind it -->
  <Mana symbol="loyalty-up" loyalty="3" />
  <!-- @vue-expect-error a Keyrune icon is not a Mana icon's data -->
  <Mana :icon="ssLeg" />
  <!-- @vue-expect-error not a prop or an <svg> attribute (strict templates) -->
  <Mana symbol="w" rarity="r" />
  <!-- @vue-expect-error the defs take no icon props -->
  <KeyruneDefs set="leg" />
</template>
