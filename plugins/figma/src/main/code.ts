/**
 * Main thread (sandbox) entry — runs in Figma's QuickJS sandbox with the `figma` global but no DOM. It opens the UI at the size the user last left it, answers the UI's procedures, pushes selection changes, and places icons dropped from the UI onto the canvas.
 *
 * It carries no icon data: the UI renders each icon to SVG and this thread only turns that into nodes.
 */

import { createMainBridge } from "../ipc/channel.main.js";
import type { WindowSize } from "../ipc/contract.js";
import { installDisposeShim } from "../ipc/disposable.js";
import {
  createIcon,
  isInsertRequest,
  placeAtDrop,
  placeNextToSelection,
  reveal
} from "./insert.js";

// Seed `Symbol.dispose` before any `using` runs (the sandbox is ES2020 and may
// lack it). No-op where it already exists.
installDisposeShim();

const windowKey = "window";
const defaultWindow: WindowSize = { width: 340, height: 540 };
const minimumWindow: WindowSize = { width: 280, height: 320 };

const isWindowSize = (value: unknown): value is WindowSize =>
  typeof value === "object" &&
  value !== null &&
  "width" in value &&
  typeof value.width === "number" &&
  "height" in value &&
  typeof value.height === "number";

/** The UI's keys live under their own prefix, so they can never overwrite the window size. */
const uiKey = (key: string): string => `ui:${key}`;

const start = async (): Promise<void> => {
  const stored: unknown = await figma.clientStorage.getAsync(windowKey);
  // `themeColors: true` injects Figma's `--figma-color-*` variables so the UI follows the user's light or dark theme.
  figma.showUI(__html__, {
    themeColors: true,
    ...(isWindowSize(stored) ? stored : defaultWindow)
  });

  const bridge = createMainBridge(figma.ui);

  bridge.handle("insertIcon", (request) => {
    const frame = createIcon(request);
    placeNextToSelection(frame);
    reveal(frame);
    // Plugin changes are not committed to the undo history on their own, so without this one undo would remove every icon inserted since the plugin opened.
    figma.commitUndo();
    return { name: frame.name };
  });

  bridge.handle("load", async ({ key }) => {
    const value: unknown = await figma.clientStorage.getAsync(uiKey(key));
    return value;
  });

  bridge.handle("store", async ({ key, value }) => {
    await figma.clientStorage.setAsync(uiKey(key), value);
  });

  bridge.handle("resize", async ({ save, ...size }) => {
    const width = Math.round(Math.max(size.width, minimumWindow.width));
    const height = Math.round(Math.max(size.height, minimumWindow.height));
    figma.ui.resize(width, height);
    if (save) await figma.clientStorage.setAsync(windowKey, { width, height });
  });

  const emitSelection = (): void =>
    bridge.emit("selectionChanged", {
      count: figma.currentPage.selection.length
    });
  figma.on("selectionchange", emitSelection);
  emitSelection();

  // A drag from the UI ends here: the UI passes the icon as `pluginDrop.dropMetadata` and Figma reports where it landed. Returning false tells Figma the drop is handled.
  figma.on("drop", (event) => {
    const request: unknown = event.dropMetadata;
    if (!isInsertRequest(request)) return true;
    try {
      const frame = createIcon(request);
      placeAtDrop(frame, event);
      reveal(frame);
      figma.commitUndo();
    } catch (error) {
      figma.notify(
        `Could not place the icon: ${error instanceof Error ? error.message : String(error)}`,
        { error: true }
      );
    }
    return false;
  });
};

void start();
