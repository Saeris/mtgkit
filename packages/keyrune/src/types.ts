import type { LayerRole } from "./paints";

/** One painted layer of an icon, bottom to top. */
export interface IconLayer {
  readonly role: LayerRole;
  /** Path data in the icon's viewBox. */
  readonly d: string;
}

/** An icon's data, as exported by `@mtgkit/keyrune/icons` (`ssLeg`, `ss10e`, …): everything inline rendering needs. */
export interface IconData {
  /** The canonical set code: the sprite symbol id and the `ss-{code}` class. */
  readonly code: string;
  readonly name: string;
  readonly viewBox: string;
  readonly layers: readonly IconLayer[];
}
