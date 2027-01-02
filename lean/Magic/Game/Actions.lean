import Magic.Game.State

/-!
# The state-based actions

Each is a definition of its own: when it applies, to whom or what, and what is then done. They only say what is to be done. What doing it comes to is `State.perform`, in `Magic/Game/Check.lean`, which takes all that one check finds together.
-/

namespace Magic.Game

/-- What the players choose. It is given, and never made up here: where a choice is needed and none is given, the check stops and asks. -/
structure Choices where
  /-- The legendary permanents their controllers keep under the legend rule. -/
  keep : List Nat := []

/-- What a state-based action does, and to which player or object. -/
inductive Action where
  | lose (player : Nat)
  /-- The object ceases to exist. -/
  | cease (object : Nat)
  /-- The object is put into its owner's graveyard. -/
  | bury (object : Nat)
  /-- The object is destroyed. It ends in the graveyard too, but this is what an effect that stops or replaces destruction would see. -/
  | destroy (object : Nat)
  | unattach (object : Nat)
  /-- As many +1/+1 counters as −1/−1 counters are removed from the object, until one kind is left or neither. -/
  | cancel (object : Nat)
  deriving DecidableEq, Repr

structure StateBased where
  cite : Citation
  Applies : Choices → State → Action → Prop
  find : Choices → State → List Action
  mem_find : ∀ c s a, a ∈ find c s ↔ Applies c s a

/-- The player loses the game: every player still in it of whom `When` is true. -/
def StateBased.ofPlayer (cite : Citation) (When : Player → Prop) [DecidablePred When] :
    StateBased where
  cite
  Applies _ s a := ∃ p ∈ s.playing, When p ∧ a = .lose p.id
  find _ s := (s.playing.filter fun p => When p).map (.lose ·.id)
  mem_find c s a := by simp [and_assoc, eq_comm (a := a)]

/-- `act` is done to every object of which `When` is true. -/
def StateBased.ofObject (cite : Citation) (act : Nat → Action)
    (When : Choices → State → Object → Prop) [∀ c s o, Decidable (When c s o)] :
    StateBased where
  cite
  Applies c s a := ∃ o ∈ s.objects, When c s o ∧ a = act o.id
  find c s := (s.objects.filter fun o => When c s o).map (act ·.id)
  mem_find c s a := by simp [and_assoc, eq_comm (a := a)]

/-- `act` is done to every permanent of which `When` is true. -/
@[cites "110.1"]
def StateBased.ofPermanent (cite : Citation) (act : Nat → Action)
    (When : Choices → State → Object → Prop) [∀ c s o, Decidable (When c s o)] : StateBased :=
  .ofObject cite act fun c s o => o.zone = .battlefield ∧ When c s o

/-! ## Losing the game -/

@[cites "704.5a"]
def noLife : StateBased := .ofPlayer cr!"704.5a" fun p => p.life ≤ 0

@[cites "704.5b"]
def noLibrary : StateBased := .ofPlayer cr!"704.5b" fun p => p.drewFromEmpty = true

@[cites "704.5c"]
def poisoned : StateBased := .ofPlayer cr!"704.5c" fun p => 10 ≤ p.poison

/-! ## Tokens and copies -/

@[cites "704.5d" "111.7"]
def strayToken : StateBased :=
  .ofObject cr!"704.5d" .cease fun _ _ o => o.kind = .token ∧ o.zone ≠ .battlefield

@[cites "704.5e" "707.10a"]
def strayCopy : StateBased :=
  .ofObject cr!"704.5e" .cease fun _ _ o =>
    o.kind = .copyOfSpell ∧ o.zone ≠ .stack ∨
      o.kind = .copyOfCard ∧ o.zone ≠ .stack ∧ o.zone ≠ .battlefield

/-! ## Creatures and planeswalkers -/

@[cites "704.5f"]
def noToughness : StateBased :=
  .ofPermanent cr!"704.5f" .bury fun _ s o => o.is .creature ∧ s.toughness o ≤ 0

/-- An indestructible creature is passed over by this and by the next: nothing would be done to it, and a check that had done nothing must not be repeated as if it had. -/
@[cites "704.5g" "120.6" "702.12b"]
def lethalDamage : StateBased :=
  .ofPermanent cr!"704.5g" .destroy fun _ s o =>
    o.is .creature ∧ 0 < s.toughness o ∧ 0 < o.damage ∧ s.toughness o ≤ o.damage ∧
      o.indestructible = false

@[cites "704.5h" "702.2b" "702.12b"]
def deathtouch : StateBased :=
  .ofPermanent cr!"704.5h" .destroy fun _ s o =>
    o.is .creature ∧ 0 < s.toughness o ∧ o.deathtouched = true ∧ o.indestructible = false

