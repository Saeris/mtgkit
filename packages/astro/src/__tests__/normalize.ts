const entities: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&#38;": "&",
  "&quot;": '"',
  "&#34;": '"',
  "&#39;": "'",
  "&lt;": "<",
  "&gt;": ">"
};
const decode = (text: string): string =>
  text.replaceAll(
    /&(?:amp|quot|lt|gt|#\d+);/g,
    (entity) => entities[entity] ?? entity
  );
const encode = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const token =
  /<\/(?<close>[\w:-]+)>|<(?<open>[\w:-]+)(?<attributes>(?:\s+[^\s=/>]+(?:="[^"]*")?)*)\s*(?<selfClosing>\/?)>|(?<text>[^<]+)/g;
const attribute = /(?<name>[^\s=]+)(?:="(?<value>[^"]*)")?/g;

/**
 * Markup in one canonical form, so that two renderers' output compares equal when it means the same: the parity recipe in PLAN.md. Attributes are sorted, entities decoded and re-encoded one way (Astro writes `&#38;` and leaves `<` unescaped in attribute values, the cores write `&amp;` and `&lt;`), self-closing tags expanded, and comments dropped.
 */
export const normalize = (markup: string): string =>
  [...markup.replaceAll(/<!--.*?-->/gs, "").matchAll(token)]
    .map(({ groups = {} }) => {
      const { close, open, text, selfClosing } = groups;
      if (close) return `</${close}>`;
      if (text !== undefined) return encode(decode(text));
      const sorted = [...(groups.attributes ?? "").matchAll(attribute)]
        .map(
          ({ groups: parts }) =>
            ` ${parts?.name}="${encode(decode(parts?.value ?? ""))}"`
        )
        .toSorted();
      return `<${open}${sorted.join("")}>${selfClosing ? `</${open}>` : ""}`;
    })
    .join("");
