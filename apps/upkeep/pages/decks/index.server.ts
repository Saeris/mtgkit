import { defineHandler, defineHead, type InferProps } from "void";
import { everyone } from "../../durable-objects/account.ts";
import { shown } from "./_everyone";

export const head = defineHead(() => ({ title: "Public decks" }));

export type Props = InferProps<typeof loader>;

// Everyone's decks, for anyone: a deck record is public, so nobody signs in to see the list of them, as nobody does to see one (pages/at/[repo]/[rkey].server.ts). It is the list as it was last read (src/listing.ts), which no visit waits on.
export const loader = defineHandler(async () => ({
  decks: (await everyone.decks()).map(shown)
}));
