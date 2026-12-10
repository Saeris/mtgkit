/**
 * Replays a core's stylesheet (`@mtgkit/keyrune/css`, `@mtgkit/mana/css`) on an icon's root `<svg>`, so the plugin can hand Figma concrete colours. Figma's SVG importer resolves neither `env()` nor `var()`, and the colours a component gets from the stylesheet (rarity colours, a cost's circle per symbol, a split cost's halves) exist only there, so the stylesheet stays the single source of truth instead of a copy of its values.
 *
 * Deliberately small: the cores' stylesheets use compound selectors only (classes, `svg`, `[attr]`, `:is()`, `:where()`, `:not()`, pseudo-elements), never combinators, and only the root `<svg>` carries classes. Anything else throws, so a change upstream cannot silently mis-colour an icon.
 */

interface Rule {
  readonly selectors: readonly string[];
  readonly declarations: ReadonlyArray<readonly [string, string]>;
}

/** The root element as selectors see it: an `<svg>` with these classes and attributes. */
export interface RootElement {
  readonly classes: ReadonlySet<string>;
  readonly attributes: ReadonlySet<string>;
}

type Specificity = readonly [number, number, number];

/** Splits `text` at `separator` where it is not inside parentheses or brackets. */
const splitTopLevel = (text: string, separator: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (char === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
};

/** The index just past the block that opens at `open` (a `{`), counting nested blocks. */
const blockEnd = (css: string, open: number): number => {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return i + 1;
  }
  throw new Error("Unbalanced braces in stylesheet");
};

