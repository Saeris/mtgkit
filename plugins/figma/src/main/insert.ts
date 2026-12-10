/**
 * Turns an {@link InsertRequest} from the UI into a node on the canvas and puts it where the user expects: next to the selection, at the centre of the view, or where they dropped it.
 */

import type { FillSpec, InsertRequest } from "../ipc/contract.js";

/**
 * A fill spec as a Figma paint. A gradient's line is given in the layer's bounding box (SVG's `objectBoundingBox`); Figma wants the transform from that box to gradient space, where the gradient runs from (0, 0.5) to (1, 0.5).
 */
export const toPaint = (fill: FillSpec): Paint => {
  if (fill.type === "SOLID") {
    return { type: "SOLID", color: fill.color, opacity: fill.opacity };
  }
  const [x1, y1] = fill.from;
  const [vx, vy] = [fill.to[0] - x1, fill.to[1] - y1];
  const length = vx * vx + vy * vy;
  return {
    type: "GRADIENT_LINEAR",
    gradientTransform: [
      [vx / length, vy / length, -(x1 * vx + y1 * vy) / length],
      [-vy / length, vx / length, 0.5 + (x1 * vy - y1 * vx) / length]
    ],
    gradientStops: fill.stops
  };
};

/** Whether a drop's metadata is an icon from this plugin's UI: it arrives untyped through `figma.on("drop")`, not over the bridge. */
export const isInsertRequest = (value: unknown): value is InsertRequest =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  typeof value.name === "string" &&
  "svg" in value &&
  typeof value.svg === "string" &&
  "width" in value &&
  typeof value.width === "number" &&
  "height" in value &&
  typeof value.height === "number" &&
  "layers" in value &&
  Array.isArray(value.layers);

/**
 * Creates the icon from its SVG: a frame of one vector per layer, named for the icon and its layers' roles, with the layers' fills set as Figma paints (so gradients are real gradient paints whatever the SVG importer makes of `<linearGradient>`), no clipping (a few set symbols overhang their box slightly, as in the font) and the aspect ratio locked. Not yet placed.
 */
export const createIcon = (request: InsertRequest): FrameNode => {
  const frame = figma.createNodeFromSvg(request.svg);
  frame.name = request.name;
  if (Math.abs(frame.height - request.height) > 0.01) {
    frame.rescale(request.height / frame.height);
  }
  frame.fills = [];
  frame.clipsContent = false;
  // One `<path>` per layer becomes one vector per layer, in order; if the importer ever disagrees, its own output stands rather than painting the wrong shapes. Its paints come from the SVG's concrete colours, so the icon is still coloured, only with unnamed layers; the warning shows in the plugin console during manual testing.
  if (frame.children.length === request.layers.length) {
    request.layers.forEach(({ name, fill }, i) => {
      const node = frame.children[i];
      if (!node) return;
      node.name = name;
      if ("fills" in node) node.fills = fill ? [toPaint(fill)] : [];
    });
  } else {
    // oxlint-disable-next-line no-console -- deliberately quiet: the owner sees it in the plugin console during manual testing, users get a coloured icon either way
    console.warn(
      `${request.name}: the SVG importer made ${frame.children.length} layers for ${request.layers.length} paths, so its own unnamed fills were kept`
    );
  }
  frame.lockAspectRatio();
  return frame;
};

/** Node types an icon can be inserted into beside the selection. */
const containers = new Set<NodeType>([
  "PAGE",
  "FRAME",
  "GROUP",
  "SECTION",
  "COMPONENT",
  "SLIDE"
]);

/**
 * Runs `place` and reports whether it worked. Figma refuses some parents at run time (a frame inside an instance, and possibly a slide in some views), and an icon that cannot go where it was aimed should still land on the page rather than fail the whole insert.
 */
