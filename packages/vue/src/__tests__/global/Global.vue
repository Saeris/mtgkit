<!-- Type-level test, checked by vue-tsc with this folder's tsconfig, which adds `@mtgkit/vue/global`: with nothing imported, `<Keyrune>` and `<Mana>` are typed through its `GlobalComponents` augmentation for `app.use(mtgkit)`. If they were not, the expected errors below would not happen. -->
<template>
  <Keyrune set="leg" rarity="mythic" gradient fixed size="2x" />
  <Mana symbol="g" shadow fixed size="2x" />

  <!-- @vue-expect-error not a size -->
  <Keyrune set="leg" size="7x" />
  <!-- @vue-expect-error loyalty is a number: bind it -->
  <Mana symbol="loyalty-up" loyalty="3" />
</template>
