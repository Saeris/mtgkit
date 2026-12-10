// @vitest-environment happy-dom
import { createRef, type ReactElement, type Ref } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { flushSync } from "react-dom";
import {
  renderToString as renderKeyrune,
  serialize as serializeKeyrune,
  sharedDefs as sharedKeyruneDefs
} from "@mtgkit/keyrune";
import { ssLeg } from "@mtgkit/keyrune/icons";
import {
  renderToString as renderMana,
  serialize as serializeMana,
  sharedDefs as sharedManaDefs
} from "@mtgkit/mana";
import { msW } from "@mtgkit/mana/icons";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Keyrune, KeyruneDefs, Mana, ManaDefs, SpriteProvider } from "../index";
import { normalize } from "./markup";

const sprites = { keyrune: "/k.svg" };
const containers: HTMLElement[] = [];
const container = (html = ""): HTMLElement => {
  const element = document.createElement("div");
  element.innerHTML = html;
  document.body.append(element);
  containers.push(element);
  return element;
};

const render = (element: ReactElement): HTMLElement => {
  const host = container();
  flushSync(() => {
    createRoot(host).render(element);
  });
  return host;
};

describe("in the browser", () => {
  afterEach(() => {
    for (const element of containers.splice(0)) element.remove();
    vi.restoreAllMocks();
  });

  it.each([
    [
      "keyrune sprite",
      (ref: Ref<SVGSVGElement>) => <Keyrune ref={ref} set="leg" />
    ],
    [
      "keyrune inline",
      (ref: Ref<SVGSVGElement>) => <Keyrune ref={ref} icon={ssLeg} />
    ],
    [
      "mana sprite",
      (ref: Ref<SVGSVGElement>) => <Mana ref={ref} symbol="w" cost half />
    ],
    [
      "mana inline",
      (ref: Ref<SVGSVGElement>) => <Mana ref={ref} icon={msW} cost half />
    ]
  ])("forwards a ref to the root svg (%s)", (_, icon) => {
    const ref = createRef<SVGSVGElement>();
    const host = render(icon(ref));
    expect(ref.current).toBeInstanceOf(SVGSVGElement);
    expect(ref.current).toBe(host.firstElementChild);
  });

  // A gradient created outside the SVG namespace is no paint server, and the icons that point at it would paint nothing.
  it("creates the defs in the SVG namespace", () => {
    const host = render(
      <>
        <KeyruneDefs />
        <ManaDefs />
      </>
    );
    const elements = [...host.querySelectorAll("*")];
    expect(host.querySelectorAll("linearGradient")).toHaveLength(8);
    expect(elements.map(({ namespaceURI }) => namespaceURI)).toEqual(
      elements.map(() => "http://www.w3.org/2000/svg")
    );
    expect(normalize(host.innerHTML)).toBe(
      normalize(
        serializeKeyrune(sharedKeyruneDefs()) + serializeMana(sharedManaDefs())
      )
    );
  });

  it("calls a callback ref with the root svg", () => {
    const ref = vi.fn<(element: SVGSVGElement | null) => void>();
    const host = render(<Keyrune ref={ref} set="leg" />);
    expect(ref).toHaveBeenCalledWith(host.firstElementChild);
  });

  it("hydrates server markup without a mismatch", () => {
    const errors = vi.spyOn(console, "error");
    const tree = (
      <SpriteProvider sprites={sprites}>
        <KeyruneDefs />
        <ManaDefs />
        <Keyrune set="leg" rarity="m" title="Legends" className="card-set" />
        <Keyrune icon={ssLeg} foil />
        <Mana symbol="wu" cost shadow />
        <Mana icon={msW} cost half title="{W}" />
        <Mana symbol="loyalty-up" loyalty={12} />
      </SpriteProvider>
    );
    const html = renderToString(tree);
    const host = container(html);
    const recoverable = vi.fn<(error: unknown) => void>();
    flushSync(() => {
      hydrateRoot(host, tree, { onRecoverableError: recoverable });
    });
    expect(recoverable).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    expect(host.innerHTML).toBe(html);
  });

  it("updates the same <svg> in place when props change", () => {
    const host = container();
    const root = createRoot(host);
    flushSync(() => {
      root.render(<Keyrune set="leg" />);
    });
    const svg = host.firstElementChild;
    flushSync(() => {
      root.render(
        <Keyrune set="leg" rarity="m" title="Legends" className="card-set" />
      );
    });
    expect(host.firstElementChild).toBe(svg);
    expect(normalize(host.innerHTML)).toBe(
      normalize(
        renderKeyrune({
          set: "leg",
          rarity: "m",
          title: "Legends",
          class: "card-set"
        })
      )
    );
    root.unmount();
  });

  // Card data can arrive as a code first and icon data later (or the other way round): the component has to drop one mode's children for the other's.
  it.each([
    [
      "keyrune",
      <Keyrune key="icon" set="leg" />,
      renderKeyrune({ set: "leg" }),
      <Keyrune key="icon" icon={ssLeg} gradient />,
      renderKeyrune({ icon: ssLeg, gradient: true })
    ],
    [
      "mana",
      <Mana key="icon" symbol="w" cost />,
      renderMana({ symbol: "w", cost: true }),
      <Mana key="icon" icon={msW} cost />,
      renderMana({ icon: msW, cost: true })
    ]
  ])(
    "switches between sprite and inline mode (%s)",
    (_, sprite, spriteMarkup, inline, inlineMarkup) => {
      const host = container();
      const root = createRoot(host);
      for (const [element, markup] of [
        [sprite, spriteMarkup],
        [inline, inlineMarkup],
        [sprite, spriteMarkup]
      ] as const) {
        flushSync(() => {
          root.render(element);
        });
        expect(normalize(host.innerHTML)).toBe(normalize(markup));
      }
      root.unmount();
    }
  );

  it("gives a titled icon an accessible name and hides an untitled one", () => {
    const host = render(
      <>
        <Keyrune set="leg" title="Legends" />
        <Mana symbol="w" />
      </>
    );
    const [named, decorative] = host.children;
    expect(named?.getAttribute("role")).toBe("img");
    expect(named?.getAttribute("aria-label")).toBe("Legends");
    expect(named?.querySelector("title")?.textContent).toBe("Legends");
    expect(decorative?.getAttribute("aria-hidden")).toBe("true");
    expect(decorative?.hasAttribute("role")).toBe(false);
  });
});