const attempt = (place: () => void): string | undefined => {
  try {
    place();
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

const centreInView = (frame: FrameNode): void => {
  // oxlint-disable-next-line unicorn/prefer-dom-node-append -- a Figma node, not a DOM node: it has no append()
  figma.currentPage.appendChild(frame);
  const { x, y } = figma.viewport.center;
  frame.x = x - frame.width / 2;
  frame.y = y - frame.height / 2;
};

/**
 * Puts the icon to the right of the last selected node, in the same parent and just after it in the layer order (so in an auto layout frame it lands next in the row), vertically centred on it. With nothing selected it goes to the centre of the focused slide in Slides, or of the view; if the selection's parent or the slide refuses it, it goes to the centre of the view too.
 */
export const placeNextToSelection = (frame: FrameNode): void => {
  const { selection } = figma.currentPage;
  // Index access, not `.at(-1)`: the sandbox is ES2020, which has no `Array.prototype.at` (scripts/check-sandbox.mjs fails the build on it).
  // oxlint-disable-next-line unicorn/prefer-at -- see above
  const anchor = selection[selection.length - 1];
  const parent = anchor?.parent;
  if (anchor && parent && containers.has(parent.type)) {
    const failure = attempt(() => {
      parent.insertChild(parent.children.indexOf(anchor) + 1, frame);
      frame.x = anchor.x + anchor.width + frame.height / 4;
      frame.y = anchor.y + (anchor.height - frame.height) / 2;
    });
    if (failure === undefined) return;
    figma.notify(
      `Placed at the centre of the view: “${parent.name}” does not accept new layers (${failure})`
    );
    centreInView(frame);
    return;
  }
  // `focusedSlide` exists only in Slides, and appending to a slide is untested in Figma, so any failure falls back to the view.
  const inSlide = attempt(() => {
    const slide = figma.currentPage.focusedSlide;
    if (!slide) throw new Error("No focused slide");
    // oxlint-disable-next-line unicorn/prefer-dom-node-append -- a Figma node, not a DOM node: it has no append()
    slide.appendChild(frame);
    frame.x = (slide.width - frame.width) / 2;
    frame.y = (slide.height - frame.height) / 2;
  });
  if (inSlide !== undefined) centreInView(frame);
};

/** Centres the icon on the drop point: inside the frame, component, section or slide it was dropped on, otherwise on the page. A target that refuses it (such as a frame inside an instance) gets it on the page at the same spot, with a notification saying why. */
export const placeAtDrop = (frame: FrameNode, event: DropEvent): void => {
  const target = event.node;
  if (
    target.type === "FRAME" ||
    target.type === "COMPONENT" ||
    target.type === "SECTION" ||
    target.type === "SLIDE"
  ) {
    const failure = attempt(() => {
      // oxlint-disable-next-line unicorn/prefer-dom-node-append -- a Figma node, not a DOM node: it has no append()
      target.appendChild(frame);
      frame.x = event.x - frame.width / 2;
      frame.y = event.y - frame.height / 2;
    });
    if (failure === undefined) return;
    figma.notify(
      `Placed on the page: “${target.name}” does not accept new layers (${failure})`
    );
  }
  // oxlint-disable-next-line unicorn/prefer-dom-node-append -- a Figma node, not a DOM node: it has no append()
  figma.currentPage.appendChild(frame);
  frame.x = event.absoluteX - frame.width / 2;
  frame.y = event.absoluteY - frame.height / 2;
};

/** Selects the icon and, only if it is out of sight, pans to it without changing the zoom (zooming to fit a 32px icon would be jarring). */
export const reveal = (frame: FrameNode): void => {
  figma.currentPage.selection = [frame];
  const box = frame.absoluteBoundingBox;
  const view = figma.viewport.bounds;
  if (
    box &&
    (box.x + box.width < view.x ||
      box.x > view.x + view.width ||
      box.y + box.height < view.y ||
      box.y > view.y + view.height)
  ) {
    figma.viewport.center = {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2
    };
  }
};
