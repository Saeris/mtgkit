/**
 * Tests the sandbox entry through the same typed bridge the UI uses. Figma ships no headless runtime or test harness, so this swaps the `figma` global for a small fake and imports `code.ts` for real. Each assertion is about what the document ends up looking like, or what the UI is told, because that's what a plugin's users see.
 *
 * The fake only proves the logic against our idea of the Plugin API, not Figma's real behaviour: in particular its `createNodeFromSvg` makes one vector per `<path>`, which is what the real importer is expected to do and what `createIcon` checks before naming and painting layers. Grow it only as far as the handlers need.
 */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vite-plus/test";
import { uiBridgeOver, type UiBridge } from "../../ipc/bridge.js";
import type { InsertRequest } from "../../ipc/contract.js";
import { toSubscription } from "../../ipc/disposable.js";
import type { Channel } from "../../ipc/transport.js";
import { toPaint } from "../insert.js";

type Listener = (message: unknown) => void;

interface FakeNode {
  type: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fills: unknown[];
  parent?: FakeContainer;
}

interface FakeFrame extends FakeNode {
  children: FakeNode[];
  clipsContent: boolean;
  aspectLocked: boolean;
  absoluteBoundingBox: { x: number; y: number; width: number; height: number };
  rescale: (scale: number) => void;
  lockAspectRatio: () => void;
  appendChild: (node: FakeNode) => void;
  insertChild: (index: number, node: FakeNode) => void;
}

type FakeContainer = Pick<
  FakeFrame,
  "type" | "children" | "appendChild" | "insertChild"
> &
  Partial<FakeNode>;

const adopt = (container: FakeContainer) => ({
  appendChild(node: FakeNode): void {
    node.parent?.children.splice(node.parent.children.indexOf(node), 1);
    container.children.push(node);
    node.parent = container;
  },
  insertChild(index: number, node: FakeNode): void {
    node.parent?.children.splice(node.parent.children.indexOf(node), 1);
    container.children.splice(index, 0, node);
    node.parent = container;
  }
});

const attribute = (svg: string, name: string): number =>
  Number(
    new RegExp(`<svg[^>]* ${name}="(?<value>[\\d.]+)"`, "u").exec(svg)?.groups
      ?.value
  );

/** The parts of a node created by the fake importer: a frame the SVG's size with one vector per `<path>`. */
const importSvg = (svg: string): FakeFrame => {
  const frame: FakeFrame = {
    type: "FRAME",
    name: "svg",
    x: 0,
    y: 0,
    width: attribute(svg, "width"),
    height: attribute(svg, "height"),
    fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }],
    clipsContent: true,
    aspectLocked: false,
    children: [],
    get absoluteBoundingBox() {
      const offset =
        this.parent?.type === "PAGE"
          ? { x: 0, y: 0 }
          : { x: this.parent?.x ?? 0, y: this.parent?.y ?? 0 };
      return {
        x: offset.x + this.x,
        y: offset.y + this.y,
        width: this.width,
        height: this.height
      };
    },
    rescale(scale) {
      this.width *= scale;
      this.height *= scale;
    },
    lockAspectRatio() {
      this.aspectLocked = true;
    },
    ...adopt({} as FakeContainer)
  };
  Object.assign(frame, adopt(frame));
  const paths = svg.match(/<path /gu)?.length ?? 0;
  frame.children.push(
    ...Array.from({ length: paths }, (): FakeNode => ({
      type: "VECTOR",
      name: "Vector",
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      fills: ["from svg"]
    }))
  );
  return frame;
};

/** Puts `child` in `parent`, as the sandbox does. */
const nest = (parent: FakeContainer, child: FakeNode): void =>
  // oxlint-disable-next-line unicorn/prefer-dom-node-append -- a fake Figma node, which has no append()
  parent.appendChild(child);

