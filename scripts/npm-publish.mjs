#!/usr/bin/env node
/* oxlint-disable no-console */
// Idempotent npm publish, run by Bumpy from a package's directory (its `bumpy.publishCommand`). Builds the package and the workspace packages it depends on (`-t`), packs a tarball (resolving catalog:/workspace: for the published manifest) and publishes, but ONLY when the version isn't already on the registry, so a retried release skips the build, pack and publish entirely.
// Bumpy logs "Published" for every package whose command exits 0, skipped ones included, so this script says itself which of the three happened: PUBLISHED, SKIPPED (already on npm) or FAILED (and at which step, with a non-zero exit). A registry lookup that fails for any reason but "not found" is a failure too, rather than a guess.
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const { name, version } = JSON.parse(readFileSync("package.json", "utf8"));
const id = `${name}@${version}`;

const fail = (step, error) => {
  console.error(
    `  FAILED ${id} at ${step}: ${error instanceof Error ? error.message : String(error)}`
  );
  process.exit(1);
};

let onRegistry = false;
try {
  onRegistry =
    execSync(`npm view ${id} version`, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    }).trim() === version;
} catch (error) {
  // npm exits non-zero with E404 both for a package that does not exist and for a version that does not.
  if (!String(error?.stderr ?? "").includes("E404")) {
    fail("the registry lookup", error?.stderr || error);
  }
}

if (onRegistry) {
  console.log(`  SKIPPED ${id}: already on npm, nothing built or published`);
  process.exit(0);
}

for (const [step, command] of [
  ["build", "vp run -t build"],
  ["pack", "yarn pack -o package.tgz"],
  ["publish", "npm publish package.tgz --access public"]
]) {
  try {
    execSync(command, { stdio: "inherit" });
  } catch (error) {
    fail(step, error);
  }
}
console.log(`  PUBLISHED ${id}`);
