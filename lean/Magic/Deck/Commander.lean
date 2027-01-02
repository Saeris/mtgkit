import Magic.Deck.Requirement

/-!
# Commander, and its Brawl option

Brawl uses Commander's rules with modifications, three of which are rules of construction: which cards can be a commander, how many cards a deck has, and the basic lands of a commander with no colours.

Commander games do not use sideboards, so what a list keeps in one is not part of the deck and no rule here reads it (`commander_ignores_sideboard`).
-/

namespace Magic

/-- Commander as it is, or its Brawl option. -/
@[cites "903.1" "903.12a"]
inductive Variant where
  | commander
  | brawl
  deriving DecidableEq, Repr

/-! ## The commander -/

@[cites "702.124k"]
def Card.legendaryBackground (c : Card) : Bool :=
  c.legendary && c.types.contains "Enchantment" && c.subtypes.contains "Background"

/-- A legendary Time Lord Doctor creature card that has no other creature types. -/
@[cites "702.124m" "205.3m"]
def Card.theDoctor (c : Card) : Bool :=
  c.legendary && c.types.contains "Creature" &&
    c.subtypes.contains "Time Lord" && c.subtypes.contains "Doctor" &&
    c.subtypes.all fun t => t == "Time Lord" || t == "Doctor"

/-- The kinds of card a commander must be: a creature, a Vehicle, or a Spacecraft with a power/toughness box. Brawl adds planeswalkers. -/
@[cites "903.3" "903.12c"]
def Card.commanderKind (v : Variant) (c : Card) : Bool :=
  c.types.contains "Creature" || c.subtypes.contains "Vehicle" ||
    (c.subtypes.contains "Spacecraft" && c.sized) ||
    (v == .brawl && c.types.contains "Planeswalker")

/-- Whether the card can be a commander by itself: it is legendary and of the right kind, or it says it can. A legendary Background cannot, whatever else it is. -/
@[cites "903.3" "903.12c" "903.3a" "702.124k"]
def Card.canLead (v : Variant) (c : Card) : Bool :=
  (c.legendary && c.commanderKind v || c.saysCommander) && !c.legendaryBackground

/-- The deck has a commander, and each card designated as one can be: by itself, or as the Background another commander chose. -/
@[cites "903.3" "903.12c" "702.124k"]
def Led (v : Variant) (d : Deck) : Prop :=
  d.commanders ≠ [] ∧ ∀ c ∈ d.commanders, c.canLead v = true ∨
    (c.legendaryBackground = true ∧
      ∃ chooser ∈ d.commanders, .chooseABackground ∈ chooser.partners)

def led (v : Variant) (d : Deck) : Bool :=
  !d.commanders.isEmpty && d.commanders.all fun c => c.canLead v ||
    (c.legendaryBackground &&
      d.commanders.any fun chooser => chooser.partners.contains .chooseABackground)

theorem led_iff (v : Variant) (d : Deck) : led v d = true ↔ Led v d := by
  simp [led, Led]

/-! ## Two commanders -/

/-- Each of them has partner. -/
@[cites "702.124h"]
def BothPartner (a b : Card) : Prop := .partner ∈ a.partners ∧ .partner ∈ b.partners

/-- Each of them has the same "partner—[text]" ability. -/
@[cites "702.124i"]
def SamePartnerText (a b : Card) : Prop :=
  ∃ text, .sharing text ∈ a.partners ∧ .sharing text ∈ b.partners

/-- The card has "partner with" the other's name. -/
@[cites "702.124j" "201.3a"]
def Card.NamesPartner (a b : Card) : Prop :=
  ∃ name, .partnerWith name ∈ a.partners ∧ (name = b.name ∨ name = b.deckName)

/-- One chooses a Background, and the other is a legendary Background enchantment card. -/
@[cites "702.124k"]
def Card.ChoosesBackground (a b : Card) : Prop :=
  .chooseABackground ∈ a.partners ∧ b.legendaryBackground = true

/-- One is a legendary creature card with Doctor's companion, and the other is the Doctor. -/
@[cites "702.124m"]
def Card.AccompaniesDoctor (a b : Card) : Prop :=
  .doctorsCompanion ∈ a.partners ∧ a.legendary = true ∧ "Creature" ∈ a.types ∧ b.theDoctor = true

/-- The two can be a deck's commanders together. Every case is one ability's own requirement, because different partner abilities cannot be combined. -/
@[cites "702.124a" "702.124f"]
def GoTogether (a b : Card) : Prop :=
  (a.legendary = true ∧ b.legendary = true ∧
    (BothPartner a b ∨ SamePartnerText a b ∨ (a.NamesPartner b ∧ b.NamesPartner a))) ∨
  (a.ChoosesBackground b ∨ b.ChoosesBackground a) ∨
  (a.AccompaniesDoctor b ∨ b.AccompaniesDoctor a)

instance (a b : Card) : Decidable (BothPartner a b) := inferInstanceAs (Decidable (_ ∧ _))
instance (a b : Card) : Decidable (a.ChoosesBackground b) := inferInstanceAs (Decidable (_ ∧ _))
instance (a b : Card) : Decidable (a.AccompaniesDoctor b) := inferInstanceAs (Decidable (_ ∧ _))