const fakeFigma = (stored: Record<string, unknown> = {}) => {
  const toMain = new Set<Listener>();
  const toUi = new Set<Listener>();
  // Deferred, because the real channel is asynchronous `postMessage`.
  const send = async (
    listeners: Set<Listener>,
    message: unknown
  ): Promise<void> => {
    await Promise.resolve();
    for (const listener of listeners) listener(message);
  };

  const page: FakeContainer & {
    selection: FakeNode[];
    focusedSlide: FakeFrame | null;
  } = {
    type: "PAGE",
    children: [],
    selection: [],
    focusedSlide: null,
    ...adopt({} as FakeContainer)
  };
  Object.assign(page, adopt(page));

  const storage = new Map(Object.entries(stored));
  const documentEvents = new Map<string, (event?: unknown) => unknown>();
  /** What was selected, and where it sat, at each undo commit. */
  const commits: {
    selected: FakeNode | undefined;
    parent: FakeContainer | undefined;
  }[] = [];

  return {
    page,
    storage,
    commits,
    figma: {
      currentPage: page,
      showUI: vi.fn<(html: string, options: ShowUIOptions) => void>(),
      notify: vi.fn<(message: string) => void>(),
      commitUndo: () => {
        const [selected] = page.selection;
        commits.push({ selected, parent: selected?.parent });
      },
      createNodeFromSvg: importSvg,
      clientStorage: {
        getAsync: async (key: string) => storage.get(key),
        setAsync: async (key: string, value: unknown) => {
          storage.set(key, value);
        }
      },
      viewport: {
        center: { x: 500, y: 300 },
        bounds: { x: 0, y: 0, width: 1000, height: 600 }
      },
      on: (event: string, listener: (event?: unknown) => unknown) => {
        documentEvents.set(event, listener);
      },
      ui: {
        resize: vi.fn<(width: number, height: number) => void>(),
        postMessage: (message: unknown) => void send(toUi, message),
        on: (_event: "message", listener: Listener) => toMain.add(listener),
        off: (_event: "message", listener: Listener) => toMain.delete(listener)
      }
    },
    uiChannel: {
      post: (envelope) => void send(toMain, envelope),
      subscribe: (listener) => {
        toUi.add(listener);
        return toSubscription(() => toUi.delete(listener));
      }
    } satisfies Channel,
    fire: (event: string, payload?: unknown): unknown =>
      documentEvents.get(event)?.(payload),
    select: (nodes: FakeNode[]) => {
      page.selection = nodes;
      documentEvents.get("selectionchange")?.();
    }
  };
};

/** A two-layer icon: a rare-gold gradient symbol over a solid black one. */
const request: InsertRequest = {
  name: "Keyrune / LEG / Legends",
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="32" viewBox="0 0 896 1024"><path fill="#000000" d="M0 0h1v1z"/><path fill="url(#g)" d="M0 0h1v1z"/></svg>',
  width: 28,
  height: 32,
  layers: [
    {
      name: "outline",
      fill: { type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 }
    },
    {
      name: "symbol",
      fill: {
        type: "GRADIENT_LINEAR",
        from: [0, 0.5],
        to: [1, 0.5],
        stops: [
          { position: 0, color: { r: 0.5, g: 0.4, b: 0.2, a: 1 } },
          { position: 1, color: { r: 0.9, g: 0.7, b: 0.4, a: 1 } }
        ]
      }
    }
  ]
};

const node = (overrides: Partial<FakeNode>): FakeNode => ({
  type: "RECTANGLE",
  name: "Box",
  x: 0,
  y: 0,
  width: 100,
  height: 40,
  fills: [],
  ...overrides
});

