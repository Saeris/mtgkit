const decode = (text: string): string =>
  text
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
const encode = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const sortAttributes = (attributes: string): string =>
  [...attributes.matchAll(/(?<name>[^\s=]+)="(?<value>[^"]*)"/g)]
    .map(
      ({ groups }) =>
        ` ${groups?.name}="${encode(decode(groups?.value ?? ""))}"`
    )
    .toSorted()
    .join("");

/**
 * PLAN.md's parity normalisation: drops Svelte's hydration comments, closes self-closing tags explicitly, sorts each element's attributes, and writes every entity the same way (Svelte escapes fewer characters than the cores do; both mean the same text).
 */
export const normalise = (markup: string): string =>
  markup
    .replaceAll(/<!--.*?-->/gs, "")
    .replaceAll(
      /<(?<tag>[a-zA-Z]+)(?<attributes>(?:\s+[^\s"=/>]+="[^"]*")*)\s*(?<closed>\/?)>|<\/[a-zA-Z]+>|(?<text>[^<]+)/g,
      (
        match: string,
        tag?: string,
        attributes = "",
        closed = "",
        text?: string
      ) => {
        if (text !== undefined) return encode(decode(text));
        if (tag === undefined) return match;
        return `<${tag}${sortAttributes(attributes)}>${closed ? `</${tag}>` : ""}`;
      }
    );
