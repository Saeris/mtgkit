import Magic.Rules.Cite

/-!
# A card, as far as building a deck with it goes

Only what the rules of deck construction turn on. What a card is comes from its Oracle text and type line, which `Magic/Oracle.lean` reads; nothing here depends on how.
-/

namespace Magic

/-- The five colours. Colourless is not one of them. -/
@[cites "105.1"]
inductive Color where
  | white | blue | black | red | green
  deriving DecidableEq, Repr

/-- A card's own say in how many of it a deck can have, which overrides the format's: "A deck can have any number of cards named Relentless Rats", "A deck can have up to seven cards named Seven Dwarves". -/
@[cites "101.1" "113.6n"]
inductive OwnLimit where
  | any
  | upTo (most : Nat)
  deriving DecidableEq, Repr

/-- The abilities that let a deck have two commanders. -/
@[cites "702.124a"]
inductive PartnerAbility where
  | partner
  /-- "Partner—[text]", such as "Partner—Friends forever". -/
  | sharing (text : String)
  | partnerWith (name : String)
  | chooseABackground
  | doctorsCompanion
  deriving DecidableEq, Repr

structure Card where
  name : String
  /-- The name that stands for every printing of the card, where this one has another that is interchangeable with it. -/
  interchangeable : Option String := none
  supertypes : List String := []
  types : List String := []
  subtypes : List String := []
  /-- Whether it has a power/toughness box. -/
  sized : Bool := false
  identity : List Color := []
  ownLimit : Option OwnLimit := none
  /-- Whether it says it can be your commander. -/
  saysCommander : Bool := false
  partners : List PartnerAbility := []
  deriving DecidableEq, Repr

namespace Card

/-- The name a card goes by where decks are built: cards with interchangeable names have the same one. -/
@[cites "201.3b"]
def deckName (c : Card) : String := c.interchangeable.getD c.name

/-- A basic land is a land with the supertype "basic", and not every land with a basic land type. -/
@[cites "205.4c"]
def basicLand (c : Card) : Bool := c.supertypes.contains "Basic" && c.types.contains "Land"

@[cites "205.4a"]
def legendary (c : Card) : Bool := c.supertypes.contains "Legendary"

/-- The colour of mana that a basic land type has its land make; `none` for any other subtype. -/
@[cites "305.6"]
def colorOfLandType : String → Option Color
  | "Plains" => some .white
  | "Island" => some .blue
  | "Swamp" => some .black
  | "Mountain" => some .red
  | "Forest" => some .green
  | _ => none

/-- The colours of mana a card's basic land types have it make. -/
@[cites "305.6"]
def landColors (c : Card) : List Color := c.subtypes.filterMap colorOfLandType

/-- Whether a deck can have `n` of the card where the format allows `usual` of any other. -/
@[cites "101.1" "113.6n"]
def Allows (c : Card) (usual n : Nat) : Prop :=
  match c.ownLimit with
  | none => n ≤ usual
  | some .any => True
  | some (.upTo most) => n ≤ most

instance (c : Card) (usual n : Nat) : Decidable (c.Allows usual n) := by
  unfold Allows; split <;> infer_instance

end Card
end Magic
