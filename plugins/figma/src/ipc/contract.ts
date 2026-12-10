/**
 * The IPC contract — the single source of truth for everything that crosses the
 * sandbox↔UI boundary. Both threads import these types, so a change here is a
 * compile error on whichever side falls out of sync. This is the piece that makes
 * the bridge tRPC-like: the transport is untyped `postMessage`, but every `call`
 * and `on` is typed against this contract.
 *
 * Two kinds of message:
 *
 * - **Procedures** ({@link Procedures}) — request→reply RPC. The UI `call`s a
 *   procedure; the main thread handles it and returns a value (the reply travels
 *   back over a correlation id, see `transport.ts`).
 * - **Events** ({@link Events}) — fire-and-forget push from main→UI. The main
 *   thread `emit`s; the UI `on`s.
 *
 * The UI owns the icon data and renders each icon to SVG; the sandbox only turns that SVG into nodes, so `code.js` carries no icon data. A drag onto the canvas does not use the bridge: the UI hands Figma an {@link InsertRequest} as `pluginDrop.dropMetadata` and the sandbox receives it in `figma.on("drop")`.
 */

/** An RGB colour in Figma's 0–1 channels. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** A layer's fill, in the shape of a Figma paint but plain data, so it can cross the bridge. */
export type FillSpec =
  | { type: "SOLID"; color: Rgb; opacity: number }
  | {
      type: "GRADIENT_LINEAR";
      /** The gradient line in the layer's bounding box (0–1), as SVG's `objectBoundingBox` `x1`, `y1`, `x2`, `y2`. */
      from: [number, number];
      to: [number, number];
      stops: Array<{ position: number; color: Rgb & { a: number } }>;
    };

/** Everything the sandbox needs to put one icon on the canvas. */
export interface InsertRequest {
  /** The node name, e.g. `Keyrune / LEG / Legends`. */
  name: string;
  /** Concrete SVG (no `env()`, `var()` or `currentColor`): one top-level `<path>` per entry in `layers`, bottom to top. */
  svg: string;
  /** The frame size in px. */
  width: number;
  height: number;
  /** One per `<path>` in `svg`, in the same order: the vector's name and fill (`null` for a stroke-only layer). */
  layers: Array<{ name: string; fill: FillSpec | null }>;
}

/** The plugin window's size in px. */
export interface WindowSize {
  width: number;
  height: number;
}

/**
 * Request→reply procedures the UI can `call` and the main thread handles.
 * Inputs and outputs must be structured-clonable: everything crossing `postMessage` is cloned.
 */
export interface Procedures {
  /** Insert an icon next to the selection, or at the centre of the view; it ends up selected. */
  insertIcon: (input: InsertRequest) => { name: string };
  /** Read a value the UI stored with `store` (`figma.clientStorage`, per user). */
  load: (input: { key: string }) => unknown;
  /** Persist a value for the UI (`figma.clientStorage`). */
  store: (input: { key: string; value: unknown }) => void;
  /** Resize the plugin window; with `save`, also remember the size for next time (the UI saves once, when a drag of the corner ends, not on every frame of it). */
  resize: (input: WindowSize & { save?: boolean }) => void;
}

/** Push events the main thread `emit`s and the UI `on`s. */
export interface Events {
  /** Fired whenever the document selection changes, with the new count. */
  selectionChanged: { count: number };
}

// --- derived helper types (you should not need to touch these) ---

/** Names of all procedures. */
export type ProcedureName = keyof Procedures;
/** Names of all events. */
export type EventName = keyof Events;

/** The input type of procedure `K` (its single argument, or `undefined`). */
export type ProcedureInput<K extends ProcedureName> = Procedures[K] extends (
  input: infer I
) => unknown
  ? I
  : undefined;

/** The resolved output type of procedure `K`. */
export type ProcedureOutput<K extends ProcedureName> = Awaited<
  ReturnType<Procedures[K]>
>;

/** A handler for procedure `K`, as registered on the main thread. May be async. */
export type ProcedureHandler<K extends ProcedureName> = (
  input: ProcedureInput<K>
) => ProcedureOutput<K> | Promise<ProcedureOutput<K>>;

/** A listener for event `K`, as registered on the UI thread. */
export type EventHandler<K extends EventName> = (payload: Events[K]) => void;
