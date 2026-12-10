// The detail panel's actions, wherever a [data-details] is (an icon's own page, or the panel the browser opens): copy and download the icon as a standalone SVG or a PNG, drag it out of the page, copy the code, the name or a snippet.
//
// The standalone SVG is built from what is on screen: the preview's <use>s are replaced by the sprite symbols they point at (an inline-mode preview, as on an icon's own page, has its paths already and needs no sprite), and every shape's paint is read back with getComputedStyle, so the custom properties, rarity colours, gradients and ink the page applied become plain fill and stroke values. That is what design tools such as Figma can read; they do not understand env() or var().
//
// The one paint that is not baked in is the base colour nobody chose: the page's text colour, which in dark mode is near-white and would vanish on a white canvas. SVG exports write it as currentColor, so the icon takes the colour of the text it lands in; a PNG has no surrounding text, so it gets the light theme's ink. A chosen ink, rarity colour or gradient is exported as chosen.

const svgNs = "http://www.w3.org/2000/svg";
const sprites = new Map<string, Promise<Document>>();

/** The sprite a URL points at, parsed once (the browser already has it cached for the sheet's <use>s). */
const fetchSprite = async (url: string): Promise<Document> => {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return new DOMParser().parseFromString(
      await response.text(),
      "image/svg+xml"
    );
  } catch (error) {
    // Forget the failure, so the next export tries again.
    sprites.delete(url);
    throw error;
  }
};

const loadSprite = async (url: string): Promise<Document> => {
  let sprite = sprites.get(url);
  if (!sprite) {
    sprite = fetchSprite(url);
    sprites.set(url, sprite);
  }
  return sprite;
};

const spriteUrlOf = (svg: SVGSVGElement): string | undefined =>
  svg.querySelector("use")?.getAttribute("href")?.split("#")[0];

const number = (element: Element, name: string): number | undefined => {
  const value = element.getAttribute(name);
  return value === null ? undefined : Number.parseFloat(value);
};

const viewBoxOf = (element: Element): number[] =>
  (element.getAttribute("viewBox") ?? "0 0 1024 1024")
    .split(/[\s,]+/u)
    .map(Number);

const round = (value: number): number => Math.round(value * 1000) / 1000;

let pixel: CanvasRenderingContext2D | null | undefined;

const channel = (value: number): string => value.toString(16).padStart(2, "0");

/** Any CSS colour as sRGB hex plus opacity, the form design tools import most reliably. Computed colours keep their own space (the site's tokens are oklch), so a one-pixel canvas converts them. */
const hex = (color: string): { value: string; opacity: number } => {
  if (pixel === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    pixel = canvas.getContext("2d", { willReadFrequently: true });
  }
  if (!pixel) return { value: color, opacity: 1 };
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = color;
  pixel.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 255] = pixel.getImageData(0, 0, 1, 1).data;
  return {
    value: `#${channel(r)}${channel(g)}${channel(b)}`,
    opacity: round(a / 255)
  };
};

const shapes = "path, circle, ellipse, rect, polygon, polyline, line";

/** A colour no icon uses: what the base colour computes to while an export is built, so the paints that come from it can be told apart. */
const marker = "rgb(1, 2, 3)";

/** How the base colour (the text colour, where no ink or rarity was chosen) is written: as `currentColor`, or as the light theme's ink for a PNG. */
type Base = "currentColor" | "light";

