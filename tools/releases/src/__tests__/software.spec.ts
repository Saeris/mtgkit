import { describe, expect, it } from "vitest";
import { projectName, rawCid, versionRkey } from "../software.ts";

describe("naming release.software records", () => {
  // A project's name is also its record key, which cannot hold a scope's "@" and "/".
  it("names a package's project by its name without the scope", () => {
    expect(projectName("@mtgkit/keyrune")).toBe("keyrune");
    expect(projectName("mirror-down")).toBe("mirror-down");
  });

  it("refuses a package whose name the grammar does not allow, instead of recording it under a different one", () => {
    expect(() => projectName("@mtgkit/icons.next")).toThrow(/cannot name/);
    expect(() => projectName("@mtgkit/Icons")).toThrow(/cannot name/);
  });

  it("keys a version by its project and its version, prereleases included", () => {
    expect(versionRkey({ name: "@mtgkit/mana", version: "1.0.0-rc.1" })).toBe(
      "mana:1.0.0-rc.1"
    );
  });

  // "1.0.0+build.5" and "1.0.0" would otherwise need two keys that a resolver cannot tell apart from the version string alone.
  it("refuses a version the grammar does not allow", () => {
    expect(() =>
      versionRkey({ name: "@mtgkit/mana", version: "1.0.0+build.5" })
    ).toThrow(/cannot be recorded/);
  });
});

describe("naming a file by its bytes", () => {
  // Consumers check a download against this identifier, so it has to be the one every other implementation computes: these are the well-known identifiers of an empty file and of "hello world".
  it("computes the CIDv1 (raw, SHA-256, base32) that other AT Protocol tools compute", async () => {
    await expect(rawCid(new Uint8Array())).resolves.toBe(
      "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku"
    );
    await expect(rawCid(new TextEncoder().encode("hello world"))).resolves.toBe(
      "bafkreifzjut3te2nhyekklss27nh3k72ysco7y32koao5eei66wof36n5e"
    );
  });
});
