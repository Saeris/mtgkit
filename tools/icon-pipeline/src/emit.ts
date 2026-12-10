import type { Family, Icon, Paint } from "./types";

const escape = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;");

const attributes = (
  values: Readonly<Record<string, string | number>>
): string =>
  Object.entries(values)
    .map(([name, value]) => ` ${name}="${escape(String(value))}"`)
    .join("");

/** The id of an icon's `<symbol>` in the sprite, the fragment `<use>` points at (`sprite.svg#ss-leg`). Prefixed with the family, as the icon's class is, so a page that inlines both families' sprites has no colliding ids (`2u`, `br` and others are codes in both) and no id starts with a digit. */
const symbolId = (prefix: string, code: string): string => `${prefix}-${code}`;

/** The id of an icon's `<view>` in the sprite, the fragment `<img>` and CSS images use (`sprite.svg#ss-leg-view`). */
export const viewId = (prefix: string, code: string): string =>
  `${symbolId(prefix, code)}-view`;

/** A JavaScript identifier for an icon: the prefix plus the code in PascalCase, so codes starting with a digit stay valid (`ss10e`, `ssStaJpn`). A separator between two digits becomes `_`, so `1-2` (`ms1_2`) and `12` (`ms12`) stay apart. */
export const identifier = (prefix: string, code: string): string =>
  prefix +
  code.replaceAll(
    /(?<separator>^|[-_])(?<char>[a-z0-9])/g,
    (_, separator: string, char: string, offset: number) =>
      separator && /\d/.test(code[offset - 1] ?? "") && /\d/.test(char)
        ? `_${char}`
        : char.toUpperCase()
  );

const viewBoxString = (icon: Icon): string => icon.viewBox.join(" ");

const paintOf = (icon: Icon, family: Family, role: string): Paint => {
  const paint = family.paints[role];
  if (!paint) throw new Error(`${icon.code}: no paint for role "${role}"`);
  return paint;
};

/** The icon's layers as `<path>` elements, each carrying its role's paint. */
const renderPaths = (icon: Icon, family: Family): string =>
  icon.layers
    .map(
      (layer) =>
        `<path${attributes(paintOf(icon, family, layer.role))} d="${layer.d}"/>`
    )
    .join("");

/** What a paint draws where neither a linked parameter nor a custom property is set: the innermost fallback of `env(--x, var(--x, fallback))`, nested or not. */
const fallbackOf = (value: string): string => {
  const inner =
    /^env\((?<name>--[\w-]+), var\(\k<name>, (?<fallback>.*)\)\)$/.exec(value)
      ?.groups?.fallback;
  return inner === undefined ? value : fallbackOf(inner);
};

const comment = (family: Family): string =>
  `<!-- ${family.notice.replaceAll("--", "—")} -->`;

/**
 * A standalone SVG file for one icon, 32px tall (as IcoMoon exports them) so it has a sensible intrinsic size in `<img>` and design tools.
 *
 * Unlike the sprite, each path's attributes are its paint's plain fallback (`fill="currentColor"`, `fill="none"`), and the `env()`/`var()` paints sit in the file's own `<style>`, matched by each path's `data-role`. A browser applies the style, which beats presentation attributes, so linked parameters still work; a renderer that does not understand `env()` or `var()` drops the declaration and keeps the attribute, so it draws the plain icon instead of painting every hidden layer black (tested with librsvg, which `sharp` uses; design tools such as Figma, Illustrator and Inkscape read SVG the same way but were not tested). The sprite cannot do the same: a `<style>` inside it does not reach `<use>` clones in Firefox.
 */
export const renderIconFile = (icon: Icon, family: Family): string => {
  const [, , width, height] = icon.viewBox;
  const size = { width: Math.round((width / height) * 3200) / 100, height: 32 };
  const roles = [...new Set(icon.layers.map(({ role }) => role))];
  const rules = roles.flatMap((role) => {
    const dynamic = Object.entries(paintOf(icon, family, role)).filter(
      ([, value]) => fallbackOf(value) !== value
    );
    return dynamic.length === 0
      ? []
      : [
          `[data-role="${role}"]{${dynamic.map(([property, value]) => `${property}:${value}`).join(";")}}`
        ];
  });
  const paths = icon.layers
    .map(({ role, d }) => {
      const fallbacks = Object.fromEntries(
        Object.entries(paintOf(icon, family, role)).map(([property, value]) => [
          property,
          fallbackOf(value)
        ])
      );
      return `<path${attributes({ "data-role": role, ...fallbacks })} d="${d}"/>`;
    })
    .join("");
  const style = rules.length === 0 ? "" : `<style>${rules.join("")}</style>`;
  return `<svg xmlns="http://www.w3.org/2000/svg"${attributes({ viewBox: viewBoxString(icon), ...size, ...family.rootAttributes })}>${comment(family)}${style}${paths}</svg>\n`;
};