describe("sandbox entry", () => {
  let fake: ReturnType<typeof fakeFigma>;
  let ui: UiBridge;

  const start = async (stored?: Record<string, unknown>): Promise<void> => {
    fake = fakeFigma(stored);
    vi.stubGlobal("figma", fake.figma);
    vi.stubGlobal("__html__", "<html></html>");
    ui = uiBridgeOver(fake.uiChannel);
    // `code.ts` wires itself up on import, so each test needs a fresh evaluation; it opens the UI after reading the stored window size.
    vi.resetModules();
    await import("../code.js");
    await vi.waitFor(() =>
      expect(fake.figma.showUI).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything()
      )
    );
  };

  const inserted = (): FakeFrame => {
    const frame = fake.page.selection[0];
    if (frame?.type !== "FRAME") throw new Error("Nothing inserted");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every FRAME in this fake comes from importSvg.
    return frame as FakeFrame;
  };

  beforeEach(async () => {
    await start();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens the UI with theme colours, without which every --figma-color-* variable is undefined", () => {
    expect(fake.figma.showUI).toHaveBeenCalledWith(
      "<html></html>",
      expect.objectContaining({ themeColors: true })
    );
  });

  it("reopens at the size the user resized it to", async () => {
    await ui.call("resize", { width: 420.4, height: 700, save: true });
    expect(fake.figma.ui.resize).toHaveBeenCalledWith(420, 700);

    await start(Object.fromEntries(fake.storage));
    expect(fake.figma.showUI).toHaveBeenCalledWith(
      "<html></html>",
      expect.objectContaining({ width: 420, height: 700 })
    );
  });

  it("resizes live without writing storage, which the UI saves once when the drag ends", async () => {
    await ui.call("resize", { width: 500, height: 600 });

    expect(fake.figma.ui.resize).toHaveBeenCalledWith(500, 600);
    expect(fake.storage.has("window")).toBe(false);
  });

  it("never shrinks the window below a usable size", async () => {
    await ui.call("resize", { width: 10, height: 10 });
    expect(fake.figma.ui.resize).toHaveBeenCalledWith(280, 320);
  });

  it("keeps what the UI stores apart from the window size", async () => {
    await ui.call("store", { key: "window", value: "not a size" });
    await expect(ui.call("load", { key: "window" })).resolves.toBe(
      "not a size"
    );

    await start(Object.fromEntries(fake.storage));
    expect(fake.figma.showUI).toHaveBeenCalledWith(
      "<html></html>",
      expect.objectContaining({ width: 340, height: 540 })
    );
  });

  it("inserts a named, aspect-locked icon with one named vector per layer", async () => {
    await expect(ui.call("insertIcon", request)).resolves.toEqual({
      name: "Keyrune / LEG / Legends"
    });

    const frame = inserted();
    expect(frame).toMatchObject({
      name: "Keyrune / LEG / Legends",
      width: 28,
      height: 32,
      aspectLocked: true
    });
    expect(frame.children.map(({ name }) => name)).toEqual([
      "outline",
      "symbol"
    ]);
  });

  it("gives the icon no background and no clipping, so overhanging set symbols are not cut", async () => {
    await ui.call("insertIcon", request);

    expect(inserted()).toMatchObject({ fills: [], clipsContent: false });
  });

  it("paints layers with real Figma paints, gradients included", async () => {
    await ui.call("insertIcon", request);

    const [outline, symbol] = inserted().children;
    expect(outline?.fills).toEqual([
      { type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 1 }
    ]);
    expect(symbol?.fills).toEqual([
      expect.objectContaining({
        type: "GRADIENT_LINEAR",
        gradientStops:
          request.layers[1]?.fill?.type === "GRADIENT_LINEAR"
            ? request.layers[1].fill.stops
            : []
      })
    ]);
  });

  it("leaves the importer's paints alone when its layers do not match the request, and says so in the console", async () => {
    const warn = vi.spyOn(console, "warn").mockReturnValue(undefined);
    await ui.call("insertIcon", {
      ...request,
      height: 64,
      width: 56,
      layers: request.layers.slice(0, 1)
    });

    // The SVG's own fills are its concrete colours, so the icon is still coloured; only the layer names are lost.
    expect(inserted().children.map(({ fills }) => fills)).toEqual([
      ["from svg"],
      ["from svg"]
    ]);
    // The frame itself is still what the user asked for.
    expect(inserted()).toMatchObject({
      name: "Keyrune / LEG / Legends",
      width: 56,
      height: 64,
      fills: [],
      clipsContent: false,
      aspectLocked: true
    });
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toMatch(/2 layers for 1 paths/u);
    warn.mockRestore();
  });

  it("scales the import to the requested size if the importer ignored the SVG's size", async () => {
    await ui.call("insertIcon", { ...request, height: 64, width: 56 });

    expect(inserted()).toMatchObject({ width: 56, height: 64 });
  });

  it("centres the icon in the view when nothing is selected", async () => {
    await ui.call("insertIcon", request);

    expect(inserted()).toMatchObject({ x: 500 - 14, y: 300 - 16 });
    expect(fake.page.children).toContain(inserted());
  });

  it("puts the icon right of the selection, after it in its parent, centred on it", async () => {
    const frame = importSvg('<svg width="400" height="300"></svg>');
    nest(fake.page, frame);
    const anchor = node({ x: 10, y: 20 });
    const after = node({ name: "After" });
    nest(frame, anchor);
    nest(frame, after);
    fake.select([anchor]);

    await ui.call("insertIcon", request);

    const icon = inserted();
    expect(frame.children).toEqual([anchor, icon, after]);
    expect(icon.x).toBeGreaterThan(anchor.x + anchor.width);
    expect(icon.y + icon.height / 2).toBe(anchor.y + anchor.height / 2);
  });

  it("centres the icon on the focused slide in Slides", async () => {
    const slide = importSvg('<svg width="1920" height="1080"></svg>');
    slide.type = "SLIDE";
    nest(fake.page, slide);
    fake.page.focusedSlide = slide;

    await ui.call("insertIcon", request);

    expect(slide.children).toContain(inserted());
    expect(inserted()).toMatchObject({ x: 960 - 14, y: 540 - 16 });
  });

  it("falls back to the centre of the view if the slide refuses the icon", async () => {
    const slide = importSvg('<svg width="1920" height="1080"></svg>');
    slide.type = "SLIDE";
    slide.appendChild = () => {
      throw new Error("Cannot append");
    };
    fake.page.focusedSlide = slide;

    await expect(ui.call("insertIcon", request)).resolves.toBeDefined();

    expect(fake.page.children).toContain(inserted());
    expect(inserted()).toMatchObject({ x: 500 - 14, y: 300 - 16 });
  });

  it("falls back to the centre of the view where focusedSlide does not exist", async () => {
    Object.defineProperty(fake.page, "focusedSlide", {
      get: () => {
        throw new Error("focusedSlide is only available in Slides");
      }
    });

    await ui.call("insertIcon", request);

    expect(inserted()).toMatchObject({ x: 500 - 14, y: 300 - 16 });
  });

  it("puts the icon at the centre of the view, and says why, when the selection's parent refuses it", async () => {
    // Like a frame inside an instance, which Figma will not add layers to.
    const frame = importSvg('<svg width="400" height="300"></svg>');
    frame.name = "Inside an instance";
    nest(fake.page, frame);
    const anchor = node({});
    nest(frame, anchor);
    frame.insertChild = () => {
      throw new Error("Cannot move node");
    };
    fake.select([anchor]);

    await ui.call("insertIcon", request);

    expect(fake.page.children).toContain(inserted());
    expect(inserted()).toMatchObject({ x: 500 - 14, y: 300 - 16 });
    expect(fake.figma.notify).toHaveBeenCalledWith(
      expect.stringContaining("Inside an instance")
    );
  });

  it("commits each insert as its own undo step, after the icon is placed", async () => {
    await ui.call("insertIcon", request);
    const first = inserted();
    await ui.call("insertIcon", request);

    // Without a commit per insert, one undo would remove every icon inserted since the plugin opened.
    expect(fake.commits).toEqual([
      { selected: first, parent: fake.page },
      { selected: inserted(), parent: fake.page }
    ]);
  });

  it("selects the new icon, so the next insert lands beside it", async () => {
    await ui.call("insertIcon", request);
    const first = inserted();
    await ui.call("insertIcon", request);

    expect(inserted()).not.toBe(first);
    expect(inserted().x).toBeGreaterThan(first.x + first.width);
  });

  it("pans to an icon placed out of sight, without zooming", async () => {
    fake.select([node({ x: 5000, y: 5000 })]);
    nest(fake.page, fake.page.selection[0]!);

    await ui.call("insertIcon", request);

    const box = inserted().absoluteBoundingBox;
    expect(fake.figma.viewport.center).toEqual({
      x: box.x + box.width / 2,
      y: box.y + box.height / 2
    });
  });

  it("does not move the view for an icon already in sight", async () => {
    await ui.call("insertIcon", request);

    expect(fake.figma.viewport.center).toEqual({ x: 500, y: 300 });
  });

  it("centres a dropped icon on the drop point inside the frame it landed on", async () => {
    const target = importSvg('<svg width="400" height="300"></svg>');
    nest(fake.page, target);

    expect(
      fake.fire("drop", {
        node: target,
        x: 100,
        y: 50,
        absoluteX: 0,
        absoluteY: 0,
        items: [],
        files: [],
        dropMetadata: request
      })
    ).toBe(false);

    const icon = inserted();
    expect(target.children).toContain(icon);
    expect(icon).toMatchObject({ x: 100 - 14, y: 50 - 16 });
  });

  it("drops onto the page at the same spot, and says why, when the frame refuses the icon", async () => {
    // A frame inside an instance: Figma throws on appendChild.
    const target = importSvg('<svg width="400" height="300"></svg>');
    target.name = "Inside an instance";
    target.appendChild = () => {
      throw new Error("Cannot move node");
    };
    nest(fake.page, target);

    fake.fire("drop", {
      node: target,
      x: 100,
      y: 50,
      absoluteX: 700,
      absoluteY: 400,
      items: [],
      files: [],
      dropMetadata: request
    });

    expect(fake.page.children).toContain(inserted());
    expect(inserted()).toMatchObject({ x: 700 - 14, y: 400 - 16 });
    expect(fake.figma.notify).toHaveBeenCalledWith(
      expect.stringContaining("Inside an instance")
    );
    expect(fake.figma.notify).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ error: true })
    );
    expect(fake.commits).toHaveLength(1);
  });

  it("drops onto the page at canvas coordinates elsewhere", async () => {
    fake.fire("drop", {
      node: fake.page,
      x: 0,
      y: 0,
      absoluteX: 700,
      absoluteY: 400,
      items: [],
      files: [],
      dropMetadata: request
    });

    expect(fake.page.children).toContain(inserted());
    expect(inserted()).toMatchObject({ x: 700 - 14, y: 400 - 16 });
  });

  it("leaves drops that did not come from the plugin to Figma", () => {
    expect(
      fake.fire("drop", {
        node: fake.page,
        x: 0,
        y: 0,
        absoluteX: 0,
        absoluteY: 0,
        items: [],
        files: [],
        dropMetadata: undefined
      })
    ).toBe(true);
    expect(fake.page.children).toEqual([]);
  });

  it("keeps the UI's selection count live as the user selects layers", async () => {
    const counts: number[] = [];
    ui.on("selectionChanged", ({ count }) => counts.push(count));

    fake.select([node({}), node({})]);

    await vi.waitFor(() => expect(counts).toEqual([2]));
  });
});

