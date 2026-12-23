---
"@mtgkit/scrykit": patch
---

`mendQuery` and `respell` leave alone a value the search reads as it is written, however near a word of its keyword's list it is. `c:colourless` was written again as `c:colorless`, though both are read; `t:zard`, which is part of wizard and lizard and finds both, as one of them; and a set's code after `in:` as `paper` or `arena` where it was a letter from one. Colours, identities and what a card makes are left where their letters or name are read, a type where it is part of a type, and `in:` always.