/-- The words of a "partner—[text]" ability, and nothing for the others. -/
def PartnerAbility.text? : PartnerAbility → Option String
  | .sharing text => some text
  | _ => none

instance (a b : Card) : Decidable (SamePartnerText a b) :=
  decidable_of_iff (∃ ability ∈ a.partners, ability ∈ b.partners ∧ ability.text?.isSome) (by
    constructor
    · rintro ⟨ability, ha, hb, h⟩
      cases ability <;> simp [PartnerAbility.text?] at h
      exact ⟨_, ha, hb⟩
    · rintro ⟨_, ha, hb⟩
      exact ⟨_, ha, hb, rfl⟩)

instance (a b : Card) : Decidable (a.NamesPartner b) :=
  decidable_of_iff (.partnerWith b.name ∈ a.partners ∨ .partnerWith b.deckName ∈ a.partners) (by
    constructor
    · rintro (h | h)
      · exact ⟨_, h, .inl rfl⟩
      · exact ⟨_, h, .inr rfl⟩
    · rintro ⟨_, h, rfl | rfl⟩
      · exact .inl h
      · exact .inr h)

instance (a b : Card) : Decidable (GoTogether a b) := inferInstanceAs (Decidable (_ ∨ _))

/-- One commander, or two that go together, and never more. -/
@[cites "702.124a" "702.124g"]
inductive Teamed : List Card → Prop where
  | none : Teamed []
  | one (a : Card) : Teamed [a]
  | two (a b : Card) : GoTogether a b → Teamed [a, b]

def teamed : List Card → Bool
  | [] | [_] => true
  | [a, b] => decide (GoTogether a b)
  | _ => false

theorem teamed_iff : ∀ cards, teamed cards = true ↔ Teamed cards
  | [] => by simp [teamed, Teamed.none]
  | [a] => by simp [teamed, Teamed.one]
  | [a, b] => by
    simp only [teamed, decide_eq_true_eq]
    exact ⟨.two a b, fun | .two _ _ h => h⟩
  | _ :: _ :: _ :: _ => by
    simp only [teamed, Bool.false_eq_true, false_iff]
    intro h; cases h

/-! ## Colour identity -/

/-- The commander's colour identity: of two commanders, both of theirs. -/
@[cites "903.4" "702.124c"]
def Deck.identity (d : Deck) : List Color := d.commanders.flatMap (·.identity)

/-- Every colour of every card's identity is in the commander's. With no commander there is no identity to be outside of: that the deck has none is another rule's to say. -/
@[cites "903.5c" "903.4f"]
def IdentityWithin (d : Deck) : Prop :=
  d.commanders ≠ [] → ∀ c ∈ d.cards, ∀ k ∈ c.identity, k ∈ d.identity

def identityWithin (d : Deck) : Bool :=
  d.commanders.isEmpty || d.cards.all fun c => c.identity.all d.identity.contains

theorem identityWithin_iff (d : Deck) : identityWithin d = true ↔ IdentityWithin d := by
  simp only [identityWithin, IdentityWithin, Bool.or_eq_true, List.isEmpty_iff, List.all_eq_true,
    List.contains_iff_mem]
  by_cases h : d.commanders = [] <;> simp [h]

/-- Every colour of mana the card's basic land types have it make is in the commander's identity. -/
@[cites "903.5d" "305.6"]
def LandColorsWithin (d : Deck) (c : Card) : Prop := ∀ k ∈ c.landColors, k ∈ d.identity

instance (d : Deck) (c : Card) : Decidable (LandColorsWithin d c) :=
  inferInstanceAs (Decidable (∀ k ∈ c.landColors, _))

@[cites "305.6"]
def basicLandTypes : List String := ["Plains", "Island", "Swamp", "Mountain", "Forest"]

/-- A basic land of the one basic land type a Brawl player with a colourless commander chose. -/
@[cites "903.12e"]
def OfTheChosenType (type : String) (c : Card) : Prop := c.basicLand = true ∧ c.subtypes = [type]

instance (type : String) (c : Card) : Decidable (OfTheChosenType type c) :=
  inferInstanceAs (Decidable (_ ∧ _))

/-- A card with a basic land type is in the deck only if the commander's identity has every colour of mana it could make. In Brawl, a commander with no colours lets in any number of basic lands of one basic land type. -/
@[cites "903.5d" "903.12e"]
def LandsWithin (v : Variant) (d : Deck) : Prop :=
  d.commanders ≠ [] →
    (∀ c ∈ d.cards, LandColorsWithin d c) ∨
    (v = .brawl ∧ d.identity = [] ∧
      ∃ type ∈ basicLandTypes, ∀ c ∈ d.cards, LandColorsWithin d c ∨ OfTheChosenType type c)

def landsWithin (v : Variant) (d : Deck) : Bool :=
  d.commanders.isEmpty || d.cards.all (fun c => decide (LandColorsWithin d c)) ||
    (v == .brawl && d.identity.isEmpty && basicLandTypes.any fun type =>
      d.cards.all fun c => decide (LandColorsWithin d c) || decide (OfTheChosenType type c))

