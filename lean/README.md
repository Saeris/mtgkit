# The rules of deck construction, in Lean

What a legal Magic: The Gathering deck is, stated from the Comprehensive Rules in [Lean 4](https://lean-lang.org), with a checker proved to accept exactly the decks the statements describe, and every statement citing its rule. Its verdicts on 829 decks are a test of [`@mtgkit/formats`](../packages/formats), which has the same rules in TypeScript, written apart from these.

Nothing here is published, and nothing in the repository needs Lean: the TypeScript tests read a fixture that is committed. This folder is a Lake project outside the Yarn workspace.

## What is here

| File                                    | What it is                                                                                                                       |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `Magic/Rules/Pinned.lean`               | Generated. Every rule number of one edition, by chapter and section, with the SHA-256 of the rule's words.                       |
| `Magic/Rules/Edition.lean`, `Cite.lean` | Rule numbers and editions, and how a definition cites a rule.                                                                    |
| `Magic/Deck/Card.lean`                  | A card, as far as the rules of deck construction read one.                                                                       |
| `Magic/Deck/Requirement.lean`           | What a rule is: a statement, a checker, the proof that they agree, and a citation. The theorems that carry it to a whole format. |
| `Magic/Deck/Constructed.lean`           | Constructed play: size, sideboard, four copies.                                                                                  |
| `Magic/Deck/Commander.lean`             | Commander and its Brawl option: size, commander, partners, one of each, colour identity, basic land types.                       |
| `Magic/Deck/Formats.lean`               | Which of these rules each of the package's twelve formats has.                                                                   |
| `Magic/Oracle.lean`, `Main.lean`        | Reading decks of Scryfall's cards from JSON, and the `verdicts` executable. Not proved.                                          |
| `Magic/Audit.lean`                      | What a build that passes guarantees: the citations exist, and the axioms are Lean's own.                                         |
| `scripts/edition.ts`                    | Which edition is pinned: where Wizards has its text, and the SHA-256 of the file.                                                |
| `scripts/fetch-rules.ts`                | Downloads that text to `.rules`, which git ignores.                                                                              |
| `scripts/rules.ts`                      | Writes `Pinned.lean` from it.                                                                                                    |
| `scripts/fixture.ts`                    | Writes the decks, asks `verdicts` about them, and writes `packages/formats/src/generated/deck-verdicts.json`.                    |

## Building it

With [elan](https://github.com/leanprover/elan), the version in `lean-toolchain` (4.36.0) is fetched by itself. Without it, unpack that release from [Lean's releases](https://github.com/leanprover/lean4/releases/tag/v4.36.0) anywhere and call its `bin/lake` by its path. There are no dependencies: no Mathlib, only what comes with Lean. From this folder:

```sh
lake build                 # checks every proof, and builds the executable: about half a minute
node scripts/fixture.ts    # rewrites the fixture from Lean's verdicts (after lake build)
```

Then, from the root of the repository, `vp test run packages/formats` compares the package with it. Both generated files come out byte for byte the same when nothing has changed, so `git diff` after either command shows what did.

`verdicts` reads `{ "cards": […], "decks": […] }` on stdin, the shape of the fixture, and answers for each deck with what it breaks:

```sh
.lake/build/bin/verdicts < decks.json
# {"edition":"2026-11-06","verdicts":[{"broken":[{"asks":"deck size","rule":"100.2a"}],"legal":false,"name":"…"}]}
```

## The edition, and moving to the next

The edition pinned is the one **effective 6 November 2026**, `MagicCompRules 20261106.txt`, the newest on Wizards' [rules page](https://magic.wizards.com/en/rules) on 2 January 2027: 3,183 rules in 147 sections. The SHA-256 of the file is `524f5195a1e5f54bb13c735edf399ac717a4458e2713f398d1a3e6877186b829`.

The rules' text is Wizards of the Coast's and is not in the repository: `Pinned.lean` has numbers and hashes only. Nothing but writing that file again needs the text, and then it is downloaded from Wizards:

```sh
node scripts/fetch-rules.ts    # to .rules, with a notice of whose it is
node scripts/rules.ts          # writes Magic/Rules/Pinned.lean
lake build
```

`fetch-rules.ts` keeps the file only if it is the one pinned. It fails if Wizards no longer gives it, which will happen: an edition does not stay at its address for ever. To move to another edition, take the address of its TXT from the rules page, put that, the file's name and its SHA-256 in `scripts/edition.ts` and above, and run the same three commands.

- A rule cited that is gone stops the build where it is cited: `the edition pinned has no rule 903.5b`. Lake reports the modules it can reach, so mending one can show the next.
- A rule that is still there and says something else does **not** stop the build, and neither does a number that now belongs to another rule. Its hash changes, one rule to a line, so `git diff Magic/Rules/Pinned.lean` lists those to read again. Compare it with the rules this project cites (`git grep -n cites`).
- `rules.ts` refuses a file whose numbers have a gap, since a gap is a line it did not read.

### How a citation is checked

A definition carries `@[cites "903.5a"]`, and a rule's citation in a verdict is a value, `cr!"903.5a"`, whose type holds the proof that the edition has the rule. Both are refused on the spot when it does not, and `citations_exist` in `Audit.lean` is the theorem over every `cites` in the project: 95 of them today, to 42 rules.

The proofs are by `decide +kernel`, in which Lean's kernel looks each number up, going to the section first and then to the rule. Measured on one desktop: 0.6 seconds for today's 95, and 50 seconds for a list of every rule of the edition, about 16 ms a rule. So it is linear, and comfortable into the hundreds of citations; one that cites thousands would want another way, such as sorting its citations and walking both lists at once, which has not been tried. Plain `decide` is the same check after a second one by the elaborator. `native_decide` was not needed, and was not used because it would have the theorem rest on Lean's compiler as well as its kernel, through an axiom of its own.

## In CI

`.github/workflows/lean.yml` builds this on its own, apart from the rest of CI, when a pull request or a push to `main` changes `lean/`, `packages/formats/src/generated/` or the workflow. It writes the index of the rules and the fixture again, and fails if either differs from what is committed. When Wizards no longer gives the pinned edition, it warns that the index was not compared, and goes on.

**Do not add it to the required checks of `main`'s ruleset.** A job that runs for some paths only never reports on a pull request that changes none of them, and a required check that never reports blocks the merge.

## What is proved

For every deck, and not only those tested:

- `constructed_iff`, `commander_iff`, `brawl_iff`, `arenaBrawl_iff`: the checker of each kind of format accepts a deck exactly when the statement of its rules holds.
- `mem_broken`: the rules reported as broken are exactly those that do not hold.
- `copiesWithin_literal`, `singleton_literal`: where no card sets a limit of its own, the statement about copies is the rule's own words, that no English name is on more than four cards other than basic lands, or that they all have different names.
- `legalConstructed_basicLand`: adding a basic land to a legal constructed deck leaves it legal (100.2a, 100.5).
- `commander_ignores_sideboard`: what a list keeps in a sideboard changes nothing in Commander (903.5f).
- `citations_exist`: above.

There is no `sorry`, and no axiom but Lean's standard ones. `Audit.lean` has Lean print them and fails the build if the answer ever differs from this:

```
'Magic.citations_exist' does not depend on any axioms
'Magic.mem_broken' depends on axioms: [propext]
'Magic.legal_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.constructed_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.commander_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.brawl_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.arenaBrawl_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.copiesWithin_literal' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.singleton_literal' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.legalConstructed_basicLand' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.commander_ignores_sideboard' depends on axioms: [propext, Classical.choice, Quot.sound]
```

**What is not proved, and cannot be, is that the statements say what the English says.** That is a reading, and the readings that could have gone another way are listed below. Nor is `Oracle.lean` proved, which turns Scryfall's type lines and text into the cards the theorems speak of: it is only tested, by the fixture.

## What is only tested: the package

`scripts/fixture.ts` makes 429 decks that stand on either side of each rule in each format, and 400 random ones from a fixed seed. `packages/formats/src/__tests__/lean.spec.ts` has the package judge them all and compares not only whether each is legal but which rules it breaks. Every card is legal in every format there, since the card pool is not compared.

They agree on 782 and disagree on 47, which are the shapes below in each format they apply to. The spec lists those 47 and expects each to fail, so a run says `47 expected fail`, and a correction to the package fails the spec until the deck is taken off the list. Neither side was changed to agree with the other.

In each disagreement the package is the one this reads as wrong:

| Rule     | The deck                                                                                                                                                                                         | The package                                  | The rules                                                                                                                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 201.3b   | Three Greymond, Avacyn's Stalwart and two Rick, Steadfast Leader, in any sixty-card format. One of each, in Commander or Brawl.                                                                  | Legal                                        | Illegal. The names are interchangeable, so for deck construction they are one name. Scryfall gives both the same `name` and the second a `printed_name`; `check` counts by the entry's name and not the card's. A caller that gives Scryfall's name for every entry, as Upkeep does, is not affected. |
| 903.3    | The Great Henge (a legendary artifact), or The Eternity Elevator (a Spacecraft with no power/toughness box), as the commander, in all three formats. Jace, the Mind Sculptor, in Commander only. | Legal: any legendary card can be a commander | Illegal. A commander is a legendary creature, Vehicle, or Spacecraft with a power/toughness box, or, in Brawl, a planeswalker (903.12c), or a card that says it can be one (903.3a).                                                                                                                  |
| 712.6a   | Invasion of Fiora // Marchesa, Resolute Monarch as the commander.                                                                                                                                | Legal: "Legendary" is on its type line       | Illegal. Outside the battlefield and the stack a double-faced card has only its front face's characteristics, and its front is a battle that is not legendary.                                                                                                                                        |
| 702.124k | Raised by Giants, a legendary Background, as the only commander, or beside Niv-Mizzet, Parun.                                                                                                    | Legal                                        | Illegal. A Background can be a commander only beside one with "choose a Background".                                                                                                                                                                                                                  |
| 702.124a | Two commanders with no partner ability, or with one between them, or with two different ones (Thrasios and Pir), or two Doctor's companions with no Doctor.                                      | Legal: any two can go together               | Illegal. One partner ability has to allow the two of them, and different ones cannot be combined (702.124f).                                                                                                                                                                                          |
| 702.124a | The same commander twice.                                                                                                                                                                        | Illegal, for two copies of a card            | Illegal for that, and because the two do not go together. Only the reasons differ.                                                                                                                                                                                                                    |
| 903.12e  | Kozilek, Butcher of Truth with twenty Islands, in Brawl or Standard Brawl.                                                                                                                       | Illegal, for colour identity                 | Legal. A commander with no colours lets in any number of basic lands of one basic land type.                                                                                                                                                                                                          |

The package's README already says that it does not check whether two commanders go together, the finer points of who can be one, or Brawl's basic lands for a colourless commander, so 903.3, 702.124 and 903.12e are omissions it admits to. 201.3b and 712.6a are in neither that list nor its tests.

One thing the package says it is unsure of, the rules confirm: a Standard Brawl deck is exactly sixty cards (903.12d).

## Readings

Where the rules, or how they meet a decklist, could be read another way, this is what was chosen.

- **A card's own limit** ("A deck can have any number of cards named …") goes before the format's in Commander and Brawl as it does in constructed play, by 101.1 and 113.6n. It counts the copies in the deck and its sideboard together, as the four-card limit does.
- **Arena's Brawl.** The rules know one Brawl, of sixty cards, which Arena calls Standard Brawl. The hundred-card format Wizards' [format page](https://magic.wizards.com/en/formats/brawl) calls Brawl is not in them. It is read as the Brawl option without 903.12d, so that 903.5a gives the size. That page names only creatures and planeswalkers as commanders and says nothing of Vehicles, Spacecraft or a colourless commander's lands; 903.12c and 903.12e are taken to apply.
- **Two commanders must each be able to be one.** 702.124h to 702.124j say "two legendary cards". 903.3's kinds of card are taken to hold for each of them still, and the partner ability to change only how many there are. The Background is the exception 702.124k makes.
- **With no commander,** nothing is reported as outside its colours: 903.4f calls that identity undefined. The deck is illegal all the same, by 903.3.
- **The colour of mana a card "could produce"** (903.5d) is read from its basic land types, by 305.6, and not from its other abilities, whose symbols are already in its colour identity.
- **A basic land's colour identity** is none (903.4: no symbol is in its text), though Scryfall gives an Island blue. `Oracle.lean` takes Scryfall's colour off basic lands, and 903.5d keeps them out of decks instead; otherwise 903.12e, which is an exception to 903.5d alone, could never let one in. A land such as Tundra keeps Scryfall's colours, so it is reported under 903.5c as well as 903.5d. The package has one problem for the two, and the spec compares them as one.
- **"One basic land type of their choice"** (903.12e) counts snow-covered basics of that type.
- **A companion** in constructed play is counted among the fifteen of the sideboard. The rules say only that it is outside the game, as a sideboard is (400.11a); that it comes from the sideboard is the tournament rules'.
- **A sideboard listed beside a Commander deck** is ignored and is not a fault, since 903.5f says only that the games do not use one.

## What is left out

- **The card pool.** Which cards a format takes, bans or restricts is not a rule of construction. That leaves out a restricted card's limit of one.
- **A companion's condition** (702.139a), and a companion beside a Commander or Brawl deck. `verdicts` refuses such a deck and does not judge it by half.
- **A commander named by a sixty-card deck.** The package objects; the rules of constructed play have no such thing to be right or wrong about.
- **Limited, Commander Draft, and supplementary decks** (100.2b, 903.13, 100.2d): the package has none of them.
- **Cards whose commander choices need more than their type line**: a colour chosen before the game (903.4b), or an ability that makes a card a creature everywhere, such as that of Grist, the Hunger Tide, which this takes for a planeswalker and refuses in Commander. There the package, which takes any legendary card, is right and this is wrong; no deck in the fixture has one.
- **The two names of a split card** (709.4a) are kept as the one name Scryfall gives it.
- **Silver-bordered and acorn cards**, which the rules do not cover (100.7), such as Once More with Feeling, which says a deck can have only one.

## Whose the rules and the cards are

The Comprehensive Rules are property of Wizards of the Coast. Their text is fetched from Wizards for development and is never redistributed by this project: `.rules` is ignored by git, and what is committed is rule numbers, hashes, and statements written for this project. The fixture's card facts and card text come from [Scryfall](https://scryfall.com), which the file says itself.

mtgkit is unofficial Fan Content permitted under the [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Nor is it affiliated with Scryfall.
