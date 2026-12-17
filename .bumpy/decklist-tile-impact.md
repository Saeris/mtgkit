---
"@mtgkit/decklist-tile": minor
---

Where only some of a deck's cards can be named, the ones likely to matter most to it are named first. `byImpact(rows, { commander })`, from `@mtgkit/decklist-tile/view`, orders rows by copies played, then legendary before not, then, in a deck a commander leads (`ledByCommander(view)`), the card Commander decks on EDHREC play most, and otherwise the rarer printing, then the higher mana value, keeping the list's order among cards alike. `keyCards` names a deck's commanders and then its spells in that order, and a deck without a commander takes its cover from the first of them. Each `Row` says whether its card is legendary (`legendary`), its printing's rarity (`rarity`) and its EDHREC rank (`edhrecRank`), the last two from the card index where it has them.
