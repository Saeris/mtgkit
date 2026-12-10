import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { create, type Font } from "fontkit";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { generate, packageDir, singleFont } from "../../scripts/generate";

interface FontFace {
  family: string;
  style: string;
  weight: number;
  unicodeRange: string;
  /** The `src` URLs, resolved to absolute paths. */
  files: string[];
}

const fontFaces = (cssFile: string): FontFace[] =>
  [
    ...readFileSync(cssFile, "utf8").matchAll(
      /@font-face\s*\{(?<body>[^}]*)\}/g
    )
  ].map((match) => {
    const body = match.groups?.body ?? "";
    const descriptor = (name: string): string =>
      new RegExp(`${name}:\\s*(?<value>[^;]+);`).exec(body)?.groups?.value ??
      "";
    return {
      family: descriptor("font-family").replaceAll("'", ""),
      style: descriptor("font-style"),
      weight: Number(descriptor("font-weight")),
      unicodeRange: descriptor("unicode-range"),
      files: [...descriptor("src").matchAll(/url\((?<url>[^)]+)\)/g)].map(
        (url) => join(dirname(cssFile), url.groups?.url ?? "")
      )
    };
  });

const cssFiles = readdirSync(packageDir)
  .filter((file) => file.endsWith(".css"))
  .map((file) => join(packageDir, file));
const faces = cssFiles.flatMap(fontFaces);

const openFont = (file: string): Font => singleFont(create(readFileSync(file)));

