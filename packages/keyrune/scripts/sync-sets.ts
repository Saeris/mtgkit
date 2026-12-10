// Refreshes scryfall-sets.json from Scryfall's set list (https://scryfall.com/docs/api/sets/all): each set's name and release date by code, sorted by code, nothing else. Run `vp run sync-sets` when Scryfall has new sets, then `vp run generate`, and commit both.
import { writeFileSync } from "node:fs";
import { snapshotFile, type Snapshot } from "./sets";

interface SetList {
  data: Array<{ code: string; name: string; released_at?: string }>;
  has_more: boolean;
}

const isSetList = (value: unknown): value is SetList =>
  typeof value === "object" &&
  value !== null &&
  "data" in value &&
  Array.isArray(value.data) &&
  value.data.every(
    (set: unknown) =>
      typeof set === "object" &&
      set !== null &&
      "code" in set &&
      typeof set.code === "string" &&
      "name" in set &&
      typeof set.name === "string"
  ) &&
  "has_more" in value &&
  typeof value.has_more === "boolean";

// Scryfall asks API clients to name themselves and say what they accept. Generic on purpose: nobody's name or address goes in a request.
const response = await fetch("https://api.scryfall.com/sets", {
  headers: { "User-Agent": "mtgkit-keyrune-sync", Accept: "application/json" }
});
if (!response.ok) {
  throw new Error(
    `Scryfall answered ${response.status} ${response.statusText}`
  );
}
const list: unknown = await response.json();
if (!isSetList(list)) throw new Error("Scryfall's answer is not a set list");
// The endpoint returns every set at once; a second page would mean the API changed.
if (list.has_more) {
  throw new Error("Scryfall's set list has more than one page");
}

const snapshot: Snapshot = Object.fromEntries(
  list.data
    .map(
      ({ code, name, released_at }) =>
        [
          code,
          { name, ...(released_at !== undefined && { released_at }) }
        ] as const
    )
    .toSorted(([a], [b]) => (a < b ? -1 : 1))
);
writeFileSync(snapshotFile, `${JSON.stringify(snapshot, null, 2)}\n`);
