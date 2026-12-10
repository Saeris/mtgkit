// Generates the Fontsource-style output at the package root (CSS entry points, `files/*.woff2` and `.woff`, `metadata.json`, `unicode.json`) from the TTFs in `fonts/`, reading every family name, weight, style and code point from the fonts' own tables. Run `vp run generate` after changing a font; the output is committed, and `vp test` fails while it is stale.
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { join, resolve } from "node:path";
import { create, type Font, type FontCollection } from "fontkit";
import ttf2woff from "ttf2woff";
import { compress } from "wawoff2";

export const packageDir = join(import.meta.dirname, "..");
const fontsDir = join(packageDir, "fonts");

/** The family that `import "@mtgkit/beleren"` loads; its entry points carry no prefix. */
const defaultFamily = "beleren";
// One file per face: the fonts are small and are not split, so this names their single subset the way Fontsource names a Latin font's.
const subset = "latin";

export interface Face {
  /** Fontsource-style family id, e.g. `beleren-small-caps`. */
  id: string;
  family: string;
  weight: number;
  style: "normal" | "italic";
  /** `{id}-{subset}-{weight}-{style}`, the file name without its extension. */
  variant: string;
  font: Font;
  ttf: Buffer;
}

/** The fonts' family names carry the release year of the 2016 redesign (`Beleren2016 Small Caps`); the CSS families drop it. */
export const cssFamily = (tableFamily: string): string =>
  tableFamily.replace(/(?<=\D)\d{4}\b/, "");

/** fontkit opens collections too; every file here is a single font. */
export const singleFont = (font: Font | FontCollection): Font => {
  if ("fonts" in font) {
    throw new Error("Expected a single font, not a collection");
  }
  return font;
};

const slug = (family: string): string =>
  family.toLowerCase().replaceAll(" ", "-");

/** Code points the cmap maps to a real glyph (glyph 0 is `.notdef`), ascending. */
export const coverage = (font: Font): number[] =>
  font.characterSet
    .filter((codePoint) => font.glyphForCodePoint(codePoint).id !== 0)
    .toSorted((a, b) => a - b);

const hex = (codePoint: number): string =>
  codePoint.toString(16).toUpperCase().padStart(4, "0");

/** Collapses sorted code points into a CSS `unicode-range` value, as Fontsource writes it. */
export const unicodeRange = (codePoints: readonly number[]): string => {
  const ranges: string[] = [];
  for (let i = 0; i < codePoints.length; i++) {
    const start = codePoints[i]!;
    let end = start;
    while (codePoints[i + 1] === end + 1) end = codePoints[++i]!;
    ranges.push(
      end === start ? `U+${hex(start)}` : `U+${hex(start)}-${hex(end)}`
    );
  }
  return ranges.join(",");
};

export const readFaces = (): Face[] =>
  readdirSync(fontsDir)
    .filter((file) => file.endsWith(".ttf"))
    .toSorted()
    .map((file) => {
      const ttf = readFileSync(join(fontsDir, file));
      const font = singleFont(create(ttf));
      const family = cssFamily(
        font.getName("fontFamily", "en") ?? font.familyName
      );
      const id = slug(family);
      const weight = font["OS/2"].usWeightClass;
      const style = font["OS/2"].fsSelection.italic ? "italic" : "normal";
      return {
        id,
        family,
        weight,
        style,
        variant: `${id}-${subset}-${weight}-${style}`,
        font,
        ttf
      };
    });

const fontFace = (face: Face): string =>
  [
    `/* ${face.variant} */`,
    "@font-face {",
    `  font-family: '${face.family}';`,
    `  font-style: ${face.style};`,
    "  font-display: swap;",
    `  font-weight: ${face.weight};`,
    `  src: url(./files/${face.variant}.woff2) format('woff2'), url(./files/${face.variant}.woff) format('woff');`,
    `  unicode-range: ${unicodeRange(coverage(face.font))};`,
    "}"
  ].join("\n");

const stylesheet = (faces: readonly Face[]): string =>
  `${faces.map(fontFace).join("\n\n")}\n`;

