import Magic.Deck.Card

/-!
# What a rule of deck construction is

A rule asks something of a deck. Here it is a statement (`Holds`, which says what the rule says), a program (`check`, which answers for a deck), the proof that they agree on every deck, and the rule's citation. A format is a list of these. Legality is stated by the statements and decided by the programs, and the theorems below carry the proof from each rule to the whole format, and to the list of what a deck breaks.
-/

namespace Magic

/-- A deck by its parts. A format with a commander counts the commanders among the deck's cards, and keeps them here apart from the rest. -/
structure Deck where
  commanders : List Card := []
  main : List Card := []
  sideboard : List Card := []

/-- The deck's cards, its commanders among them, and not its sideboard. -/
@[cites "903.5a" "702.124b"]
def Deck.cards (d : Deck) : List Card := d.commanders ++ d.main

structure Requirement where
  /-- What is asked, in a few words, for a verdict to say: one rule can ask several things. -/
  name : String
  cite : Citation
  Holds : Deck → Prop
  check : Deck → Bool
  check_iff : ∀ d, check d = true ↔ Holds d

/-- A deck is legal by a format's rules when every one of them holds. -/
def Legal (rules : List Requirement) (d : Deck) : Prop := ∀ r ∈ rules, r.Holds d

/-- The rules a deck breaks, in the format's order. -/
def broken (rules : List Requirement) (d : Deck) : List Requirement :=
  rules.filter fun r => !r.check d

/-- Whether the deck is legal: the program. -/
def legal (rules : List Requirement) (d : Deck) : Bool := (broken rules d).isEmpty

/-- What is reported as broken is exactly what does not hold. -/
theorem mem_broken {rules : List Requirement} {d : Deck} {r : Requirement} :
    r ∈ broken rules d ↔ r ∈ rules ∧ ¬ r.Holds d := by
  simp [broken, ← r.check_iff]

/-- The program accepts exactly the decks the rules describe. -/
theorem legal_iff (rules : List Requirement) (d : Deck) :
    legal rules d = true ↔ Legal rules d := by
  simp [legal, broken, Legal, List.filter_eq_nil_iff, ← Requirement.check_iff]

/-! ## How many of a card

The limit on copies is asked by every format, four in one and one in another. -/

/-- The cards a limit on copies speaks of: all but basic lands. -/
@[cites "100.2a" "903.5b"]
def limited (cards : List Card) : List Card := cards.filter fun c => !c.basicLand

/-- How many of `cards`, basic lands aside, have the card's English name. -/
@[cites "100.2a" "201.3b"]
def copies (cards : List Card) (c : Card) : Nat :=
  ((limited cards).map Card.deckName).count c.deckName

/-- No more than `usual` of any card with a particular English name other than basic lands, unless the card itself says otherwise. -/
@[cites "100.2a" "903.5b" "101.1"]
def CopiesWithin (usual : Nat) (cards : List Card) : Prop :=
  ∀ c ∈ cards, c.basicLand = false → c.Allows usual (copies cards c)

def copiesWithin (usual : Nat) (cards : List Card) : Bool :=
  cards.all fun c => c.basicLand || decide (c.Allows usual (copies cards c))

theorem copiesWithin_iff (usual : Nat) (cards : List Card) :
    copiesWithin usual cards = true ↔ CopiesWithin usual cards := by
  simp only [copiesWithin, CopiesWithin, List.all_eq_true, Bool.or_eq_true, decide_eq_true_eq]
  refine forall_congr' fun c => forall_congr' fun _ => ?_
  cases c.basicLand <;> simp

/-- The statement is the rule's own words where no card speaks for itself: no English name is on more than `usual` of the cards that are not basic lands. -/
theorem copiesWithin_literal (usual : Nat) (cards : List Card)
    (silent : ∀ c ∈ cards, c.ownLimit = none) :
    CopiesWithin usual cards ↔
      ∀ name, ((limited cards).map Card.deckName).count name ≤ usual := by
  constructor
  · intro h name
    by_cases hn : name ∈ (limited cards).map Card.deckName
    · obtain ⟨c, hc, rfl⟩ := List.mem_map.mp hn
      obtain ⟨hc, hb⟩ := List.mem_filter.mp hc
      have := h c hc (by simpa using hb)
      simpa [Card.Allows, copies, silent c hc] using this
    · simp [List.count_eq_zero_of_not_mem hn]
  · intro h c hc _
    simpa [Card.Allows, copies, silent c hc] using h c.deckName

end Magic
