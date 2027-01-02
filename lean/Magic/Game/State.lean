import Magic.Rules.Cite

/-!
# A game, as far as state-based actions read one

Players, and objects in zones. An object is here with the characteristics it has: no effect that changes them is in the state but one, the kind that adds to toughness, since that is what lets one death cause another. What is left out, and which state-based actions wait for it, is in the README.
-/

namespace Magic.Game

structure Player where
  id : Nat
  life : Int := 20
  /-- How many poison counters. -/
  poison : Nat := 0
  /-- How many cards are in the library. They are counted and are not among the objects, since nothing here looks at one. -/
  library : Nat := 0
  /-- Whether the player tried to draw from an empty library since state-based actions were last checked. -/
  drewFromEmpty : Bool := false
  /-- Whether the player has lost, and so has left the game. -/
  lost : Bool := false
  deriving DecidableEq, Repr

/-- The player draws a card, or tries to. -/
@[cites "121.4"]
def Player.draw (p : Player) : Player :=
  if p.library = 0 then { p with drewFromEmpty := true } else { p with library := p.library - 1 }

@[cites "400.1"]
inductive Zone where
  | library | hand | battlefield | graveyard | stack | exile | command
  deriving DecidableEq, Repr

/-- What stands for the object: a card, a token, or a copy, of a spell or of a card. -/
@[cites "704.5d" "704.5e"]
inductive Kind where
  | card | token | copyOfSpell | copyOfCard
  deriving DecidableEq, Repr

@[cites "205.2a"]
inductive CardType where
  | artifact | battle | conspiracy | creature | dungeon | enchantment | instant | kindred | land
  | phenomenon | plane | planeswalker | scheme | sorcery | vanguard
  deriving DecidableEq, Repr

@[cites "205.4a"]
inductive Supertype where
  | basic | legendary | ongoing | snow | world
  deriving DecidableEq, Repr

/-- What something is attached to. -/
@[cites "303.4" "301.5"]
inductive Host where
  | object (id : Nat)
  | player (id : Nat)
  deriving DecidableEq, Repr

/-- What an enchant ability lets an Aura enchant. -/
@[cites "702.5a"]
inductive Enchantable where
  | player
  | permanent
  | type (type : CardType)
  deriving DecidableEq, Repr

/-- Which creatures a static ability adds to. -/
inductive Reach where
  /-- Every other creature. -/
  | others
  /-- Every other creature its controller controls. -/
  | yourOthers
  /-- The creature it is attached to. -/
  | attached
  deriving DecidableEq, Repr

/-- A static ability that adds to toughness, or takes from it. Power is left out throughout: no state-based action reads it. -/
@[cites "611.3" "613.4c"]
structure Boost where
  toughness : Int
  reach : Reach
  deriving DecidableEq, Repr

@[cites "400.7"]
structure Object where
  /-- Which object, and not which card: a card that changes zones is another object there, with another identity. -/
  id : Nat
  name : String
  kind : Kind := .card
  owner : Nat
  /-- Who controls it on the battlefield or the stack, and its owner elsewhere. No effect that changes control is in the state: a permanent that is not its owner's came onto the battlefield that way. -/
  controller : Nat := owner
  zone : Zone := .battlefield
  supertypes : List Supertype := []
  types : List CardType := []
  subtypes : List String := []
  /-- A creature's toughness, before what counters and other objects do to it. -/
  toughness : Int := 0
  indestructible : Bool := false
  boosts : List Boost := []
  /-- What an Aura can enchant: any of these. -/
  enchant : List Enchantable := []
  attached : Option Host := none
  /-- How many +1/+1 counters. -/
  plusOne : Nat := 0
  /-- How many −1/−1 counters. -/
  minusOne : Nat := 0
  /-- How many loyalty counters. -/
  loyalty : Nat := 0
  /-- The damage marked on it. -/
  damage : Nat := 0
  /-- Whether a source with deathtouch dealt it damage since state-based actions were last checked. -/
  deathtouched : Bool := false
  deriving DecidableEq, Repr

structure State where
  players : List Player
  objects : List Object
  /-- The identity the next new object takes. Every one in use is smaller. -/
  next : Nat
  deriving DecidableEq, Repr

/-- The identities in use are all different, and the next is none of them. -/
structure State.Sound (s : State) : Prop where
  distinct : (s.objects.map Object.id).Nodup
  fresh : ∀ o ∈ s.objects, o.id < s.next

/-- The players who are still in the game. -/
@[cites "104.5"]
def State.playing (s : State) : List Player := s.players.filter fun p => !p.lost

/-- The game is over when a player has lost and no more than one is left. -/
@[cites "104.2a" "104.4a"]
def State.over (s : State) : Bool := s.players.any Player.lost && decide (s.playing.length ≤ 1)

/-- A rule that names a type and no zone means a permanent of it. -/
@[cites "110.1" "109.2"]
def State.permanents (s : State) : List Object := s.objects.filter fun o => o.zone = .battlefield

def Object.is (o : Object) (type : CardType) : Bool := o.types.contains type

def Object.isLegendary (o : Object) : Bool := o.supertypes.contains .legendary

/-! ## Toughness -/

/-- Whether the ability `b` of `source` adds to `o`, if `o` is a creature. -/
def Boost.reaches (b : Boost) (source o : Object) : Bool :=
  match b.reach with
  | .others => o.id ≠ source.id
  | .yourOthers => o.id ≠ source.id ∧ o.controller = source.controller
  | .attached => source.attached = some (.object o.id)

/-- What the abilities of permanents add to `o`'s toughness, as they stand now: when one of them leaves, what it added goes too. -/
@[cites "611.3a" "611.3b"]
def State.boost (s : State) (o : Object) : Int :=
  (s.permanents.flatMap fun source =>
    (source.boosts.filter (·.reaches source o)).map Boost.toughness).sum

