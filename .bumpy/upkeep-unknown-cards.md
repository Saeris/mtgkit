---
"@mtgkit/decklist-tile": patch
---

`fetchCatalogue` asks for a card that a line names by two names without a set (`2 Fire // Ice`) by its first name, as `fetchCards` already did, since Scryfall's `/cards/collection` finds such a card under its first name and not under both. Before, Scryfall left it out, and the importer kept it as a card known only by its name, where an index of Scryfall's bulk data found it.