/**
 * The sprite sheet. Each icon is a `<symbol id="{prefix}-{code}">` for `<svg><use href="sprite.svg#ss-leg"/></svg>`. A symbol is never rendered on its own, so the sheet also lays every icon out on a grid with `<use>` and gives each cell a `<view id="{prefix}-{code}-view">`: `<img src="sprite.svg#ss-leg-view">` and `mask-image: url(sprite.svg#ss-leg-view)` show exactly that cell.
 */
export const renderSprite = (
  icons: readonly Icon[],
  family: Family
): string => {
  const columns = 20;
  // Symbols overflow visibly (for overhanging glyphs and strokes on the page), so cells are a quarter larger than the largest icon: a neighbour's overflow never reaches into a view.
  const pitch = Math.ceil(
    Math.max(...icons.flatMap((icon) => [icon.viewBox[2], icon.viewBox[3]])) *
      1.25
  );
  const ids = new Set<string>();
  const claim = (id: string): string => {
    if (ids.has(id)) throw new Error(`Duplicate sprite id "${id}"`);
    ids.add(id);
    return id;
  };
  for (const { groups } of family.defs?.matchAll(/\sid="(?<id>[^"]+)"/g) ??
    []) {
    claim(groups!.id!);
  }
  const symbols = icons.map(
    (icon) =>
      `<symbol${attributes({ id: claim(symbolId(family.prefix, icon.code)), viewBox: viewBoxString(icon), overflow: "visible" })}>${renderPaths(icon, family)}</symbol>`
  );
  const cells = icons.map((icon, index) => {
    const [, , width, height] = icon.viewBox;
    const x = (index % columns) * pitch;
    const y = Math.floor(index / columns) * pitch;
    return `<use${attributes({ href: `#${symbolId(family.prefix, icon.code)}`, x, y, width, height })}/><view${attributes({ id: claim(viewId(family.prefix, icon.code)), viewBox: `${x} ${y} ${width} ${height}` })}/>`;
  });
  const size = `0 0 ${columns * pitch} ${Math.ceil(icons.length / columns) * pitch}`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg"${attributes({ viewBox: size, ...family.rootAttributes })}>`,
    comment(family),
    family.defs ? `<defs>${family.defs}</defs>` : "",
    ...symbols,
    ...cells,
    "</svg>",
    ""
  ].join("\n");
};

/**
 * A TypeScript module with one exported constant per icon (`export const ssLeg: IconData = {…}`) and an alias re-export per alias, so bundlers keep only the icons that are imported.
 */
export const renderIconsModule = (
  icons: readonly Icon[],
  family: Family,
  { typeName, typeImport }: { typeName: string; typeImport: string }
): string => {
  const lines = [
    `// ${family.notice}`,
    `import type { ${typeName} } from ${JSON.stringify(typeImport)};`,
    ""
  ];
  const names = new Set<string>();
  const claim = (code: string): string => {
    const name = identifier(family.prefix, code);
    if (names.has(name)) {
      throw new Error(`Duplicate identifier "${name}" for "${code}"`);
    }
    names.add(name);
    return name;
  };
  for (const icon of icons) {
    const data = {
      code: icon.code,
      name: icon.name,
      viewBox: viewBoxString(icon),
      layers: icon.layers.map(({ role, d }) => ({ role, d }))
    };
    const name = claim(icon.code);
    lines.push(
      `/** ${icon.name.replaceAll("*/", "*\\/")} */`,
      `export const ${name}: ${typeName} = ${JSON.stringify(data)};`
    );
    for (const alias of icon.aliases) {
      lines.push(`export { ${name} as ${claim(alias)} };`);
    }
  }
  return `${lines.join("\n")}\n`;
};

/**
 * Class-per-icon rules for the CSS image mode: each icon's class sets its aspect ratio (`--{prefix}-w`, width over height) and points `mask-image` and `background-image` at its sprite view. The family stylesheet decides which of the two is painted. The rules skip `<svg>`, which carries the same classes in the sprite and inline modes but draws itself. An element with no known icon class draws `fallback`, as upstream's font draws its default glyph.
 */
export const renderIconsCss = (
  icons: readonly Icon[],
  family: Family,
  { sprite, fallback }: { sprite: string; fallback: string }
): string => {
  const declarations = (icon: Icon): string => {
    const url = `url(${sprite}#${viewId(family.prefix, icon.code)})`;
    const ratio = Math.round((icon.viewBox[2] / icon.viewBox[3]) * 1e6) / 1e6;
    return `--${family.prefix}-w:${ratio};mask-image:${url};background-image:${url}`;
  };
  const fallbackIcon = icons.find(
    (icon) => icon.code === fallback || icon.aliases.includes(fallback)
  );
  if (!fallbackIcon) throw new Error(`No icon for the fallback "${fallback}"`);
  const rules = icons.map(
    (icon) =>
      `${[icon.code, ...icon.aliases].map((code) => `.${family.prefix}-${code}:not(svg)`).join(",")}{${declarations(icon)}}`
  );
  return `/* ${family.notice} */\n:where(.${family.prefix}:not(svg)){${declarations(fallbackIcon)}}\n${rules.join("\n")}\n`;
};
