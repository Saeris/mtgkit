---
"@mtgkit/scrykit": minor
---

The dataset's search reads colours by the names they go by together after `c:`, `id:` and `produces:`: the guilds, shards, wedges and colleges (`id:esper`, `c:boros`), and four colours by what they are without (`id:chaos`), and `completeQuery` finishes them (`id:es` as `id:esper`). It reads `mv:even` and `mv:odd`, `is:companion` and `is:party`, and says a regular expression (`o:/draw/`) is not read, where it searched for it as words and found nothing.