/** Where a point of the layer's box (0–1) lands in Figma's gradient space, in which the gradient runs from (0, 0.5) to (1, 0.5). */
const project = (paint: Paint, [x, y]: [number, number]): [number, number] => {
  if (paint.type !== "GRADIENT_LINEAR") {
    throw new Error("Not a linear gradient");
  }
  const [[a, b, c], [d, e, f]] = paint.gradientTransform;
  return [a * x + b * y + c, d * x + e * y + f];
};

describe("gradient paints", () => {
  const stops = [{ position: 0, color: { r: 0, g: 0, b: 0, a: 1 } }];

  it("maps an SVG gradient line onto Figma's gradient axis, so the colours run the same way", () => {
    // The foil gradient runs corner to corner.
    const foil = toPaint({
      type: "GRADIENT_LINEAR",
      from: [0, 0],
      to: [1, 1],
      stops
    });

    expect(project(foil, [0, 0])).toEqual([0, 0.5]);
    expect(project(foil, [1, 1])).toEqual([1, 0.5]);
    // The other corners lie halfway along it.
    expect(project(foil, [1, 0])[0]).toBeCloseTo(0.5);
    expect(project(foil, [0, 1])[0]).toBeCloseTo(0.5);
  });

  it("leaves a left-to-right gradient as Figma's default", () => {
    const rarity = toPaint({
      type: "GRADIENT_LINEAR",
      from: [0, 0.5],
      to: [1, 0.5],
      stops
    });

    expect(
      rarity.type === "GRADIENT_LINEAR" && rarity.gradientTransform
    ).toEqual([
      [1, 0, -0],
      [-0, 1, 0]
    ]);
  });
});
