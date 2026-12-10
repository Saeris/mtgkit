/**
 * Dragging an icon onto the canvas. Figma's drop API works through the parent window rather than the plugin's message channel: when a drag that started in the UI ends outside the plugin window, the UI posts `pluginDrop` with the pointer position and its own payload, and Figma fires `figma.on("drop")` in the sandbox with the canvas coordinates under the pointer. https://developers.figma.com/docs/plugins/creating-ui#triggering-drop-events-from-the-ui
 *
 * Whether the drag ended inside the plugin is decided by whether the plugin's own document received the `drop`, not by the `dragend` coordinates: Chrome reports those in the coordinate space of the window the drag ended over (so a canvas drop can look "inside"), and Firefox has reported `(0, 0)` for drags that leave an iframe. Figma's sample and the Phosphor plugin test `event.view.length === 0` instead, which relies on Chrome setting `view` to the window under the pointer.
 */

import type { InsertRequest } from "../ipc/contract.js";

/** A private type: Firefox starts a drag only with some data set, and `text/plain` or an SVG could be dropped by the canvas or the search field as a text layer or a second icon. */
const iconType = "application/x-mtgkit-icon";

let droppedInside = false;

const ours = (event: DragEvent): boolean =>
  event.dataTransfer?.types.includes(iconType) ?? false;

// The whole plugin window accepts the drag, so a drop anywhere in it fires `drop` here, before the source's `dragend`.
window.addEventListener("dragover", (event) => {
  if (!ours(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
});
window.addEventListener("drop", (event) => {
  if (!ours(event)) return;
  event.preventDefault();
  droppedInside = true;
});

/** Starts dragging an icon. */
export const startDrag = (dataTransfer: DataTransfer, name: string): void => {
  droppedInside = false;
  dataTransfer.effectAllowed = "copy";
  dataTransfer.setData(iconType, name);
};

/**
 * Hands the icon to Figma if the drag ended outside the plugin window. `inside` means it was dropped back on the plugin; `unknown` means it left the window but the browser reported no position (`0, 0`), so the caller should insert it as a click would.
 */
export const endDrag = (
  event: { clientX: number; clientY: number },
  request: InsertRequest
): "inside" | "canvas" | "unknown" => {
  if (droppedInside) return "inside";
  const { clientX, clientY } = event;
  if (clientX === 0 && clientY === 0) return "unknown";
  parent.postMessage(
    { pluginDrop: { clientX, clientY, items: [], dropMetadata: request } },
    "*"
  );
  return "canvas";
};
