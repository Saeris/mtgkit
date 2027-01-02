# The rules of Magic, in Lean

What a legal Magic: The Gathering deck is, stated from the Comprehensive Rules in [Lean 4](https://lean-lang.org), with a checker proved to accept exactly the decks the statements describe, and every statement citing its rule. Its verdicts on 829 decks are a test of [`@mtgkit/formats`](../packages/formats), which has the same rules in TypeScript, written apart from these.

And the start of the game itself: [state-based actions](#state-based-actions), as far as a small state of the game can say them, and [the turn and priority](#the-turn-and-priority) as a state machine, with [combat](#combat) and [lands and spells](#lands-and-spells) in it, in which spells cost nothing and nothing has an ability yet.

Nothing here is published, and nothing in the repository needs Lean: the TypeScript tests read a fixture that is committed. This folder is a Lake project outside the Yarn workspace.

## What is here

| File                                    | What it is                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `Magic/Rules/Pinned.lean`               | Generated. Every rule number of one edition, by chapter and section, with the SHA-256 of the rule's words.                           |
| `Magic/Rules/Edition.lean`, `Cite.lean` | Rule numbers and editions, and how a definition cites a rule.                                                                        |
| `Magic/Deck/Card.lean`                  | A card, as far as the rules of deck construction read one.                                                                           |
| `Magic/Deck/Requirement.lean`           | What a rule is: a statement, a checker, the proof that they agree, and a citation. The theorems that carry it to a whole format.     |
| `Magic/Deck/Constructed.lean`           | Constructed play: size, sideboard, four copies.                                                                                      |
| `Magic/Deck/Commander.lean`             | Commander and its Brawl option: size, commander, partners, one of each, colour identity, basic land types.                           |
| `Magic/Deck/Formats.lean`               | Which of these rules each of the package's twelve formats has.                                                                       |
| `Magic/Oracle.lean`, `Main.lean`        | Reading decks of Scryfall's cards from JSON, and the `verdicts` executable. Not proved.                                              |
| `Magic/Game/State.lean`                 | A game as far as the rules here read one: players, objects in zones, power and toughness, and what changing zones does to an object. |
| `Magic/Game/Actions.lean`               | The state-based actions, each a definition with its rule.                                                                            |
| `Magic/Game/Check.lean`                 | Performing them as one event, and checking again until none applies. The theorems about that.                                        |
| `Magic/Game/Situations.lean`            | Positions with a known outcome, run by Lean's kernel in every build.                                                                 |
| `Magic/Game/Json.lean`, `Settle.lean`   | Positions as JSON, and the `settle` executable. Not proved.                                                                          |
| `Magic/Game/Turn.lean`                  | The turn as a chart: its phases and steps, what the game waits for in each, and which kinds of event answer it, as lists.            |
| `Magic/Game/Combat.lean`                | Declarations of attackers and blockers, the division of damage, and what it does, with the theorems about that.                      |
| `Magic/Game/Spells.lean`                | What can be cast and what it can target, putting it on the stack, and resolving it with what each effect does.                       |
| `Magic/Game/SpellProofs.lean`           | The theorems about that.                                                                                                             |
| `Magic/Game/Play.lean`                  | The machine: a position, an event, and what comes of it, or why it is refused.                                                       |
| `Magic/Game/PlayProofs.lean`            | The theorems about the machine.                                                                                                      |
| `Magic/Game/StackProofs.lean`           | Those about the order of the stack, lands and casting, over everything an event leads to.                                            |
| `Magic/Game/Games.lean`                 | Short games with a known course, run by Lean's kernel in every build.                                                                |
| `Magic/Game/PlayJson.lean`, `Play.lean` | Games as JSON, and the `play` executable. Not proved.                                                                                |
| `Magic/Audit.lean`                      | What a build that passes guarantees: the citations exist, and the axioms are Lean's own.                                             |
| `Cited.lean`                            | The `cited` executable: how many of the rules, by section, this project cites, and which.                                            |
| `scripts/edition.ts`                    | Which edition is pinned: where Wizards has its text, and the SHA-256 of the file.                                                    |
| `scripts/fetch-rules.ts`                | Downloads that text to `.rules`, which git ignores.                                                                                  |
| `scripts/parse.ts`                      | Reads the rules out of that text.                                                                                                    |
| `scripts/compare.ts`                    | Says what another edition changes, and which of it this project cites.                                                               |
| `scripts/rules.ts`                      | Writes `Pinned.lean` from it.                                                                                                        |
| `scripts/fixture.ts`                    | Writes the decks, asks `verdicts` about them, and writes `packages/formats/src/generated/deck-verdicts.json`.                        |
| `scripts/programs.ts`                   | Writes `generated`: what the programs answer and what they refuse, a line to an input, and the chart of the turn.                    |

## Building it

With [elan](https://github.com/leanprover/elan), the version in `lean-toolchain` (4.36.0) is fetched by itself. Without it, unpack that release from [Lean's releases](https://github.com/leanprover/lean4/releases/tag/v4.36.0) anywhere and call its `bin/lake` by its path. There are no dependencies: no Mathlib, only what comes with Lean. From this folder:

```sh
lake build                 # checks every proof, and builds the executables: about a minute
node scripts/fixture.ts    # rewrites the fixture from Lean's verdicts (after lake build)
node scripts/programs.ts   # rewrites the samples of each program's answers (after lake build)
```

Then, from the root of the repository, `vp test run packages/formats` compares the package with it. All the generated files come out byte for byte the same when nothing has changed, so `git diff` after either command shows what did.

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

`fetch-rules.ts` keeps the file only if it is the one pinned. It fails if Wizards no longer gives it, which will happen: an edition does not stay at its address for ever. To move to another edition, take the address of its TXT from the rules page and see first what it changes:

```sh
node scripts/fetch-rules.ts "https://media.wizards.com/…/MagicCompRules ….txt"   # also to .rules, and says its SHA-256
node scripts/compare.ts ".rules/MagicCompRules ….txt"                             # after lake build
```

`compare.ts` lists the numbers of the rules that are added, gone, or have different words, and under each list those that this project cites, which are the ones to read again. It prints no rule's words. One new section moves all that come after it, so most of a long list can be rules that only have another number: for a rule cited here it gives the number its words have in the other edition, when they are there unchanged. Then put the address, the file's name and its SHA-256 in `scripts/edition.ts` and above, and run the three commands.

- A rule cited that is gone stops the build where it is cited: `the edition pinned has no rule 903.5b`. Lake reports the modules it can reach, so mending one can show the next.
- A rule that is still there and says something else does **not** stop the build, and neither does a number that now belongs to another rule. That is what `compare.ts` is for.
- `parse.ts` refuses a file whose numbers have a gap, since a gap is a line it did not read.

### How a citation is checked

A definition carries `@[cites "903.5a"]`, and a rule's citation in a verdict is a value, `cr!"903.5a"`, whose type holds the proof that the edition has the rule. Both are refused on the spot when it does not, and `citations_exist` in `Audit.lean` is the theorem over every `cites` in the project. `cited` prints that same list by section, out of how many rules each has:

```sh
.lake/build/bin/cited
# 223 of the 3183 rules effective 2026-11-06
# 100: 3 of 19: 100.2a 100.4a 100.5
# …
```

A rule on it has a definition here that says something the rule says, and not always all of it; what is left out is below.

The proofs are by `decide +kernel`, in which Lean's kernel looks each number up, going to the section first and then to the rule. Measured on one desktop: 0.6 seconds for 95 citations, and 50 seconds for a list of every rule of the edition, about 16 ms a rule. So it is linear, and comfortable into the hundreds of citations; one that cites thousands would want another way, such as sorting its citations and walking both lists at once, which has not been tried. Plain `decide` is the same check after a second one by the elaborator. `native_decide` was not needed, and was not used because it would have the theorem rest on Lean's compiler as well as its kernel, through an axiom of its own.

## In CI

`.github/workflows/lean.yml` builds this on its own, apart from the rest of CI, when a pull request or a push to `main` changes `lean/`, `packages/formats/src/generated/` or the workflow. It writes the index of the rules, the fixture and the samples again, and fails if any differs from what is committed. When Wizards no longer gives the pinned edition, it warns that the index was not compared, and goes on.

**Do not add it to the required checks of `main`'s ruleset.** A job that runs for some paths only never reports on a pull request that changes none of them, and a required check that never reports blocks the merge.

## What is proved

For every deck, and not only those tested:

- `constructed_iff`, `commander_iff`, `brawl_iff`, `arenaBrawl_iff`: the checker of each kind of format accepts a deck exactly when the statement of its rules holds.
- `mem_broken`: the rules reported as broken are exactly those that do not hold.
- `copiesWithin_literal`, `singleton_literal`: where no card sets a limit of its own, the statement about copies is the rule's own words, that no English name is on more than four cards other than basic lands, or that they all have different names.
- `legalConstructed_basicLand`: adding a basic land to a legal constructed deck leaves it legal (100.2a, 100.5).
- `commander_ignores_sideboard`: what a list keeps in a sideboard changes nothing in Commander (903.5f).
- `citations_exist`: above.

What is proved of state-based actions is [with them](#what-is-proved-of-them), and of the turn [with it](#what-is-proved-of-the-machine).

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
'Magic.Game.mem_applicable' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.questions_eq_nil' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.perform_congr' depends on axioms: [propext, Quot.sound]
'Magic.Game.size_perform_lt' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settle_sound' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settle_complete' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settles_unique' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settles_length' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settles_stable' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settles_legends' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settles_identity' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.legal_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.step_wellPosed' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.begin_wellPosed' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.step_settled' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.advance_everyone' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.run_passes' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.legal_progress' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.answered_once' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.over_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.step_order' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Phase.next_order' depends on axioms: [propext]
'Magic.Game.Position.Follows.successors' depends on axioms: [propext, Quot.sound]
'Magic.Game.Position.control_mem' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.offers_iff' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.attacker_deals' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.blocker_deals' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.unblocked_deals' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.deal_players' does not depend on any axioms
'Magic.Game.deal_marks' depends on axioms: [propext, Quot.sound]
'Magic.Game.exists_division' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.settles_destroyed' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.strike_kills' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Phase.next_attackers' depends on axioms: [propext]
'Magic.Game.admit_targets' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.State.place_stack' depends on axioms: [propext]
'Magic.Game.State.propose_stack' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.State.resolve_missed' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.State.apply_illegal' depends on axioms: [propext]
'Magic.Game.State.resolve_permanent' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.State.resolve_gone' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.offers_listed' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.offers_showing' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.run_passes_resolve' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.resolve_everyone' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.cast_everyone' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.step_stack' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.run_lands' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.step_casting' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.cast_before' depends on axioms: [propext, Classical.choice, Quot.sound]
'Magic.Game.Position.undone_state' depends on axioms: [propext, Classical.choice, Quot.sound]
```

**What is not proved, and cannot be, is that the statements say what the English says.** That is a reading, and the readings that could have gone another way are listed below. Nor is `Oracle.lean` proved, which turns Scryfall's type lines and text into the cards the theorems speak of: it is only tested, by the fixture.

## What is only tested: the package

`scripts/fixture.ts` makes 429 decks that stand on either side of each rule in each format, and 400 random ones from a fixed seed. `packages/formats/src/__tests__/lean.spec.ts` has the package judge them all and compares not only whether each is legal but which rules it breaks. Every card is legal in every format there, since the card pool is not compared.

They agree on 797 and disagree on 32, which are the shapes below in each format they apply to. The spec lists those 32 and expects each to fail, so a run says `32 expected fail`, and a correction to the package fails the spec until the deck is taken off the list. Neither side was changed to agree with the other.

In each disagreement the package is the one this reads as wrong:

| Rule     | The deck                                                                                                                                                                                         | The package                                  | The rules                                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 903.3    | The Great Henge (a legendary artifact), or The Eternity Elevator (a Spacecraft with no power/toughness box), as the commander, in all three formats. Jace, the Mind Sculptor, in Commander only. | Legal: any legendary card can be a commander | Illegal. A commander is a legendary creature, Vehicle, or Spacecraft with a power/toughness box, or, in Brawl, a planeswalker (903.12c), or a card that says it can be one (903.3a). |
| 702.124k | Raised by Giants, a legendary Background, as the only commander, or beside Niv-Mizzet, Parun.                                                                                                    | Legal                                        | Illegal. A Background can be a commander only beside one with "choose a Background".                                                                                                 |
| 702.124a | Two commanders with no partner ability, or with one between them, or with two different ones (Thrasios and Pir), or two Doctor's companions with no Doctor.                                      | Legal: any two can go together               | Illegal. One partner ability has to allow the two of them, and different ones cannot be combined (702.124f).                                                                         |
| 702.124a | The same commander twice.                                                                                                                                                                        | Illegal, for two copies of a card            | Illegal for that, and because the two do not go together. Only the reasons differ.                                                                                                   |
| 903.12e  | Kozilek, Butcher of Truth with twenty Islands, in Brawl or Standard Brawl.                                                                                                                       | Illegal, for colour identity                 | Legal. A commander with no colours lets in any number of basic lands of one basic land type.                                                                                         |

The package's README already says that it does not check whether two commanders go together, the finer points of who can be one, or Brawl's basic lands for a colourless commander, so 903.3, 702.124 and 903.12e are omissions it admits to.

Two more were found by this and have been corrected in the package: it counted a card under two interchangeable names as two cards (201.3b), and took a double-faced card for a commander by a legendary back face (712.6a).

One thing the package says it is unsure of, the rules confirm: a Standard Brawl deck is exactly sixty cards (903.12d).

## Readings of deck construction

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

## What is left out of deck construction

- **The card pool.** Which cards a format takes, bans or restricts is not a rule of construction. That leaves out a restricted card's limit of one.
- **A companion's condition** (702.139a), and a companion beside a Commander or Brawl deck. `verdicts` refuses such a deck and does not judge it by half.
- **A commander named by a sixty-card deck.** The package objects; the rules of constructed play have no such thing to be right or wrong about.
- **Limited, Commander Draft, and supplementary decks** (100.2b, 903.13, 100.2d): the package has none of them.
- **Cards whose commander choices need more than their type line**: a colour chosen before the game (903.4b), or an ability that makes a card a creature everywhere, such as that of Grist, the Hunger Tide, which this takes for a planeswalker and refuses in Commander. There the package, which takes any legendary card, is right and this is wrong; no deck in the fixture has one.
- **The two names of a split card** (709.4a) are kept as the one name Scryfall gives it.
- **Silver-bordered and acorn cards**, which the rules do not cover (100.7), such as Once More with Feeling, which says a deck can have only one.

## State-based actions

`Magic/Game` has a state of the game, the state-based actions that state can express, and the loop of 704.3: all that apply are performed as one event, and then there is another check, until one finds nothing. `settle` runs it on positions from stdin:

```sh
echo '{ "situations": [{ "name": "a captain dies", "keep": [], "state": {
  "players": [{ "id": 1 }, { "id": 2 }],
  "objects": [
    { "id": 1, "name": "Captain", "owner": 1, "types": ["creature"], "power": 2, "toughness": 2, "damage": 2,
      "boosts": [{ "toughness": 1, "reach": "yourOthers" }] },
    { "id": 2, "name": "Bear", "owner": 1, "types": ["creature"], "power": 2, "toughness": 2, "damage": 2 }
  ] } }] }' | .lake/build/bin/settle
