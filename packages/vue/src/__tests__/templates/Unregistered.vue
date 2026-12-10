<!-- Type-level test, checked by vue-tsc in strict template mode: without `@mtgkit/vue/global`, a component used but neither imported nor registered is an error, as it would fail to resolve at run time. -->
<template>
  <!-- @vue-expect-error not imported, and not registered globally -->
  <Keyrune set="leg" />
</template>