/** Fontsource's entry points per family: `index.css` (default weight, normal style), `{weight}.css` and `{weight}-italic.css`. A family other than the default one prefixes its entry points with the rest of its id (`small-caps.css`, `small-caps-700-italic.css`). */
const entryPoints = (faces: readonly Face[]): Map<string, string> => {
  const files = new Map<string, string>();
  for (const id of new Set(faces.map((face) => face.id))) {
    const family = faces.filter((face) => face.id === id);
    const prefix =
      id === defaultFamily ? "" : id.slice(defaultFamily.length + 1);
    const name = (rest: string): string =>
      [prefix, rest].filter(Boolean).join("-");
    const weights = [...new Set(family.map((face) => face.weight))].toSorted(
      (a, b) => a - b
    );
    const defaultWeight = weights.includes(400) ? 400 : weights[0]!;
    files.set(
      `${prefix || "index"}.css`,
      stylesheet(
        family.filter(
          (face) => face.weight === defaultWeight && face.style === "normal"
        )
      )
    );
    for (const face of family) {
      files.set(
        `${name(`${face.weight}${face.style === "italic" ? "-italic" : ""}`)}.css`,
        stylesheet([face])
      );
    }
  }
  return files;
};

const metadata = (faces: readonly Face[]): object =>
  Object.fromEntries(
    [...new Set(faces.map((face) => face.id))].map((id) => {
      const family = faces.filter((face) => face.id === id);
      const { font } = family[0]!;
      return [
        id,
        {
          id,
          family: family[0]!.family,
          subsets: [subset],
          weights: [...new Set(family.map((face) => face.weight))].toSorted(
            (a, b) => a - b
          ),
          styles: [...new Set(family.map((face) => face.style))].toSorted(
            (a, b) => a.localeCompare(b)
          ),
          defSubset: subset,
          variable: false,
          version: font.getName("version", "en")?.replace(/^Version /, ""),
          category: "display",
          license: {
            type: "SEE LICENSE IN LICENSE.md",
            url: "https://github.com/Saeris/mtgkit/blob/main/packages/beleren/LICENSE.md",
            attribution: [
              font.getName("copyright", "en"),
              font.getName("trademark", "en")
            ].join(" ")
          },
          source: "https://magic.wizards.com",
          type: "other"
        }
      ];
    })
  );

const unicode = (faces: readonly Face[]): object =>
  Object.fromEntries(
    [...new Set(faces.map((face) => face.id))].map((id) => [
      id,
      {
        [subset]: unicodeRange(
          [
            ...new Set(
              faces
                .filter((face) => face.id === id)
                .flatMap((face) => coverage(face.font))
            )
          ].toSorted((a, b) => a - b)
        )
      }
    ])
  );

/** Every generated file, keyed by its path relative to the package root. */
export const generate = async (): Promise<Map<string, string | Uint8Array>> => {
  const faces = readFaces();
  const files = new Map<string, string | Uint8Array>(entryPoints(faces));
  files.set("metadata.json", `${JSON.stringify(metadata(faces), null, 2)}\n`);
  files.set("unicode.json", `${JSON.stringify(unicode(faces), null, 2)}\n`);
  for (const face of faces) {
    // One at a time and copied, because wawoff2 returns a view into WebAssembly memory that its next call overwrites.
    // oxlint-disable-next-line no-await-in-loop -- concurrent calls would overwrite each other's output
    const woff2 = new Uint8Array(await compress(face.ttf));
    files.set(`files/${face.variant}.woff2`, woff2);
    files.set(`files/${face.variant}.woff`, ttf2woff(face.ttf));
  }
  return files;
};

// Run as a script (`vp run generate`), not when a test imports it. `import.meta.main` would say so, but needs Node 24.2 and `engines` allows 24.0.
if (resolve(process.argv[1] ?? "") === import.meta.filename) {
  const files = await generate();
  // Clear the previous output first, so a face or entry point that is gone leaves nothing behind.
  rmSync(join(packageDir, "files"), { recursive: true, force: true });
  for (const file of readdirSync(packageDir)) {
    if (file.endsWith(".css")) rmSync(join(packageDir, file));
  }
  mkdirSync(join(packageDir, "files"));
  for (const [path, contents] of files) {
    writeFileSync(join(packageDir, path), contents);
  }
}
