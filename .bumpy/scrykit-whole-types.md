---
"@mtgkit/scrykit": minor
---

The dataset's search reads `t=` as whole words of a type line, where `t:` is its letters: `t=orc` finds the Orcs and `t:orc` every sorcery too. `=` after `t` was read as `:` before. `is:bounceland` (and `is:karoo`) finds the five lands the cycle is named for and Arid Archway, and `is:creatureland` the lands that become creatures in other words than "it's still a land".
