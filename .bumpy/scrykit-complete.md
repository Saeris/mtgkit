---
"@mtgkit/scrykit": minor
---

The dataset's search finishes a term being typed: `completeQuery(text, search)` answers how the last term of a search could go on, the likeliest first, each as the whole search with the term finished, the term, and what it asks in words. A keyword whose value is one of a list is offered the values that begin as its value does (`t:cre` is `t:creature`, `f:` the formats the file has), and a word typed by itself that is, or begins, such a value is offered as that term (`modern` is `f:modern`). A card search has `types`, the words of its cards' type lines with the one most cards have first, which is what a type is finished from.
