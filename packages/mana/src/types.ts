import type { LayerRole } from "./paints";

/** One painted layer of an icon, bottom to top. */
export interface IconLayer {
  readonly role: LayerRole;
  /** Path data in the icon's viewBox. */
  readonly d: string;
}

/** An icon's data, as exported by `@mtgkit/mana/icons` (`msW`, `ms2`, `msAbilityFlying`, …): everything inline rendering needs. */
export interface IconData {
  /** The canonical symbol code: the sprite symbol id and the `ms-{code}` class. */
  readonly code: string;
  readonly name: string;
  readonly viewBox: string;
  readonly layers: readonly IconLayer[];
}
