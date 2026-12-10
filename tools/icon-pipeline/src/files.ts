import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { dirname, join, relative } from "node:path";

/** Generated output: file contents keyed by a `/`-separated path relative to the output folder. */
export type Files = ReadonlyMap<string, string>;

const list = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) =>
          relative(dir, join(entry.parentPath, entry.name)).replaceAll(
            "\\",
            "/"
          )
        )
        .toSorted()
    : [];

/** Makes `dir` hold exactly `files`, so an icon removed upstream also disappears from the output. It writes every file first and only then deletes the ones no longer generated (and folders left empty), so a write that fails midway (Windows reports `EBUSY` while an editor or indexer holds a file) leaves the previous output in place rather than a half-deleted folder. */
export const writeFiles = (dir: string, files: Files): void => {
  for (const [path, content] of [...files].toSorted(([a], [b]) =>
    a.localeCompare(b)
  )) {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  for (const path of list(dir)) {
    if (!files.has(path)) rmSync(join(dir, path));
  }
  // Deepest first, so a folder whose only content was an empty folder goes too.
  const folders = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(entry.parentPath, entry.name))
    .toSorted((a, b) => b.length - a.length);
  for (const folder of folders) {
    if (readdirSync(folder).length === 0) rmSync(folder, { recursive: true });
  }
};

/** The paths whose content in `dir` differs from `files`, including files missing from either side. Empty when `dir` is up to date. */
export const diffFiles = (dir: string, files: Files): string[] => {
  const onDisk = list(dir);
  const stale = onDisk.filter((path) => !files.has(path));
  for (const [path, content] of files) {
    const target = join(dir, path);
    if (!existsSync(target) || readFileSync(target, "utf8") !== content) {
      stale.push(path);
    }
  }
  return stale.toSorted();
};
