---
"@mtgkit/scrykit": minor
---

`completeQuery` finishes a keyword ability (`kw:fl` as `kw:flying`, `kw:fi` as `kw:"first strike"`) from `search.keywords`, new on the dataset's search reader: the keyword abilities its cards have, the one most cards have first, once the `more` part is given. A type still being typed no longer lets through the cards no deck holds: `t:a`, on the way to `t:artifact`, found every plane, since `plane` has an `a` in it. They are found by a whole word of their type line (`t:plane`, `t:dominaria`) or by `include:extras`, as before.
