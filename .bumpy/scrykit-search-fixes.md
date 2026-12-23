---
"@mtgkit/scrykit": patch
---

The dataset's search no longer spells again a word that some card's name has when the search found nothing for another reason (`bolt` among blue cards was answered as `jolt`), reads `mv!=even` as odd and says that `mv>even` asks nothing, does not take the terms after an unclosed `o:/` for a regular expression, does not offer `c:mardu` for `c:m`, and reads a search no further than 1,000 characters, where thousands of brackets overflowed the stack.
