import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      // `vp check` does not read .astro files, so the build type-checks them first.
      build: {
        command: "vp exec astro check && vp exec astro build",
        cache: true
      }
    }
  }
});