/** Keyrune's linked-parameters branch: it styles CSS image icons only, and no SVG importer implements linked parameters, so it is skipped. */
const linkedParameters = /^@supports\s*\(\s*link-parameters\s*:/u;

/** The cores' cascade layer. Their whole stylesheet sits in it, so its rules compete among themselves exactly as unlayered rules would. */
const coreLayer = /^@layer\s+mtgkit$/u;

/** The style rules of a stylesheet, in order. Rules inside the cores' `@layer mtgkit` block are read as if unlayered, which is exact while every rule is inside it, so a stylesheet that mixes layered and unlayered rules throws. The linked-parameters `@supports` block is skipped; any other at-rule throws, since an `@media`, another `@layer` or `@container` block could change which rule wins and replaying it wrongly would mis-colour icons. */
export const parseStylesheet = (source: string): Rule[] => {
  const css = source.replaceAll(/\/\*[\s\S]*?\*\//gu, "");
  const rules: Rule[] = [];
  let layered = false;
  let unlayered = false;
  let at = 0;
  while (at < css.length) {
    const open = css.indexOf("{", at);
    if (open === -1) break;
    const prelude = css.slice(at, open).trim();
    const end = blockEnd(css, open);
    if (coreLayer.test(prelude)) {
      layered = true;
      rules.push(...parseStylesheet(css.slice(open + 1, end - 1)));
    } else if (prelude.startsWith("@")) {
      if (!linkedParameters.test(prelude)) {
        throw new Error(`Unsupported at-rule "${prelude}"`);
      }
    } else {
      unlayered = true;
      const declarations = splitTopLevel(css.slice(open + 1, end - 1), ";").map(
        (declaration): [string, string] => {
          const colon = declaration.indexOf(":");
          const value = declaration.slice(colon + 1).trim();
          if (value.includes("!important")) {
            throw new Error(`Unsupported !important in "${declaration}"`);
          }
          return [declaration.slice(0, colon).trim(), value];
        }
      );
      rules.push({ selectors: splitTopLevel(prelude, ","), declarations });
    }
    at = end;
  }
  if (layered && unlayered) {
    throw new Error("Unsupported mix of layered and unlayered rules");
  }
  return rules;
};

const compare = (a: Specificity, b: Specificity): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const max = (list: readonly Specificity[]): Specificity =>
  list.reduce<Specificity>(
    (best, next) => (compare(next, best) > 0 ? next : best),
    [0, 0, 0]
  );

/** The index of the `)` closing a functional pseudo-class whose arguments start at `from`. */
const splitEnd = (selector: string, from: number): number => {
  let depth = 1;
  for (let i = from; i < selector.length; i++) {
    if (selector[i] === "(") depth++;
    else if (selector[i] === ")" && --depth === 0) return i;
  }
  throw new Error(`Unbalanced parentheses in "${selector}"`);
};

/** Whether a compound selector matches the root `<svg>`, and its specificity. */
const match = (
  selector: string,
  element: RootElement
): { matches: boolean; specificity: Specificity } => {
  let matches = true;
  let [a, b, c] = [0, 0, 0];
  const token =
    /\.(?<cls>[\w-]+)|\[(?<attr>[\w-]+)\]|::(?<pseudo>[\w-]+)|:(?<fn>is|where|not)\(|(?<type>[a-z][\w-]*)|(?<other>\S)/guy;
  let at = 0;
  while (at < selector.length) {
    token.lastIndex = at;
    const groups = token.exec(selector)?.groups;
    if (!groups) throw new Error(`Unsupported selector "${selector}"`);
    at = token.lastIndex;
    if (groups.cls !== undefined) {
      b++;
      matches &&= element.classes.has(groups.cls);
    } else if (groups.attr !== undefined) {
      b++;
      matches &&= element.attributes.has(groups.attr);
    } else if (groups.pseudo !== undefined) {
      // A pseudo-element is not the element itself.
      c++;
      matches = false;
    } else if (groups.fn !== undefined) {
      const close = splitEnd(selector, at);
      const inner = splitTopLevel(selector.slice(at, close), ",").map((part) =>
        match(part, element)
      );
      at = close + 1;
      const any = inner.some((result) => result.matches);
      matches &&= groups.fn === "not" ? !any : any;
      if (groups.fn !== "where") {
        const [x, y, z] = max(inner.map((result) => result.specificity));
        a += x;
        b += y;
        c += z;
      }
    } else if (groups.type === undefined) {
      throw new Error(`Unsupported selector "${selector}"`);
    } else {
      c++;
      matches &&= groups.type === "svg";
    }
  }
  return { matches, specificity: [a, b, c] };
};

/** The declared value of every property on the root `<svg>` after the cascade (specificity, then source order). */
export const computeStyle = (
  rules: readonly Rule[],
  element: RootElement
): Map<string, string> => {
  const winners = new Map<
    string,
    { specificity: Specificity; value: string }
  >();
  for (const { selectors, declarations } of rules) {
    const matched = selectors
      .map((selector) => match(selector, element))
      .filter((result) => result.matches);
    if (matched.length === 0) continue;
    const specificity = max(matched.map((result) => result.specificity));
    for (const [property, value] of declarations) {
      const current = winners.get(property);
      // Later rules win ties, so `>=`.
      if (!current || compare(specificity, current.specificity) >= 0) {
        winners.set(property, { specificity, value });
      }
    }
  }
  return new Map(
    [...winners].map(([property, { value }]) => [property, value])
  );
};

const reference =
  /^(?<fn>env|var)\(\s*(?<name>--[\w-]+)\s*(?:,\s*(?<fallback>.*))?\)$/su;

/**
 * Resolves a paint the way a browser does on an element inside the root: `env()` takes its fallback (an SVG importer has no linked parameters), `var()` reads the root's custom properties (and its fallback when unset), `currentColor` is `color`. Throws when a reference cannot be resolved.
 */
export const resolveValue = (
  value: string,
  style: ReadonlyMap<string, string>,
  color: string
): string => {
  const trimmed = value.trim();
  const groups = reference.exec(trimmed)?.groups;
  if (groups?.fn !== undefined && groups.name !== undefined) {
    const declared = groups.fn === "var" ? style.get(groups.name) : undefined;
    const next = declared ?? groups.fallback;
    if (next === undefined) {
      throw new Error(`Cannot resolve ${trimmed}: no value, no fallback`);
    }
    return resolveValue(next, style, color);
  }
  if (trimmed.toLowerCase() === "currentcolor") return color;
  if (/\b(?:var|env)\(/u.test(trimmed)) {
    throw new Error(`Cannot resolve "${trimmed}"`);
  }
  return trimmed;
};