# {"edition":"2026-11-06","results":[{"name":"a captain dies",
#   "rounds":[[{"does":"destroy","object":1,"rule":"704.5g"}],[{"does":"destroy","object":2,"rule":"704.5g"}]],
#   "state":{"next":5,"objects":[…],"players":[…]}}]}
```

The fields are those of `Magic/Game/State.lean`, and one left out has the value it has there. The state that comes out can go in again. A field it does not know, or a position that could not be, is an error.

**The state** is players in turn order (life, poison, whether they tried to draw from an empty library) and objects (characteristics, owner and controller, zone, whether it is tapped, whether it came under that control this turn, what it does as a spell and what it targets, counters, damage, what it is attached to). A card in a hand or a library is an object there; the cards of a library are listed with the top one first, and so are the spells on the stack. One continuous effect is in it, the static ability that adds to the power and toughness of other creatures or of the one it is attached to, so that one death can cause another. There are no layers, no abilities on the stack, no replacement effects and no effects that change control or characteristics. A creature is given with both its power and its toughness, though no state-based action reads its power: combat does.

**Choices are given.** `keep` lists the legendary permanents that their controllers keep. Where the legend rule needs a choice and `keep` has none of them, or more than one, `settle` stops at that round and answers with the question, whose choice it is and among which objects, the rounds before it, and the state it is asked in.

### What is proved of them

For every state and all choices of this model, with no other condition but the one the last names:

- `mem_applicable`: the actions a check finds are exactly those that apply.
- `size_perform_lt`, `settles_length`: it ends. Every round makes `State.size` smaller, a number that counts the players still in the game, the objects, and what can be taken from each, and there are no more rounds than that. This is a fact about the actions modelled and the lack of anything that answers them: the whole game has effects that replace an action or forbid it, and for them this would have to be proved again.
- `settle_sound`, `settle_complete`: the program ends in a state exactly when the statement of 704.3 (`Settles`) does, and in the same one. Otherwise it asks for a choice.
- `settles_unique`, `perform_congr`: the state and the choices determine the state at the end. The order in which the actions of a round are listed makes no difference.
- `settles_stable`, `settles_legends`: when it stops, nothing applies to what is left, and unless the game is over no player controls two legendary permanents of one name.
- `settles_identity`: if the identities in the state are all different and below `next`, they are at the end too, and an object that is in another zone afterwards has an identity that none had before (400.7).

`Situations.lean` has what would otherwise be tests, as examples that Lean's kernel checks. The JSON is only run: `generated/settle.jsonl` has what `settle` answers to a few positions and what it refuses, and the workflow fails when that changes and the file does not. It is a sample of the format too.

### Which are modelled

| Rule      | What it is about                                             | Modelled                                                                                                                  |
| --------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| 704.5a    | No life                                                      | Yes                                                                                                                       |
| 704.5b    | Drawing from an empty library                                | Yes                                                                                                                       |
| 704.5c    | Ten poison counters                                          | Yes                                                                                                                       |
| 704.5d    | Tokens off the battlefield                                   | Yes                                                                                                                       |
| 704.5e    | Copies of spells and cards out of their zones                | Yes                                                                                                                       |
| 704.5f    | Toughness 0 or less                                          | Yes                                                                                                                       |
| 704.5g    | Lethal damage                                                | Yes, but for regeneration, which is a replacement effect                                                                  |
| 704.5h    | Damage from deathtouch                                       | Yes, but for regeneration                                                                                                 |
| 704.5i    | No loyalty                                                   | Yes                                                                                                                       |
| 704.5j    | The legend rule                                              | Yes. The choice is given                                                                                                  |
| 704.5k    | The world rule                                               | No: it needs how long each permanent has been a world one                                                                 |
| 704.5m    | Auras attached to nothing, or to what they cannot enchant    | Yes, by card type, permanent or player. Not protection, or an enchant ability that asks for more ("creature you control") |
| 704.5n    | Equipment and Fortifications attached to what they cannot be | Yes, by card type. Not protection, or an ability that limits what can be equipped                                         |
| 704.5p    | Battles, creatures and others that cannot be attached        | Yes                                                                                                                       |
| 704.5q    | +1/+1 and -1/-1 counters                                     | Yes                                                                                                                       |
| 704.5r    | A limit on counters                                          | No: it needs the abilities that set one                                                                                   |
| 704.5s    | Sagas at their last chapter                                  | No: it needs chapter abilities, and which are on the stack                                                                |
| 704.5t    | Finished dungeons                                            | No: there are no dungeons, or abilities on the stack                                                                      |
| 704.5u    | Space sculptor                                               | No: there are no sectors                                                                                                  |
| 704.5v    | Sieges with no defense                                       | No: it needs which abilities are on the stack                                                                             |
| 704.5w    | Other battles with no defense                                | No: it could be said, but waits for the rest of what a battle is                                                          |
| 704.5x, y | Battles without a proper protector                           | No: there are no protectors, and no combat                                                                                |
| 704.5z    | Two Roles of one player                                      | No: it needs timestamps                                                                                                   |
| 704.5aa   | Starting engines                                             | No: there is no speed                                                                                                     |
| 704.6a, b | Life and poison of a team                                    | No: there are no teams                                                                                                    |
| 704.6c    | Combat damage from one commander                             | No: it follows a card through its zones, and an object here does not say which card it is                                 |
| 704.6d    | Returning a commander to the command zone                    | No: the same, and a choice                                                                                                |
| 704.6e    | Schemes                                                      | No: there is no scheme deck, and no abilities on the stack                                                                |
| 704.6f    | Phenomena                                                    | No: there is no planar deck, and no abilities on the stack                                                                |

Of 704.3 itself, putting triggered abilities on the stack between checks is left out. Who gets priority after them is [below](#the-turn-and-priority).

### Readings of state-based actions

- **Players who lose leave at once** (104.5, 800.4a), after the round in which they lose and before the next check. What they own leaves with them, and what else they control is exiled. An effect that gave them control would end instead, but there is none in the state: a permanent that is not its controller's own is taken to have come onto the battlefield that way.
- **When the game is over** (104.2a, 104.4a) there are no more checks, so whatever else would have died does not. It is over when a player has lost and no more than one is left.
- **Indestructible** (702.12b) means that 704.5g and 704.5h do not apply, and not that they apply and do nothing. If they did, the check would be repeated for ever.
- **An Equipment whose creature has left** is unattached by 704.5n at the next check, which is what 301.5c says. 701.3d can be read to say that it is unattached when the creature leaves; then the state at the end is the same and there can be a round less.
- **An Aura that is a creature** is unattached by 704.5p and put into the graveyard by the next check, in the order 303.4d gives, and not by 704.5m in the first.
- **One object under several rules** has all of them in the round. If any puts it into the graveyard, that is where it goes, and what the others would have done to it is lost.
- **The order of a graveyard** is not kept, so its owner's choice of one (404.3) is not asked for.

## The turn and priority

`Position.step` takes a position and an event and is total: it performs the event, with everything the rules then have happen without anyone deciding, up to the next decision; or it refuses, says why, and changes nothing. `play` runs it on games from stdin:

```sh
echo '{ "games": [{ "name": "an empty library", "active": 1, "turn": 2, "phase": { "beginning": "upkeep" },
  "state": { "players": [{ "id": 1 }, { "id": 2 }], "objects": [] },
  "events": [{ "player": 1, "does": "pass" }, { "player": 1, "does": "pass" }, { "player": 2, "does": "pass" }]
}] }' | .lake/build/bin/play
# {"edition":"2026-11-06","results":[{"name":"an empty library","begins":{…},"events":[
#   {"event":{"does":"pass","player":1},"did":[],"stands":{"waits":"priority","player":2,"legal":[…],…}},
#   {"event":{"does":"pass","player":1},"refused":"notPriority"},
#   {"event":{"does":"pass","player":2},"stands":{"waits":"nothing",…},"did":[
#     {"does":"begin","phase":{"beginning":"draw"},"rule":"501.1",…},{"does":"draw","object":null,"rule":"504.1",…},
#     {"does":"perform","rule":"704.3","round":[{"does":"lose","player":1,"rule":"704.5b"}]}]}],"state":{…}}]}
```

`turn` is 1 and `phase` the untap step where they are left out. `legal` is what would be performed: each event, or an offer where there can be too many to list, which is [below](#what-is-offered).

### The chart

What is finite is data, in `Turn.lean`, so that a machine in another language can be held against the same lists. The phases have their steps inside them, and in each the game waits for one of these:

| It waits for | Where                                                                                  | Events it takes                                   |
| ------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `priority`   | Every phase and step but the untap step: in the cleanup step, by 514.3a                | `pass`, `cast`, in a main phase `play`, `concede` |
| `target`     | The same: the player casting a spell chooses its targets, if it has any                | `target`, `concede`                               |
| `pay`        | The same: the player casting a spell pays for it                                       | `pay`, `concede`                                  |
| `keep`       | The same: the legend rule needs a choice before the player would receive priority      | `keep`, `concede`                                 |
| `attack`     | The declare attackers step, if the active player has a creature that can attack        | `attack`, `concede`                               |
| `block`      | The declare blockers step, for each player attacked who has a creature that can block  | `block`, `concede`                                |
| `assign`     | The combat damage step, if an attacker has damage to divide among two or more blockers | `assign`, `concede`                               |
| `discard`    | The cleanup step, with more than seven cards in hand                                   | `discard`, `concede`                              |
| `nothing`    | The game is over                                                                       | none                                              |

That is 49 control states. `controls` lists them, `Control.offers` the kinds of event each takes, and `Phase.successors` what can begin after each phase or step. `casting` is the chart inside the chart, that every spell goes through in whatever phase or step it is cast:

| It waits for | Event    | Then it waits for                                                    |
| ------------ | -------- | -------------------------------------------------------------------- |
| `priority`   | `cast`   | `target`, or `pay` if the spell asks for no target                   |
| `target`     | `target` | `pay`                                                                |
| `pay`        | `pay`    | `priority`, or what a check before it comes to: `keep`, or `nothing` |

`play chart` prints the four, a line to a phase or step and then a line to each step of casting, and `generated/chart.jsonl` is what it prints. The chart does not say who may do it or with what: that depends on the state, and `Position.legal` is the answer. An event is refused as `over`, `notPlaying`, `notPriority`, `notAsked` or `notOffered`.

### What is offered

What a player with priority can play and cast is listed, an event to a card: `cast` only if it can be cast now, by what it is, whose turn and which phase it is and what is on the stack, and only if there is something for each of its targets.

A player with ten creatures that can attack one opponent has 1,024 declarations, and with two opponents 59,049, so `legal` does not list them. It is a list of `Offer`s, and an offer is one event or any of those that fit it:

- **to attack**: each creature that can, with the players it can attack. A declaration fits when no creature is in it twice and each is given one of its own.
- **to block**: each creature that can, with the attackers it can block. The same.
- **to target**: a list for each target the spell asks for, of every permanent and player that can be it. A choice fits when it has one from each list, in order.
- **to assign**: each attacker that has a choice, its damage, and the creatures blocking it. Shares fit when none is for the same two creatures twice, each is for an attacker and one of its blockers, and each attacker's add up to its damage.

`Offer.admits` decides whether an event fits, from the offer and the event alone, so a client needs nothing else of the game to know what it may send. `Position.permits` is whether any offer admits an event. `step` does not ask it: it asks `AttackLegal`, `BlockLegal`, `DivisionLegal` or `TargetsLegal`, which say the rule about the whole declaration or choice, and `legal_iff` is the proof that the two come to the same. One declaration can be written in more than one order, and a share of 0 can be written or left out.

This is enough because nothing here says that a creature cannot or must attack or block, so each creature's part of a declaration is free of the others'. An ability that does say so (508.1c, 508.1d, 509.1b, 509.1c) would be added to the statement about the whole declaration, and the offer would have to carry it too, or `legal_iff` would fail.

### What is proved of the machine

`begin_wellPosed` and `step_wellPosed`: a game begun from a sound state (`State.Ready`: there are players, and no identity is used twice) at any phase or step is over at once or comes only to positions that are `WellPosed`, whatever events are performed. Of every such position, except where it says otherwise:

- `legal_iff`: an event is one that `legal` offers exactly when `step` performs it. This is so of every position at all.
- `legal_progress`: it never sticks. Until the game is over there is a legal event that is not a concession. `answered_once` adds that a legend rule choice that is made is not asked for again, and that no new one comes of it, while the state is the same.
- `over_iff`: the machine is over exactly when the game is.
- `step_settled`: where an event leaves a player with priority, no state-based action applies, **except** when the event was the concession of a player other than the one who had priority or was casting a spell. This is how the rules are and not a gap in the proof: a check is made when a player would receive priority (117.5), and here one goes on having it. What left with the player who conceded may have been what kept a creature alive, and `Games.lean` has that game.
- `advance_everyone`, `resolve_everyone`, `cast_everyone`: after a phase or step begins, after a spell resolves and after one is cast, no state-based action applies when a player has priority, and those who have it or are to receive it are all the players in the game, each once. After a spell resolves the first of them is the active player, and after one is cast the player who cast it, if they are still in the game and no two players have one identity.
- `run_passes`, `run_passes_resolve`: when they pass one after another, from a state in which no state-based action applies, every pass is performed. **If the stack is empty** the next phase or step begins. **If it is not**, the spell on top of it resolves and no phase or step begins.
- `next_order`, `step_order`: what comes next in a turn is later in the order of the rules and all between is skipped; the declare blockers step comes after the declare attackers step when a creature was declared as an attacker, and the end of combat step when none was (`next_attackers`); and whatever an event does, the phases and steps that begin come one right after another in that order, a cleanup step being followed by another one or by the next turn's untap step.
- `control_mem`, `offers_iff`, `Follows.successors`: the chart is true of the machine. Every position is in a listed control state, every legal event is of a kind listed for it (`offers_listed`), and what follows a phase or step is listed after it. Every kind that is listed is legal too, but for playing a land and casting a spell, for which a player may have no card: `offers_showing` is that in each phase and step there is a position where they can.

What is not proved: that a game ends, which it should, since every turn draws a card, every land and spell uses one up, and nothing puts one back; that no two offers are for the same event; and that every listed control state is reached, though `Games.lean` and the samples reach each kind. `Games.lean` has short games that Lean's kernel runs in every build. The JSON is only run, and `generated/play.jsonl` has samples and refusals, kept as those of `settle` are.

### What is left out, and what happens instead

- **Abilities.** Nothing can be activated and nothing triggers. What is left out of spells is [with them](#what-is-left-out-of-spells).
- **A game that begins in the middle of a phase or step.** It begins with one, when the stack is empty (500.2), so `play` refuses a position with a spell on the stack. `settle` takes one.
- **Other turn-based actions**: phasing, day and night, Sagas' lore counters, scheme and attraction rolls, mana emptying. There is nothing in the state for them to act on.
- **Effects that change a turn**: extra or skipped turns, phases and steps, permanents that do not untap, effects that last until the end of the turn, and a maximum hand size other than seven.
- **Before the game**: who begins, opening hands and mulligans. A game begins with the position it is given.
- **Teams**, and concessions or losses that an effect forbids.

### Readings of the turn

- **Passing in succession when a player leaves.** 117.4 asks that all players pass in succession and does not say what becomes of passes made before someone left. Here they no longer count: everyone still in the game has to pass again.
- **A concession is not a check.** The player leaves at once (104.3a, 800.4a). If they had priority, the next player would receive it, and there is a check first. If not, there is none until someone would.
- **The turn of a player who has left** goes on without them (800.4j): the next player in turn order receives priority where they would have. Nobody draws, and nobody discards.
- **Several players asked at once.** The active player's choice is asked first and then the others' in turn order (101.4). A player with two pairs of legends is asked about one and then the other. All are performed as one round after the last answer.
- **Discards** are given a card at a time and performed together when there are enough. Nothing can be taken back.
- **The draw step that is skipped** (103.8a) is that of turn 1 of a game that two players began.
- **"Any state-based actions"** in the cleanup step (514.3a) is asked after damage has worn off, and a legend rule that waits for a choice counts.

## Combat

The active player declares attackers, each attacking an opponent, and they are tapped. Each player attacked declares blockers, in turn order. Then every creature in combat assigns damage equal to its power, all of it is dealt at once, and the next thing that happens is the check for state-based actions before the active player receives priority.

A player is asked only where there is something to choose. One with no creature that can attack or block is not asked for a declaration, and where no attacker has two blockers and power over 0 the damage is assigned without asking. A defending player never divides any, since a creature blocks one attacker.

`generated/play.jsonl` has a combat with a double block, and `Games.lean` has among others an attack that is not blocked, a block in which both die, and a double block with its damage divided three ways.

### What is proved of combat

For every state, all attacks in which no creature is twice, and any division that is legal. Every well-posed position has such attacks, and the machine deals damage by no other division:

- `attacker_deals`: an attacker deals damage equal to its power, however it is divided, and `blocker_deals`: so does a blocker. It is 0 where the power is less than that, where a blocked attacker has no blocker left or a blocker's attacker has gone, and where the player attacked has left the game.
- `unblocked_deals`: an attacker with power that was not blocked deals all of it to the player it attacks, if they are in the game.
- `deal_players`, `deal_marks`: the life a player loses and the damage marked on a creature are the sums of what was assigned to them. The creature is still there.
- `strike_kills`: a creature that has then been dealt lethal damage, and is not indestructible, is gone by the time a player has priority. If the legend rule has a question first, it is still there while the game waits for the answer.
- `exists_division`, `division_none`: there is always a legal division, and only the empty one where nobody is asked.

### What is left out of combat

- **Keywords**: first and double strike, trample, vigilance, haste, defender, flying and other evasion, menace, deathtouch, lifelink, infect, banding. Each is an ability, and there are none. `deathtouched` is still a mark that a position can be given with, and combat damage does not set it.
- **Attacking planeswalkers and battles** (508.1b). Only players are attacked. A creature that is a planeswalker too loses loyalty when it is dealt damage in a block.
- **Costs, requirements and restrictions** (508.1c to 508.1j, 509.1b to 509.1f).
- **Creatures that enter attacking or blocking, or are removed from combat** by anything but leaving the battlefield.
- **A game that begins with attackers declared.** It can begin at the declare attackers step or before it.

### Readings of combat

- **Several opponents.** All of them are defending players and each attacker may attack any, which is the attack multiple players option (802). A free-for-all game uses this or one of two others, by agreement (806.2b). With two players it makes no difference.
- **No damage assignment order.** In this edition an attacker's damage is divided among its blockers as its controller likes, and none has to be given lethal damage before another (510.1c).
- **Removed from combat** (506.4) is not noted anywhere. Here a creature leaves combat only by leaving the battlefield, and then it is a new object with a new identity (400.7), so the identity in the attack is of nothing. The attacks in `play`'s answers are as they were declared, and may name creatures that have gone.
- **A blocked creature stays blocked** when its blockers are gone, and deals no damage (509.1h, 510.1c).
- **A player who is attacked and leaves** is not asked to block, and the creatures attacking them deal no damage (800.4e).
- **Summoning sickness** (302.6) is a mark, `sick`, on a permanent that came under its controller's control since their turn began, and their next turn takes it off. Every permanent has it when it enters the battlefield, whatever it is, since a noncreature can become a creature.

## Lands and spells

A player with priority plays a land or casts a spell from their hand. To cast one is four things in a row (601.2): the card is put on top of the stack, where it is a new object; its targets are chosen; its cost is determined and paid; and it is cast, and the player has priority again. The game waits for the player at the second and the third, and nobody else can do anything until it is done but concede.

**The cost is a step in which nothing is owed.** The machine stops at `pay` and goes on at the event, so that mana can be put there without another chart. There is no mana, and no land gives any.

When all players have passed in succession, the spell on top of the stack resolves, state-based actions are performed, and the active player has priority. What the spell does, if it is an instant or a sorcery, is a list of these:

| Effect    | What it does                                                          | Its target             | Rules                 |
| --------- | --------------------------------------------------------------------- | ---------------------- | --------------------- |
| `damage`  | The spell deals this much damage: life a player loses, or marked      | A creature or a player | 120.3a, 120.3e, 120.8 |
| `destroy` | The creature is put into its owner's graveyard, if not indestructible | A creature             | 701.8a, 702.12b       |
| `draw`    | The spell's controller draws this many cards, one after another       | None                   | 121.1, 121.2, 121.4   |
| `gain`    | The spell's controller gains this much life                           | None                   | 119.3                 |
| `lose`    | The spell's controller loses this much life                           | None                   | 119.3                 |

Any other spell becomes a permanent its controller controls, and an Aura one that is attached to what it targeted.

`Effect` is the type, `Effect.want` is what each targets, and `State.apply` is the interpreter. None of them lasts and none asks anything as it resolves, so a spell resolves in one go. `generated/play.jsonl` has a land, a creature, a spell that is answered and loses one of its two targets, an Aura that loses its only one, and a casting that is undone. `Games.lean` has these and more.

### What is proved of spells

Of every well-posed position, or of every sound state where there is no machine in it:

- `propose_stack`, `step_stack`: what is put on the stack is put on top, and whatever an event leads to, what is on the stack after it is what is left of what was there, in the same order, with the one new spell on top if there is one. With `run_passes_resolve` that is last in, first out. `resolve_gone`: the spell that was to resolve is then nowhere as the object it was.
- `resolve_missed`: a spell with targets, none of them legal any more, changes nothing but its own zone: every player and every other object is what it was. `apply_illegal`: where only some are illegal, the effects that have those do nothing.
- `resolve_permanent`: a permanent spell with a legal target or none becomes a new permanent of its controller's, which as a creature cannot attack yet, and nothing else changes.
- `run_lands`: in whatever events there are in one turn, no more than one land is played.
- `step_casting`: casting goes as its chart has it. So a casting that has begun is not undone by itself. `cast_before`, `undone_state`: one is undone only when another player leaves the game, and the state is then the one in which it began, without that player.
- `step_wellPosed` has it that casting and resolving keep the state sound: no identity is used twice. That no object is in two zones needs no proof, since an object has one zone.

Not proved: that each effect does what its rule says, beyond what is proved of [damage](#what-is-proved-of-combat), since its definition is the statement; and that a spell that is cast resolves in the end.

### What is left out of spells

- **Costs and mana** (601.2f to 601.2h): every spell is free.
- **Everything else that is announced** (601.2b, 601.2d): modes, X, kicker and other additional or alternative costs, and damage that is divided.
- **Any other effect.** In particular none that lasts, none that has a choice as it resolves, and no counterspell: nothing takes a spell off the stack but its resolving and its player leaving.
- **Planeswalkers and battles** cannot be cast. They enter with counters, and there is no number for them in the state. In a hand, they stay there. Neither are they a target for damage, which is to a creature or a player and not to "any target" (115.4).
- **Copies of spells**, and spells cast or lands played from anywhere but the hand or more than one a turn.
- **Protection, hexproof, ward and flash**, which are abilities, as is anything that says when or whether something can be cast, but for the rule about legendary instants and sorceries (205.4e).

### Readings of spells

- **A spell that wants a target for which there is nothing is not offered**, and refused. By the rules its casting can be begun, and then it is undone (601.2c, 734.1), which comes to the same. So it can be undone only if what it wanted goes while its targets are being chosen, and that takes a player who leaves.
- **Undone is as it was**: the card is in hand as the object it was, the player has priority as they had, and there is no check. The identity that the spell had on the stack is free, and the next new object takes it.
- **A player leaves while another casts.** If the targets are still to be chosen, they are asked for anew from what is left. If they are chosen and one has gone, the spell is cast all the same, and looks at its targets when it resolves.
- **All targets are chosen in one event**, and the same permanent or player can be chosen for two of them, since each effect with a target is another instance of the word (115.3).
- **Which targets are legal is decided once**, before the first effect (608.2b). An effect whose target was legal, and which an effect before it in the same spell removed, does nothing.
- **Losing waits for the spell to finish**: a player at 0 life in the middle of a spell, or who has drawn from an empty library, loses at the check after it.
- **A card that is a land and something else** is only ever played as a land (305.9).

## Whose the rules and the cards are

The Comprehensive Rules are property of Wizards of the Coast. Their text is fetched from Wizards for development and is never redistributed by this project: `.rules` is ignored by git, and what is committed is rule numbers, hashes, and statements written for this project. The names in `Situations.lean` are not of cards. The fixture's card facts and card text come from [Scryfall](https://scryfall.com), which the file says itself.

mtgkit is unofficial Fan Content permitted under the [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Nor is it affiliated with Scryfall.