/** The icon on screen as a self-contained SVG with concrete paints, `height` pixels to the icon's em (a 1.3em cost circle, and the shadow under it, come out larger than a 1em glyph). */
const standalone = (
  source: SVGSVGElement,
  sprite: Document | undefined,
  height: number,
  base: Base = "currentColor"
): string => {
  const clone = source.cloneNode(true);
  if (!(clone instanceof SVGSVGElement)) return "";
  // Mounted beside the original, so it inherits exactly the same custom properties and colours, except the text colour, which is the marker or the light theme's.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:absolute;inline-size:0;block-size:0;overflow:hidden;visibility:hidden;pointer-events:none;${base === "light" ? "color-scheme:light;color:var(--fg)" : `color:${marker}`}`;
  host.append(clone);
  source.after(host);
  try {
    for (const use of clone.querySelectorAll("use")) {
      const id = use.getAttribute("href")?.split("#")[1] ?? "";
      const symbol = sprite?.getElementById(id);
      const group = document.createElementNS(svgNs, "g");
      if (symbol) {
        const [vx = 0, vy = 0, vw = 1, vh = 1] = viewBoxOf(symbol);
        const viewport = use.parentElement?.closest("svg") ?? clone;
        const [, , pw = vw, ph = vh] = viewBoxOf(viewport);
        const x = number(use, "x") ?? 0;
        const y = number(use, "y") ?? 0;
        // Without its own size a <use> fills the viewport, whose user space is its viewBox (the root's height="1em" is CSS, not user units).
        const w = number(use, "width") ?? pw;
        const h = number(use, "height") ?? ph;
        // A symbol scales into the <use>'s box as its viewBox does by default (xMidYMid meet).
        const scale = Math.min(w / vw, h / vh);
        const tx = x + (w - vw * scale) / 2 - vx * scale;
        const ty = y + (h - vh * scale) / 2 - vy * scale;
        group.setAttribute(
          "transform",
          `matrix(${round(scale)} 0 0 ${round(scale)} ${round(tx)} ${round(ty)})`
        );
        for (const child of symbol.children) {
          group.append(document.importNode(child, true));
        }
      }
      for (const { name, value } of use.attributes) {
        if (!["href", "x", "y", "width", "height"].includes(name)) {
          group.setAttribute(name, value);
        }
      }
      use.replaceWith(group);
    }

    const gradients = new Set<string>();
    const paint = (value: string): { value: string; opacity: number } => {
      if (value === "none") return { value, opacity: 1 };
      if (value === marker) return { value: "currentColor", opacity: 1 };
      const id = /url\(["']?[^#"')]*#(?<id>[^"')]+)["']?\)/u.exec(value)
        ?.groups?.["id"];
      if (id) {
        gradients.add(id);
        return { value: `url(#${id})`, opacity: 1 };
      }
      return hex(value);
    };

    for (const shape of clone.querySelectorAll(shapes)) {
      const style = getComputedStyle(shape);
      const fill = paint(style.fill);
      const stroke = paint(style.stroke);
      shape.setAttribute("fill", fill.value);
      if (fill.opacity < 1) {
        shape.setAttribute("fill-opacity", String(fill.opacity));
      }
      if (
        stroke.value === "none" ||
        Number.parseFloat(style.strokeWidth) === 0
      ) {
        shape.removeAttribute("stroke");
      } else {
        shape.setAttribute("stroke", stroke.value);
        if (stroke.opacity < 1) {
          shape.setAttribute("stroke-opacity", String(stroke.opacity));
        }
        shape.setAttribute(
          "stroke-width",
          String(round(Number.parseFloat(style.strokeWidth)))
        );
        shape.setAttribute("stroke-linejoin", style.strokeLinejoin);
        shape.setAttribute("paint-order", style.paintOrder);
      }
    }
    // Paints are resolved on the shapes; inherited paint attributes on groups are now noise.
    for (const group of clone.querySelectorAll("g")) {
      for (const name of ["color", "fill", "stroke", "stroke-width"]) {
        group.removeAttribute(name);
      }
    }

    if (gradients.size > 0 && sprite) {
      const defs = document.createElementNS(svgNs, "defs");
      for (const id of gradients) {
        const gradient = sprite.getElementById(id);
        if (gradient) defs.append(document.importNode(gradient, true));
      }
      clone.prepend(defs);
    }

    // The page lets some drawings spill past the viewBox (a cost symbol's shadow, with overflow: visible). An <img> or a design tool clips there, so the file's viewBox grows to the whole drawing instead.
    const [vx = 0, vy = 0, vw = 1, vh = 1] = viewBoxOf(clone);
    const box = clone.getBBox();
    const left = Math.min(vx, box.x);
    const top = Math.min(vy, box.y);
    const right = Math.max(vx + vw, box.x + box.width);
    const bottom = Math.max(vy + vh, box.y + box.height);
    const em = Number.parseFloat(clone.getAttribute("height") ?? "1") || 1;
    const pixelHeight = round((height * em * (bottom - top)) / vh);
    for (const name of clone.getAttributeNames()) clone.removeAttribute(name);
    clone.setAttribute(
      "viewBox",
      [left, top, right - left, bottom - top].map(round).join(" ")
    );
    clone.setAttribute(
      "width",
      String(round((pixelHeight * (right - left)) / (bottom - top)))
    );
    clone.setAttribute("height", String(pixelHeight));
    // The serializer writes the SVG namespace on the root itself.
    return new XMLSerializer().serializeToString(clone);
  } finally {
    host.remove();
  }
};

