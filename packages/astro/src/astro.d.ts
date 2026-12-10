// Plain TypeScript, and so the type-aware lint in `vp check`, cannot read .astro files. `astro check` can, and resolves them to their real types ahead of this fallback.
declare module "*.astro" {
  import type { AstroComponentFactory } from "astro/runtime/server/index.js";

  const Component: AstroComponentFactory;
  export default Component;
}
