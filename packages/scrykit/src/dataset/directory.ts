// An index kept as files in a folder, as `scrykit dataset build` writes it: what a test, or a look at a build before it is published, reads it from.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Storage } from "./client.ts";

/** The index in `folder`, an object's key being its path under the folder. */
export const fromDirectory = (folder: string): Storage => ({
  get: async (key) => {
    try {
      return await readFile(join(folder, ...key.split("/")));
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        return null;
      }
      throw error;
    }
  }
});