@[cites "704.5i" "306.5c"]
def noLoyalty : StateBased :=
  .ofPermanent cr!"704.5i" .bury fun _ _ o => o.is .planeswalker ∧ o.loyalty = 0

/-! ## The legend rule -/

/-- The legendary permanents `o`'s controller controls that have its name, `o` among them if it is one. An object with no name has the name of no other. -/
@[cites "704.5j" "201.2a"]
def State.namesakes (s : State) (o : Object) : List Object :=
  s.permanents.filter fun q =>
    q.isLegendary ∧ q.controller = o.controller ∧ q.name = o.name ∧ o.name ≠ ""

/-- Whether `o` is one of two or more that the legend rule lets its controller keep one of. -/
@[cites "704.5j"]
def State.Rivalled (s : State) (o : Object) : Prop :=
  o.zone = .battlefield ∧ o.isLegendary ∧ 2 ≤ (s.namesakes o).length

instance (s : State) (o : Object) : Decidable (s.Rivalled o) :=
  inferInstanceAs (Decidable (_ ∧ _ ∧ _))

@[cites "704.5j"]
def legendRule : StateBased :=
  .ofPermanent cr!"704.5j" .bury fun c s o => s.Rivalled o ∧ o.id ∉ c.keep

/-! ## What is attached to what -/

def Object.isAura (o : Object) : Bool := o.subtypes.contains "Aura"
def Object.isEquipment (o : Object) : Bool := o.subtypes.contains "Equipment"
def Object.isFortification (o : Object) : Bool := o.subtypes.contains "Fortification"

def Enchantable.allows (host : Object) : Enchantable → Bool
  | .player => false
  | .permanent => true
  | .type t => host.is t

/-- Whether `host` is a player in the game or a permanent that an enchant ability allows. -/
@[cites "702.5a" "702.5d"]
def State.enchantable (s : State) (what : List Enchantable) : Host → Bool
  | .player id => what.contains .player && s.playing.any (·.id = id)
  | .object id => s.permanents.any fun host => host.id = id && what.any (·.allows host)

/-- Whether `host` is a player in the game or a permanent other than `o` that `o`'s enchant ability allows. That an Aura which is a creature can enchant nothing is not asked here: it becomes unattached first, by 704.5p, and is put into the graveyard by the next check. -/
@[cites "303.4c" "303.4d" "702.5a"]
def State.canEnchant (s : State) (o : Object) (host : Host) : Bool :=
  host ≠ .object o.id && s.enchantable o.enchant host

/-- Whether `host` is what an Equipment or a Fortification can be attached to: a creature for the one and a land for the other, and never itself. -/
@[cites "301.5" "301.5c" "301.6"]
def State.canEquip (s : State) (o : Object) : Host → Bool
  | .player _ => false
  | .object id =>
    s.permanents.any fun host => host.id = id && host.id ≠ o.id &&
      (o.isEquipment && host.is .creature || o.isFortification && host.is .land)

@[cites "704.5m" "303.4c" "303.4d"]
def strayAura : StateBased :=
  .ofPermanent cr!"704.5m" .bury fun _ s o =>
    o.isAura ∧ o.attached.any (s.canEnchant o) = false

/-- An Equipment whose creature has left is still attached to what is not there, until this unattaches it. -/
@[cites "704.5n" "301.5c" "301.6"]
def strayEquipment : StateBased :=
  .ofPermanent cr!"704.5n" .unattach fun _ s o =>
    (o.isEquipment ∨ o.isFortification) ∧ o.attached.isSome ∧
      o.attached.any (s.canEquip o) = false

@[cites "704.5p" "303.4d" "301.5c"]
def cannotAttach : StateBased :=
  .ofPermanent cr!"704.5p" .unattach fun _ _ o =>
    o.attached.isSome ∧
      (o.is .battle ∨ o.is .creature ∨
        ¬ o.isAura ∧ ¬ o.isEquipment ∧ ¬ o.isFortification)

/-! ## Counters -/

@[cites "704.5q" "122.3"]
def opposedCounters : StateBased :=
  .ofPermanent cr!"704.5q" .cancel fun _ _ o => 0 < o.plusOne ∧ 0 < o.minusOne

/-- The state-based actions modelled, in the order of their rules. -/
@[cites "704.5"]
def stateBased : List StateBased :=
  [noLife, noLibrary, poisoned, strayToken, strayCopy, noToughness, lethalDamage, deathtouch,
    noLoyalty, legendRule, strayAura, strayEquipment, cannotAttach, opposedCounters]

end Magic.Game