/-- A creature's toughness. All that changes it here adds to it, so the order in which it is added makes no difference. -/
@[cites "613.4c" "122.1a"]
def State.toughness (s : State) (o : Object) : Int :=
  o.toughness + s.boost o + o.plusOne - o.minusOne

/-! ## Changing zones -/

/-- The object a card, token or copy becomes in another zone. It remembers nothing: no counter, no damage, nothing it was attached to. Only the battlefield and the stack have controllers, and nothing here moves one to either. -/
@[cites "400.7" "122.2" "108.4a" "109.4"]
def Object.moved (o : Object) (id : Nat) (zone : Zone) : Object where
  id; zone
  name := o.name
  kind := o.kind
  owner := o.owner
  supertypes := o.supertypes
  types := o.types
  subtypes := o.subtypes
  toughness := o.toughness
  indestructible := o.indestructible
  boosts := o.boosts
  enchant := o.enchant

/-- What becomes of an object in an event. -/
inductive Fate where
  /-- It ceases to exist, or leaves the game. -/
  | gone
  /-- It stays the object it is and where it is, with this change. -/
  | stays (change : Object → Object)
  /-- It is put into another zone. -/
  | moves (zone : Zone)

/-- Each object as its fate has it, all at once: `fate` reads the state before any of it. Those that move take new identities, counted from `next`; the other result is the identity after the last. -/
@[cites "400.7"]
def place (fate : Object → Fate) : Nat → List Object → List Object × Nat
  | next, [] => ([], next)
  | next, o :: rest =>
    match fate o with
    | .gone => place fate next rest
    | .stays change =>
      let (placed, last) := place fate next rest
      ({ change o with id := o.id, zone := o.zone } :: placed, last)
    | .moves zone =>
      let (placed, last) := place fate (next + 1) rest
      (o.moved next zone :: placed, last)

def State.place (s : State) (fate : Object → Fate) : State :=
  let (objects, next) := Game.place fate s.next s.objects
  { s with objects, next }

/-- An object after an event is one from before it, in the zone it was in, or is new: nothing before the event had its identity, and it is smaller than the next one. -/
theorem place_origin (fate : Object → Fate) (next : Nat) (objects : List Object) :
    next ≤ (place fate next objects).2 ∧
      ∀ o' ∈ (place fate next objects).1,
        (∃ o ∈ objects, o'.id = o.id ∧ o'.zone = o.zone) ∨
          (next ≤ o'.id ∧ o'.id < (place fate next objects).2) := by
  induction objects generalizing next with
  | nil => simp [place]
  | cons o rest ih =>
    rw [place]
    split
    · refine ⟨(ih next).1, fun o' h => ?_⟩
      rcases (ih next).2 o' h with ⟨q, hq, e⟩ | h
      · exact .inl ⟨q, List.mem_cons_of_mem _ hq, e⟩
      · exact .inr h
    · refine ⟨(ih next).1, fun o' h => ?_⟩
      rcases List.mem_cons.mp h with rfl | h
      · exact .inl ⟨o, List.mem_cons_self, rfl, rfl⟩
      · rcases (ih next).2 o' h with ⟨q, hq, e⟩ | h
        · exact .inl ⟨q, List.mem_cons_of_mem _ hq, e⟩
        · exact .inr h
    · have := (ih (next + 1)).1
      refine ⟨by simp only; omega, fun o' h => ?_⟩
      rcases List.mem_cons.mp h with rfl | h
      · exact .inr ⟨Nat.le_refl _, by simp only [Object.moved]; omega⟩
      · rcases (ih (next + 1)).2 o' h with ⟨q, hq, e⟩ | h
        · exact .inl ⟨q, List.mem_cons_of_mem _ hq, e⟩
        · exact .inr ⟨by omega, h.2⟩

theorem place_distinct (fate : Object → Fate) (next : Nat) (objects : List Object)
    (distinct : (objects.map Object.id).Nodup) (fresh : ∀ o ∈ objects, o.id < next) :
    ((place fate next objects).1.map Object.id).Nodup := by
  induction objects generalizing next with
  | nil => simp [place]
  | cons o rest ih =>
    simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and] at distinct
    have old := fresh o List.mem_cons_self
    have fresh' : ∀ q ∈ rest, q.id < next := fun q h => fresh q (List.mem_cons_of_mem _ h)
    rw [place]
    split
    · exact ih next distinct.2 fresh'
    · simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and]
      refine ⟨fun o' h e => ?_, ih next distinct.2 fresh'⟩
      rcases (place_origin fate next rest).2 o' h with ⟨q, hq, e', _⟩ | h
      · exact distinct.1 q hq (e' ▸ e)
      · omega
    · simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and]
      refine ⟨fun o' h e => ?_, ih (next + 1) distinct.2 fun q h => by have := fresh' q h; omega⟩
      simp only [Object.moved] at e
      rcases (place_origin fate (next + 1) rest).2 o' h with ⟨q, hq, e', _⟩ | h
      · have := fresh' q hq; omega
      · omega

/-- No event brings two objects to one identity, or uses up the one kept for the next. -/
theorem State.Sound.place {s : State} (h : s.Sound) (fate : Object → Fate) :
    (s.place fate).Sound where
  distinct := place_distinct fate s.next s.objects h.distinct h.fresh
  fresh o' h' := by
    have := (place_origin fate s.next s.objects).1
    rcases (place_origin fate s.next s.objects).2 o' h' with ⟨q, hq, e, _⟩ | h'
    · have := h.fresh q hq
      simp only [State.place]; omega
    · exact h'.2

end Magic.Game
