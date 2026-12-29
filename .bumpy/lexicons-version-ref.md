---
"@mtgkit/lexicons": minor
---

A deck and its versions name one another by record key and CID, with a new `versionRef` (`dev.mtgkit.test.defs#versionRef`), and no longer by address: a deck's `head` and a version's `parents` are version references, where they were strong references. None of a deck's own records then says where it is, so a deck is the same records, with the same CIDs, in a repository or in a space, and can be moved between them with its history. What a deck was copied from is said by the deck's `forkedFrom` alone, which is still a strong reference, and a fork's first version has no parents. Breaking, under the test namespace: records written to the earlier shape are not valid against this one.
