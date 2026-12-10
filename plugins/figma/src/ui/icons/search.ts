/**
 * Search over both families with the docs site's own search (`@mtgkit/icon-search`: its tokenizer, card notation, MiniSearch options and documents, and its AND-then-OR search), so a query finds the same icons in both places, `{W/U}` and `{T}` included. The index is built when the UI starts, from the cores' metadata already in the bundle (about 1,000 short documents, a few milliseconds), so nothing is fetched.
 *
 * Plugin-specific: results are re-sorted so an exact code (`leg`, `{W}`), then an exact alias, comes first, ahead of the shared score, because inserting the top result with Enter is the plugin's fastest path.
 */

import { sets } from "@mtgkit/keyrune";
import {
  iconDocuments,
  indexOptions,
  runSearch,
  type SearchDoc,
  tokenize
} from "@mtgkit/icon-search";
import { symbols } from "@mtgkit/mana";
import MiniSearch from "minisearch";
import type { Entry } from "./catalog.js";

export const createSearch = (
  entries: readonly Entry[]
): ((query: string, filter?: (entry: Entry) => boolean) => Entry[]) => {
  const index = new MiniSearch<SearchDoc>(indexOptions);
  index.addAll([
    ...iconDocuments("keyrune", sets),
    ...iconDocuments("mana", symbols)
  ]);
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const entryOf = (id: unknown): Entry | undefined => byId.get(String(id));

  return (query, filter) => {
    const terms = tokenize(query);
    if (terms.length === 0) return [...entries];
    // A single term is a code as the cores write it: `{W/U}` → `wu`.
    const code = terms.length === 1 ? terms[0] : undefined;
    const rank = (entry: Entry): number =>
      entry.code === code ? 0 : code && entry.aliases.includes(code) ? 1 : 2;
    // Filtering inside the search keeps its OR fallback for what the grid will show.
    const shown = filter
      ? (hit: { id: unknown }): boolean => {
          const entry = entryOf(hit.id);
          return entry !== undefined && filter(entry);
        }
      : undefined;
    return runSearch(index, query, shown)
      .flatMap((hit) => {
        const entry = entryOf(hit.id);
        return entry ? [{ entry, score: hit.score }] : [];
      })
      .toSorted((a, b) => rank(a.entry) - rank(b.entry) || b.score - a.score)
      .map(({ entry }) => entry);
  };
};