theorem landsWithin_iff (v : Variant) (d : Deck) : landsWithin v d = true ↔ LandsWithin v d := by
  simp only [landsWithin, LandsWithin, Bool.or_eq_true, Bool.and_eq_true, List.isEmpty_iff,
    List.all_eq_true, List.any_eq_true, decide_eq_true_eq, beq_iff_eq, and_assoc]
  by_cases h : d.commanders = [] <;> simp [h]

/-! ## The rules -/

/-- Exactly this many cards, the commander among them. The size is the rule's that is cited. -/
@[cites "903.5a" "903.12d" "702.124b"]
def exactly (size : Nat) (cite : Citation) : Requirement where
  name := "deck size"
  cite
  Holds d := d.cards.length = size
  check d := d.cards.length == size
  check_iff _ := beq_iff_eq

/-- Other than basic lands, each card has a different English name. -/
@[cites "903.5b"]
def singleton : Requirement where
  name := "copies"
  cite := cr!"903.5b"
  Holds d := CopiesWithin 1 d.cards
  check d := copiesWithin 1 d.cards
  check_iff _ := copiesWithin_iff ..

@[cites "903.3" "903.12c"]
def commanded (v : Variant) : Requirement where
  name := "commander"
  cite := match v with
    | .commander => cr!"903.3"
    | .brawl => cr!"903.12c"
  Holds := Led v
  check := led v
  check_iff := led_iff v

@[cites "702.124a"]
def partnered : Requirement where
  name := "commanders together"
  cite := cr!"702.124a"
  Holds d := Teamed d.commanders
  check d := teamed d.commanders
  check_iff _ := teamed_iff _

@[cites "903.5c"]
def coloured : Requirement where
  name := "colour identity"
  cite := cr!"903.5c"
  Holds := IdentityWithin
  check := identityWithin
  check_iff := identityWithin_iff

@[cites "903.5d"]
def landed (v : Variant) : Requirement where
  name := "basic land types"
  cite := cr!"903.5d"
  Holds := LandsWithin v
  check := landsWithin v
  check_iff := landsWithin_iff v

/-- The rules of a deck with a commander, of this variant and size. -/
@[cites "903.5" "903.12a"]
def commanding (v : Variant) (size : Nat) (cite : Citation) : List Requirement :=
  [exactly size cite, commanded v, partnered, singleton, coloured, landed v]

/-- Commander. -/
@[cites "903.5"]
def commander : List Requirement := commanding .commander 100 cr!"903.5a"

/-- The Brawl option as the rules have it, sixty cards. Arena calls it Standard Brawl. -/
@[cites "903.12d"]
def brawl : List Requirement := commanding .brawl 60 cr!"903.12d"

/-- What Arena and Wizards' format page call Brawl: the Brawl option with Commander's hundred cards. The Comprehensive Rules have no such format. It is read here as Brawl without the modification of 903.12d, which leaves 903.5a to say the size. -/
@[cites "903.5a"]
def arenaBrawl : List Requirement := commanding .brawl 100 cr!"903.5a"

/-- The rules of a deck with a commander, in one statement. -/
@[cites "903.5" "903.3" "702.124a"]
def LegalCommanding (v : Variant) (size : Nat) (d : Deck) : Prop :=
  d.cards.length = size ∧ Led v d ∧ Teamed d.commanders ∧ CopiesWithin 1 d.cards ∧
    IdentityWithin d ∧ LandsWithin v d

/-- The program accepts exactly the decks that statement describes, whatever the variant and the size. -/
theorem commanding_iff (v : Variant) (size : Nat) (cite : Citation) (d : Deck) :
    legal (commanding v size cite) d = true ↔ LegalCommanding v size d := by
  simp [legal_iff, Legal, commanding, LegalCommanding, exactly, commanded, partnered, singleton,
    coloured, landed]

theorem commander_iff (d : Deck) : legal commander d = true ↔ LegalCommanding .commander 100 d :=
  commanding_iff ..

theorem brawl_iff (d : Deck) : legal brawl d = true ↔ LegalCommanding .brawl 60 d :=
  commanding_iff ..

theorem arenaBrawl_iff (d : Deck) : legal arenaBrawl d = true ↔ LegalCommanding .brawl 100 d :=
  commanding_iff ..

/-- "Each card in a Commander deck must have a different English name": where no card speaks for itself, the statement says the names of all but the basic lands are distinct. -/
@[cites "903.5b"]
theorem singleton_literal (cards : List Card) (silent : ∀ c ∈ cards, c.ownLimit = none) :
    CopiesWithin 1 cards ↔ ((limited cards).map Card.deckName).Nodup := by
  rw [copiesWithin_literal 1 cards silent, List.nodup_iff_count]

/-- Commander games do not use sideboards: what a list keeps in one changes nothing. -/
@[cites "903.5f"]
theorem commander_ignores_sideboard (v : Variant) (size : Nat) (cite : Citation) (d : Deck)
    (sideboard : List Card) :
    broken (commanding v size cite) { d with sideboard } = broken (commanding v size cite) d := rfl

end Magic
