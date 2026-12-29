---
"@mtgkit/lexicons": minor
---

A new entry, `@mtgkit/lexicons/mocks`, makes records up for tests from the schemas with Valimock: `mocks(seed)` gives makers for a deck, a version, a slot, the two card references and the two record references, each of which takes the fields a test is about and makes up the rest as the schema allows. `valimock` and `@faker-js/faker` are optional peers, needed only by that entry. The schemas are now written with `@saeris/valicon` 0.8, and the generated Lexicon documents are unchanged.
