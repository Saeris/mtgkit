const entities: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'"
};

const decode = (text: string): string =>
  text.replaceAll(
    /&(?<name>amp|lt|gt|quot|#39);/gu,
    (match, name: string) => entities[name] ?? match
  );

const escape = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * Markup in a canonical form, as PLAN.md's parity recipe asks: no comments (hydration markers), every element closed explicitly, attributes sorted, and text and attribute values escaped one way (Vue writes `'` as `&#39;`, the cores leave it).
 */
export const normalize = (markup: string): string =>
  markup
    .replaceAll(/<!--.*?-->/gsu, "")
    .replaceAll(
      /<(?<tag>[\w-]+)(?<attributes>(?:\s+[^\s=/>]+(?:="[^"]*")?)*)\s*(?<self>\/?)>/gu,
      (_, tag: string, attributes: string, self: string) => {
        const sorted = [
          ...attributes.matchAll(/(?<name>[^\s=]+)(?:="(?<value>[^"]*)")?/gu)
        ]
          .map(([, name, value = ""]) => ` ${name}="${escape(decode(value))}"`)
          .toSorted();
        return `<${tag}${sorted.join("")}>${self ? `</${tag}>` : ""}`;
      }
    )
    .replaceAll(
      />(?<text>[^<]+)</gu,
      (_, text: string) => `>${escape(decode(text))}<`
    );
