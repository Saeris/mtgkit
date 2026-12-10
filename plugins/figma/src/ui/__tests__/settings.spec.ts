/**
 * Stored settings come back from `figma.clientStorage` untyped, possibly from an older version of the plugin. A bad field must fall back on its own without losing the good ones, or a single stale value would reset (or crash) the user's whole setup.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  addRecent,
  defaultSettings,
  maxRecents,
  readSettings
} from "../settings.js";

describe("readSettings", () => {
  it("gives the defaults for nothing stored", () => {
    expect(readSettings(undefined)).toEqual(defaultSettings);
  });

  it("keeps every valid field and defaults each invalid one", () => {
    const settings = readSettings({
      family: "mana",
      category: 7,
      options: {
        size: -1,
        color: "#aabbcc",
        keyrune: { rarity: "legendary", foil: true },
        mana: { cost: "yes", shadow: true }
      },
      recents: ["keyrune:leg", 3]
    });

    expect(settings).toEqual({
      family: "mana",
      category: "",
      options: {
        size: defaultSettings.options.size,
        color: "#aabbcc",
        keyrune: { ...defaultSettings.options.keyrune, foil: true },
        mana: { cost: false, shadow: true }
      },
      recents: ["keyrune:leg"]
    });
  });
});

describe("addRecent", () => {
  it("moves a reused icon to the front instead of listing it twice", () => {
    expect(addRecent(["a", "b", "c"], "b")).toEqual(["b", "a", "c"]);
  });

  it("keeps the list short", () => {
    const many = Array.from({ length: maxRecents }, (_, i) => String(i));
    expect(addRecent(many, "new")).toHaveLength(maxRecents);
    expect(addRecent(many, "new")[0]).toBe("new");
  });
});
