---
"@mtgkit/scrykit": minor
---

A value with a slip in it is put right as a card's name is. `completeQuery` offers the value a misspelt one is a slip from, where it is none of its keyword's list and begins none of it: `t:creatrue` is offered `t:creature`, `is:fetchlnad` `is:fetchland`, `f:modren` `f:modern`. `mendQuery(text, search)` is new: a search with every such value written as the nearest of its list, wherever in the search it is, and `search.respell` uses it, so that `t:gobiln c:r`, which finds nothing, is answered as `t:goblin c:r`. An `is:` or `not:` the dataset's search does not read is answered with the kinds it begins, however many, or those it is near (`is:fetchlnad` "is near to: fetchland"), and otherwise with one short sentence in place of the list of every kind there is.
