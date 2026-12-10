/**
 * Fails the build if `dist/code.js` calls a built-in newer than ES2020. The sandbox runs in Figma's QuickJS, treated here as ES2020, and the build's `target: "es2020"` only lowers syntax: it does not polyfill methods, so `selection.at(-1)` would build cleanly and throw in Figma. Run by the `build:main` task after the sandbox pass.
 */

import { readFile } from "node:fs/promises";

const code = await readFile(
  new URL("../dist/code.js", import.meta.url),
  "utf8"
);

/** ES2021 and later built-ins, as they appear in minified or plain output. */
const denied = {
  "Array/String/TypedArray.prototype.at (ES2022)": /\.at\(/u,
  "String.prototype.replaceAll (ES2021)": /\.replaceAll\(/u,
  "Object.hasOwn (ES2022)": /\bObject\.hasOwn\b/u,
  "structuredClone (HTML, not in the sandbox)": /\bstructuredClone\b/u,
  "Array.prototype.findLast/findLastIndex (ES2023)": /\.findLast(?:Index)?\(/u,
  "Array.prototype.toSorted/toReversed/toSpliced (ES2023)":
    /\.to(?:Sorted|Reversed|Spliced)\(/u,
  "Object.groupBy/Map.groupBy (ES2024)": /\b(?:Object|Map)\.groupBy\b/u,
  "Promise.any (ES2021)": /\bPromise\.any\b/u,
  "Promise.withResolvers (ES2024)": /\bPromise\.withResolvers\b/u,
  "WeakRef/FinalizationRegistry (ES2021)":
    /\b(?:WeakRef|FinalizationRegistry)\b/u
};

const found = Object.entries(denied).filter(([, pattern]) =>
  pattern.test(code)
);
if (found.length > 0) {
  console.error(
    `dist/code.js uses built-ins the ES2020 sandbox may lack:\n${found.map(([name]) => `  - ${name}`).join("\n")}`
  );
  process.exit(1);
}
console.log("✓ dist/code.js uses no post-ES2020 built-ins");