/** Every code point a `unicode-range` value covers, one by one. */
const codePoints = (range: string): number[] =>
  range.split(",").flatMap((part) => {
    const [start = 0, end = start] = part
      .replace("U+", "")
      .split("-")
      .map((hex) => Number.parseInt(hex, 16));
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

describe("@mtgkit/beleren", () => {
  it("is what `vp run generate` produces from fonts/ (run it after changing a font)", async () => {
    const generated = await generate();
    const onDisk = [
      ...cssFiles.map((file) => relative(packageDir, file)),
      ...readdirSync(join(packageDir, "files")).map((file) => `files/${file}`),
      "metadata.json",
      "unicode.json"
    ];
    expect(onDisk.toSorted()).toEqual([...generated.keys()].toSorted());
    const stale = [...generated].filter(
      ([path, contents]) =>
        !readFileSync(join(packageDir, path)).equals(Buffer.from(contents))
    );
    expect(stale.map(([path]) => path)).toEqual([]);
  });

  it("points every url() in every stylesheet at a WOFF2 and a WOFF file in files/", () => {
    for (const face of faces) {
      expect(
        face.files.map((file) =>
          relative(packageDir, file).replaceAll("\\", "/")
        )
      ).toEqual([
        expect.stringMatching(/^files\/[\w-]+\.woff2$/),
        expect.stringMatching(/^files\/[\w-]+\.woff$/)
      ]);
      for (const file of face.files) {
        expect(() => readFileSync(file)).not.toThrow();
      }
    }
  });

  it("declares in each @font-face the family, weight, style and coverage of the font file it loads", () => {
    for (const face of faces) {
      for (const file of face.files) {
        const font = openFont(file);
        // A browser downloads the font for exactly the characters it can draw, no more and no fewer.
        const drawn = font.characterSet
          .filter((codePoint) => font.glyphForCodePoint(codePoint).id !== 0)
          .toSorted((a, b) => a - b);
        expect({
          ...face,
          unicodeRange: codePoints(face.unicodeRange),
          files: undefined
        }).toEqual({
          // The fonts call themselves Beleren2016, after their 2016 redesign; the CSS family drops the year.
          family: font.getName("fontFamily", "en")?.replace("2016", ""),
          weight: font["OS/2"].usWeightClass,
          style: font["OS/2"].fsSelection.italic ? "italic" : "normal",
          unicodeRange: drawn,
          files: undefined
        });
      }
    }
  });

  it("converts without subsetting: every web font has all the glyphs of its TTF source", () => {
    const sources = new Map(
      readdirSync(join(packageDir, "fonts")).map((file) => {
        const font = openFont(join(packageDir, "fonts", file));
        return [font.postscriptName, font.numGlyphs];
      })
    );
    const webFonts = readdirSync(join(packageDir, "files")).map((file) =>
      openFont(join(packageDir, "files", file))
    );
    expect(webFonts).toHaveLength(sources.size * 2);
    for (const font of webFonts) {
      expect(font.numGlyphs).toBe(sources.get(font.postscriptName));
    }
  });

  describe("packed tarball", () => {
    const dir = mkdtempSync(join(tmpdir(), "beleren-pack-"));
    const installed = join(dir, "node_modules", "@mtgkit", "beleren");
    // Packs the way scripts/npm-publish.mjs does, with the repository's pinned Yarn, and installs the result by unpacking it.
    beforeAll(() => {
      const root = join(packageDir, "../..");
      const yarnPath = /^yarnPath: (?<path>.+)$/m.exec(
        readFileSync(join(root, ".yarnrc.yml"), "utf8")
      )?.groups?.path;
      execFileSync(
        process.execPath,
        [join(root, yarnPath ?? ""), "pack", "-o", join(dir, "package.tgz")],
        {
          cwd: packageDir,
          stdio: "ignore"
        }
      );
      execFileSync("tar", ["-xzf", "package.tgz"], { cwd: dir });
      mkdirSync(dirname(installed), { recursive: true });
      renameSync(join(dir, "package"), installed);
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));

    const resolve = (specifier: string): string =>
      createRequire(join(dir, "index.js")).resolve(specifier);

    it("contains the stylesheets, font files, metadata, README and licence, and nothing else", () => {
      const list = (path: string): string[] =>
        readdirSync(join(installed, path), { withFileTypes: true }).flatMap(
          (entry) =>
            entry.isDirectory()
              ? list(join(path, entry.name))
              : [join(path, entry.name).replaceAll("\\", "/")]
        );
      const files = list("");
      // Yarn packs a CHANGELOG.md whatever `files` says, and Bumpy writes one at the first release.
      expect(
        files
          .filter(
            (file) =>
              !/^(?:files\/[\w-]+\.woff2?|[\w-]+\.css|CHANGELOG\.md)$/.test(
                file
              )
          )
          .toSorted()
      ).toEqual([
        "LICENSE.md",
        "README.md",
        "index.d.css.ts",
        "metadata.json",
        "package.json",
        "unicode.json"
      ]);
      expect(files.filter((file) => file.endsWith(".css")).toSorted()).toEqual(
        cssFiles.map((file) => relative(packageDir, file)).toSorted()
      );
      expect(files.filter((file) => file.startsWith("files/"))).toHaveLength(6);
    });

    it("resolves every export Fontsource users reach for, to a file inside the package", () => {
      const specifiers = [
        "@mtgkit/beleren/700.css",
        "@mtgkit/beleren/700",
        "@mtgkit/beleren/small-caps",
        "@mtgkit/beleren/small-caps-700-italic.css",
        "@mtgkit/beleren/files/beleren-small-caps-latin-700-italic.woff2",
        "@mtgkit/beleren/metadata.json",
        "@mtgkit/beleren/unicode.json",
        "@mtgkit/beleren/LICENSE.md"
      ];
      const resolved = specifiers.map((specifier) =>
        relative(installed, resolve(specifier)).replaceAll("\\", "/")
      );
      expect(resolved).toEqual([
        "700.css",
        "700.css",
        "small-caps.css",
        "small-caps-700-italic.css",
        "files/beleren-small-caps-latin-700-italic.woff2",
        "metadata.json",
        "unicode.json",
        "LICENSE.md"
      ]);
      for (const specifier of specifiers) {
        expect(() => readFileSync(resolve(specifier))).not.toThrow();
      }
    });

    it("loads Beleren Bold, and only that, from the default import", () => {
      const entry = resolve("@mtgkit/beleren");
      expect(relative(installed, entry)).toBe("index.css");
      const [face, ...others] = fontFaces(entry);
      expect(others).toEqual([]);
      expect(face).toMatchObject({
        family: "Beleren",
        weight: 700,
        style: "normal"
      });
      expect(face?.files.map((file) => openFont(file).postscriptName)).toEqual([
        "Beleren2016-Bold",
        "Beleren2016-Bold"
      ]);
    });
  });
});