// ── Feedback (modern-web-guidance: copy-button) ─────────────────────────

const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
let lastMessage = "";

const report = (
  details: HTMLElement,
  button: HTMLElement | null,
  ok: boolean,
  message: string
): void => {
  const toast = details.querySelector<HTMLElement>("[data-toast]");
  for (const element of [button, toast]) {
    if (!element) continue;
    clearTimeout(timers.get(element));
    delete element.dataset.copied;
    delete element.dataset.failed;
    element.setAttribute(ok ? "data-copied" : "data-failed", "");
  }
  // VoiceOver skips a message identical to the last one; a no-break space makes it differ without being read.
  let text = message;
  if (text === lastMessage) text += " ";
  lastMessage = text;
  if (toast) {
    toast.textContent = "";
    requestAnimationFrame(() => {
      toast.textContent = text;
    });
  }
  const clear = (): void => {
    for (const element of [button, toast]) {
      delete element?.dataset.copied;
      delete element?.dataset.failed;
    }
    if (toast) toast.textContent = "";
  };
  const timer = setTimeout(clear, 2400);
  if (button) timers.set(button, timer);
  if (toast) timers.set(toast, timer);
};

const copyText = async (
  details: HTMLElement,
  button: HTMLElement | null,
  text: string,
  what: string
): Promise<void> => {
  try {
    await navigator.clipboard.writeText(text);
    report(details, button, true, `Copied ${what}`);
  } catch {
    report(details, button, false, `Could not copy ${what}`);
  }
};

