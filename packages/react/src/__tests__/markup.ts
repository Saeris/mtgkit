import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const entities: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'"
};

const decode = (text: string): string =>
  text.replaceAll(
    /&(?<entity>#x[\da-f]+|#\d+|\w+);/giu,
    (match, entity: string) =>
      entity.startsWith("#")
        ? String.fromCodePoint(
            entity[1] === "x" || entity[1] === "X"
              ? Number.parseInt(entity.slice(2), 16)
              : Number(entity.slice(1))
          )
        : (entities[entity] ?? match)
  );

const escape = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const normalizeTag = (tag: string): string => {
  const {
    close = "",
    name = "",
    rest = ""
  } = /^<(?<close>\/?)(?<name>[\w-]+)(?<rest>[^>]*?)\/?>$/u.exec(tag)?.groups ??
  {};
  if (close) return `</${name}>`;
  const attributes = [
    ...rest.matchAll(/(?<key>[^\s=]+)(?:="(?<value>[^"]*)")?/gu)
  ]
    .map(
      ({ groups }) =>
        `${groups?.key ?? ""}="${escape(decode(groups?.value ?? ""))}"`
    )
    .toSorted();
  const open = `<${[name, ...attributes].join(" ")}>`;
  return tag.endsWith("/>") ? `${open}</${name}>` : open;
};

/**
 * PLAN.md's parity normalisation: comments (hydration markers) removed, self-closing tags expanded, each element's attributes sorted, and entities decoded and re-escaped one way (React writes `'` as `&#x27;`, the cores leave it as is).
 */
export const normalize = (markup: string): string =>
  markup
    .replaceAll(/<!--.*?-->/gsu, "")
    .split(/(?<tag><[^>]*>)/u)
    .map((part) =>
      part.startsWith("<") ? normalizeTag(part) : escape(decode(part))
    )
    .join("");

/** `element` rendered by `react-dom/server`, normalised. */
export const ssr = (element: ReactElement): string =>
  normalize(renderToStaticMarkup(element));

/** The core's markup with `attributes` added to its root `<svg>` (what pass-through props should produce), normalised. */
export const withRoot = (
  markup: string,
  attributes: Readonly<Record<string, string>> = {}
): string =>
  normalize(
    markup.replace(
      /^<svg/u,
      `<svg${Object.entries(attributes)
        .map(([name, value]) => ` ${name}="${escape(value)}"`)
        .join("")}`
    )
  );