const download = (blob: Blob, name: string): void => {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), {
    href: url,
    download: name
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// ── Wiring ──────────────────────────────────────────────────────────────

const previewOf = (details: HTMLElement): SVGSVGElement | null =>
  details.querySelector<SVGSVGElement>("[data-preview] svg");

const exportHeight = (details: HTMLElement): number =>
  Number(details.dataset["exportSize"] ?? "64") || 64;

const fileName = (details: HTMLElement, extension: string): string =>
  `${(details.dataset["file"] ?? details.dataset["id"] ?? "icon").replace(":", "-")}.${extension}`;

/** The standalone SVG for the panel's current preview. */
export const svgFor = async (
  details: HTMLElement,
  height = exportHeight(details),
  base?: Base
): Promise<string | undefined> => {
  const preview = previewOf(details);
  if (!preview) return undefined;
  const url = spriteUrlOf(preview);
  const sprite = url ? await loadSprite(url) : undefined;
  return standalone(preview, sprite, height, base);
};

/** Says under the actions what the exports will carry, so a dark-mode user is not surprised by a currentColor icon, nor anyone by a baked-in colour. Call it again when the toolbar changes the preview. */
export const describeExport = (details: HTMLElement): void => {
  const note = details.querySelector<HTMLElement>("[data-export-note]");
  const preview = previewOf(details);
  const parent = preview?.parentElement;
  if (!note || !preview || !parent) return;
  // An ink or a rarity sets the icon's own colour; without one it inherits the text colour.
  const chosen =
    getComputedStyle(preview).color !== getComputedStyle(parent).color;
  note.textContent = chosen
    ? "Copies and downloads use the colours shown."
    : "SVG copies and downloads write the base colour as currentColor, so the icon takes the colour of the text around it. The PNG uses dark ink.";
  note.hidden = false;
};

/** Sprites already parsed, for dragging, which must build the SVG synchronously. */
const spriteReady = new Map<string, Document>();

const prefetchSprite = async (url: string): Promise<void> => {
  try {
    spriteReady.set(url, await loadSprite(url));
  } catch {
    // Dragging then carries the icon without its drawing; copy and download retry the fetch.
  }
};

/** Makes a panel's actions usable: they are hidden until this runs, because none of them work without script. */
export const enhance = (details: HTMLElement): void => {
  for (const element of details.querySelectorAll<HTMLElement>(
    "[data-actions], [data-action='copy-snippet']"
  )) {
    element.removeAttribute("hidden");
  }
  describeExport(details);
  const preview = previewOf(details);
  const url = preview ? spriteUrlOf(preview) : undefined;
  if (url) void prefetchSprite(url);
};

const actions: Record<
  string,
  (details: HTMLElement, button: HTMLElement) => Promise<void>
> = {
  "copy-svg": async (details, button) => {
    const svg = await svgFor(details);
    if (svg) await copyText(details, button, svg, "SVG");
  },
  "download-svg": async (details, button) => {
    const svg = await svgFor(details);
    if (!svg) return;
    download(
      new Blob([svg], { type: "image/svg+xml" }),
      fileName(details, "svg")
    );
    report(details, button, true, "Downloaded SVG");
  },
  "download-png": async (details, button) => {
    // 512 pixels to the icon's em: crisp at any size a PNG of an icon is likely to be used at. A cost circle (1.3em) and its shadow make the image larger than that.
    const svg = await svgFor(details, 512, "light");
    if (!svg) return;
    const image = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      image.src = url;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), {
        width: image.naturalWidth,
        height: image.naturalHeight
      });
      canvas.getContext("2d")?.drawImage(image, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/png");
      });
      if (!blob) throw new Error("PNG encoding failed");
      download(blob, fileName(details, "png"));
      report(details, button, true, "Downloaded PNG");
    } catch {
      report(details, button, false, "Could not make the PNG");
    } finally {
      URL.revokeObjectURL(url);
    }
  },
  "copy-code": async (details, button) =>
    copyText(
      details,
      button,
      details.querySelector("[data-field=code]")?.textContent ?? "",
      "code"
    ),
  "copy-name": async (details, button) =>
    copyText(
      details,
      button,
      details.querySelector("[data-field=name]")?.textContent.trim() ?? "",
      "name"
    ),
  "copy-snippet": async (details, button) => {
    const format = button.dataset["format"] ?? "";
    const label =
      details
        .querySelector(`input[value="${format}"]`)
        ?.parentElement?.textContent.trim() ?? "snippet";
    return copyText(
      details,
      button,
      details.querySelector(`[data-snippet="${format}"]`)?.textContent ?? "",
      `${label} snippet`
    );
  }
};

/** Runs an action, reporting a failure (the sprite did not load, say) instead of dropping it. */
const perform = async (
  action: (details: HTMLElement, button: HTMLElement) => Promise<void>,
  details: HTMLElement,
  button: HTMLElement
): Promise<void> => {
  try {
    await action(details, button);
  } catch {
    report(details, button, false, "That did not work. Try again.");
  }
};

document.addEventListener("click", (event) => {
  const button =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-details] [data-action]")
      : null;
  const details = button?.closest<HTMLElement>("[data-details]");
  const action = button?.dataset["action"];
  if (!button || !details || !action || !(action in actions)) return;
  void perform(actions[action], details, button);
});

// Drag the preview out as an SVG file (Chromium's DownloadURL) and as SVG text (design tools accept a text drop).
document.addEventListener("dragstart", (event) => {
  const preview =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-preview]")
      : null;
  const details = preview?.closest<HTMLElement>("[data-details]");
  const svg = details ? previewOf(details) : null;
  if (!details || !svg || !event.dataTransfer) return;
  const url = spriteUrlOf(svg);
  const markup = standalone(
    svg,
    url ? spriteReady.get(url) : undefined,
    exportHeight(details)
  );
  event.dataTransfer.effectAllowed = "copy";
  event.dataTransfer.setData("text/plain", markup);
  event.dataTransfer.setData("image/svg+xml", markup);
  event.dataTransfer.setData(
    "DownloadURL",
    `image/svg+xml:${fileName(details, "svg")}:data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  );
});

// An icon's own page: its panel is in the HTML already.
document
  .querySelectorAll<HTMLElement>("[data-details][data-id]")
  .forEach(enhance);
