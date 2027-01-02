import Magic.Rules.Cite

/-!
# A game, as far as the rules modelled here read one

Players, and objects in zones. An object is here with the characteristics it has: no effect that changes them is in the state but one, the kind that adds to power and toughness, since that is what lets one death cause another. What is left out, and which state-based actions wait for it, is in the README.
-/

namespace Magic.Game

structure Player where
  id : Nat
  life : Int := 20
  /-- How many poison counters. -/
  poison : Nat := 0
  /-- Whether the player tried to draw from an empty library since state-based actions were last checked. -/
  drewFromEmpty : Bool := false
  /-- Whether the player has lost, and so has left the game. -/
  lost : Bool := false
  deriving DecidableEq, Repr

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

/-- A static ability that adds to power and toughness, or takes from them. -/
@[cites "611.3" "613.4c"]
structure Boost where
  power : Int := 0
  toughness : Int := 0
  reach : Reach
  deriving DecidableEq, Repr

/-- What an instant or sorcery does as it resolves: one of these, or several in order. "You" in the comments is the spell's controller. -/
inductive Effect where
  /-- This much damage is dealt to target creature or player. -/
  | damage (amount : Nat)
  /-- Target creature is destroyed. -/
  | destroy
  /-- You draw this many cards. -/
  | draw (count : Nat)
  /-- You gain this much life. -/
  | gain (amount : Nat)
  /-- You lose this much life. -/
  | lose (amount : Nat)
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
  tapped : Bool := false
  /-- Whether it has come under its controller's control since their most recent turn began, so that as a creature it cannot attack. Every permanent is when it enters the battlefield, and its controller's next turn ends it. -/
  sick : Bool := false
  supertypes : List Supertype := []
  types : List CardType := []
  subtypes : List String := []
  /-- A creature's power, before what counters and other objects do to it. -/
  power : Int := 0
  /-- A creature's toughness, before what counters and other objects do to it. -/
  toughness : Int := 0
  indestructible : Bool := false
  boosts : List Boost := []
  /-- What an Aura can enchant: any of these. -/
  enchant : List Enchantable := []
  /-- What it does as it resolves, if it is an instant or a sorcery, in the order of its text. -/
  effects : List Effect := []
  /-- What a spell on the stack targets: one for each time it asks for a target, in the same order. -/
  targets : List Host := []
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
  /-- The players in turn order, those who have lost among them: where they sat is still who comes after whom. -/
  players : List Player
  /-- The cards of a library are in its order, the top one first, and so are the spells on the stack. No other order here means anything. -/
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

/-- A player's library, the top card first. -/
@[cites "401.2"]
def State.library (s : State) (player : Nat) : List Object :=
  s.objects.filter fun o => o.zone = .library ∧ o.owner = player

@[cites "402.1"]
def State.hand (s : State) (player : Nat) : List Object :=
  s.objects.filter fun o => o.zone = .hand ∧ o.owner = player

/-- The stack, the spell on top first. -/
@[cites "405.2"]
def State.stack (s : State) : List Object := s.objects.filter fun o => o.zone = .stack

/-- The players still in the game in turn order, from `player` on, and from the next one on if `player` has left it. -/
@[cites "101.4" "800.4j"]
def State.turnOrder (s : State) (player : Nat) : List Nat :=
  ((s.players.dropWhile (·.id ≠ player) ++ s.players.takeWhile (·.id ≠ player)).filter
    fun p => !p.lost).map Player.id

/-- It is every player still in the game, each as often as they are in it. -/
theorem State.turnOrder_perm (s : State) (player : Nat) :
    (s.turnOrder player).Perm (s.playing.map Player.id) := by
  refine ((List.perm_append_comm.trans ?_).filter _).map _
  rw [List.takeWhile_append_dropWhile]

/-! ## Power and toughness -/

/-- Whether the ability `b` of `source` adds to `o`, if `o` is a creature. -/
def Boost.reaches (b : Boost) (source o : Object) : Bool :=
  match b.reach with
  | .others => o.id ≠ source.id
  | .yourOthers => o.id ≠ source.id ∧ o.controller = source.controller
  | .attached => source.attached = some (.object o.id)

/-- What the abilities of permanents add to `o`'s power or toughness, `part`, as they stand now: when one of them leaves, what it added goes too. -/
@[cites "611.3a" "611.3b"]
def State.boost (s : State) (part : Boost → Int) (o : Object) : Int :=
  (s.permanents.flatMap fun source =>
    (source.boosts.filter (·.reaches source o)).map part).sum

/-- A creature's power. It can be less than 0. -/
@[cites "613.4c" "122.1a" "107.1b"]
def State.power (s : State) (o : Object) : Int :=
  o.power + s.boost Boost.power o + o.plusOne - o.minusOne

/-- A creature's toughness. All that changes it here adds to it, so the order in which it is added makes no difference. -/
@[cites "613.4c" "122.1a"]
def State.toughness (s : State) (o : Object) : Int :=
  o.toughness + s.boost Boost.toughness o + o.plusOne - o.minusOne

/-! ## Changing zones -/

/-- The object a card, token or copy becomes in another zone. It remembers nothing: no counter, no damage, no target, nothing it was attached to. Only the battlefield and the stack have controllers, and who controls what moves there is for `State.put` to say. -/
@[cites "400.7" "122.2" "108.4a" "109.4"]
def Object.moved (o : Object) (id : Nat) (zone : Zone) : Object where
  id; zone
  name := o.name
  kind := o.kind
  owner := o.owner
  supertypes := o.supertypes
  types := o.types
  subtypes := o.subtypes
  power := o.power
  toughness := o.toughness
  indestructible := o.indestructible
  boosts := o.boosts
  enchant := o.enchant
  effects := o.effects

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

/-- An object that keeps its identity is one that stayed. -/
theorem place_stays (fate : Object → Fate) (next : Nat) (objects : List Object) :
    ∀ o' ∈ (place fate next objects).1,
      (∃ o ∈ objects, o'.id = o.id ∧ ∃ change, fate o = .stays change) ∨ next ≤ o'.id := by
  induction objects generalizing next with
  | nil => simp [place]
  | cons o rest ih =>
    intro o' h
    have old (h : (∃ q ∈ rest, o'.id = q.id ∧ ∃ change, fate q = .stays change) ∨ next ≤ o'.id) :
        (∃ q ∈ o :: rest, o'.id = q.id ∧ ∃ change, fate q = .stays change) ∨ next ≤ o'.id :=
      h.imp_left fun ⟨q, hq, e⟩ => ⟨q, List.mem_cons_of_mem _ hq, e⟩
    rw [place] at h
    split at h <;> rename_i same
    · exact old (ih next o' h)
    · rcases List.mem_cons.mp h with rfl | h
      · exact .inl ⟨o, List.mem_cons_self, rfl, _, same⟩
      · exact old (ih next o' h)
    · rcases List.mem_cons.mp h with rfl | h
      · exact .inr (Nat.le_refl _)
      · exact old ((ih (next + 1) o' h).imp_right fun h => by omega)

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

/-- One identity is one object. -/
theorem State.Sound.same {s : State} (h : s.Sound) {a b : Object} (ha : a ∈ s.objects)
    (hb : b ∈ s.objects) (id : a.id = b.id) : a = b := by
  have distinct := h.distinct
  generalize s.objects = objects at *
  clear h
  induction objects with
  | nil => cases ha
  | cons o rest ih =>
    simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and] at distinct
    rcases List.mem_cons.mp ha with first | inA <;> rcases List.mem_cons.mp hb with second | inB
    · exact first.trans second.symm
    · exact absurd (id.symm.trans (congrArg Object.id first)) (distinct.1 b inB)
    · exact absurd (id.trans (congrArg Object.id second)) (distinct.1 a inA)
    · exact ih inA inB distinct.2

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

/-- What is true of every object, and stays true of each in an event whatever its fate, is true of every object after it. -/
theorem place_all {P : Object → Prop} (fate : Object → Fate) (next : Nat) (objects : List Object)
    (h : ∀ o ∈ objects, match fate o with
      | .gone => True
      | .stays change => P { change o with id := o.id, zone := o.zone }
      | .moves zone => ∀ id, P (o.moved id zone)) :
    ∀ o ∈ (place fate next objects).1, P o := by
  induction objects generalizing next with
  | nil => simp [place]
  | cons o rest ih =>
    have here := h o List.mem_cons_self
    have rest := fun next => ih next fun q hq => h q (List.mem_cons_of_mem _ hq)
    rw [place]
    split <;> rename_i same <;> simp only [same] at here
    · exact rest next
    · intro q hq
      rcases List.mem_cons.mp hq with rfl | hq
      · exact here
      · exact rest next q hq
    · intro q hq
      rcases List.mem_cons.mp hq with rfl | hq
      · exact here next
      · exact rest (next + 1) q hq

/-- An event that leaves alone every object of some kind, and makes none of it, leaves those objects as they were. -/
theorem place_filter {kind : Object → Bool} (fate : Object → Fate) (next : Nat)
    (objects : List Object)
    (h : ∀ o ∈ objects, match fate o with
      | .gone => kind o = false
      | .stays change => change = id
      | .moves zone => kind o = false ∧ ∀ id, kind (o.moved id zone) = false) :
    (place fate next objects).1.filter kind = objects.filter kind := by
  induction objects generalizing next with
  | nil => simp [place]
  | cons o rest ih =>
    have here := h o List.mem_cons_self
    have rest := fun next => ih next fun q hq => h q (List.mem_cons_of_mem _ hq)
    rw [place]
    split <;> rename_i same <;> simp only [same] at here <;>
      simp only [List.filter_cons, rest, here, id, Bool.false_eq_true, ite_false]

/-- Every object with its fate the same object where it was, changed by `change`. -/
def State.change (s : State) (change : Object → Object) : State := s.place fun _ => .stays change

theorem State.change_objects (s : State) (change : Object → Object) :
    (s.change change).objects = s.objects.map fun o => { change o with id := o.id, zone := o.zone } := by
  have all (next : Nat) (objects : List Object) :
      (Game.place (fun _ => .stays change) next objects).1 =
        objects.map fun o => { change o with id := o.id, zone := o.zone } := by
    induction objects with
    | nil => rfl
    | cons o rest ih => simp only [Game.place, List.map_cons, ih]
  exact all s.next s.objects

/-- One object is put into another zone, where it is a new one and the only one that is: its identity is the next. `change` is how it arrives there. -/
@[cites "400.7"]
def State.put (s : State) (object : Nat) (zone : Zone) (change : Object → Object := id) : State :=
  (s.place fun o => if o.id = object then .moves zone else .stays id).change fun o =>
    if o.id = s.next then change o else o

private theorem place_none {object : Nat} (zone : Zone) (next : Nat) {objects : List Object}
    (none : ∀ o ∈ objects, o.id ≠ object) :
    (place (fun o => if o.id = object then .moves zone else .stays id) next objects).1 = objects := by
  induction objects with
  | nil => rfl
  | cons o rest ih =>
    rw [place]
    simp [none o List.mem_cons_self, ih fun q hq => none q (List.mem_cons_of_mem _ hq)]

private theorem place_one {object : Nat} (zone : Zone) (next : Nat) {objects : List Object}
    (distinct : (objects.map Object.id).Nodup) :
    (place (fun o => if o.id = object then .moves zone else .stays id) next objects).1 =
      objects.map fun o => if o.id = object then o.moved next zone else o := by
  induction objects with
  | nil => rfl
  | cons o rest ih =>
    simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and] at distinct
    rw [place]
    by_cases same : o.id = object
    · have others : ∀ q ∈ rest, q.id ≠ object := fun q hq e => distinct.1 q hq (e.trans same.symm)
      have rest' : rest.map (fun o => if o.id = object then o.moved next zone else o) = rest :=
        (List.map_congr_left fun q hq => by simp [others q hq]).trans (List.map_id _)
      simp [same, place_none zone _ others, rest']
    · simp [same, ih distinct.2]

/-- Of a sound state nothing changes but the one object, which is the new one where the old one was. -/
theorem State.put_objects {s : State} (sound : s.Sound) (object : Nat) (zone : Zone)
    (change : Object → Object) :
    (s.put object zone change).objects = s.objects.map fun o =>
      if o.id = object then { change (o.moved s.next zone) with id := s.next, zone } else o := by
  unfold State.put
  rw [State.change_objects]
  simp only [State.place, place_one zone s.next sound.distinct, List.map_map]
  refine List.map_congr_left fun o ho => ?_
  have := sound.fresh o ho
  by_cases same : o.id = object
  · simp [same, Object.moved]
  · simp [same, Nat.ne_of_lt this]

/-! ## What a turn does to objects -/

/-- The player draws a card: the top one of their library is another object in their hand. With no card there, it is noted that they tried. -/
@[cites "121.1" "121.4" "400.7"]
def State.draw (s : State) (player : Nat) : State :=
  match s.library player with
  | [] =>
    let note (p : Player) := if p.id = player then { p with drewFromEmpty := true } else p
    { s with players := s.players.map note }
  | top :: _ => s.place fun o => if o.id = top.id then .moves .hand else .stays id

/-- Cards of a hand are put into the graveyard, all at once. -/
@[cites "701.9a" "400.7"]
def State.discard (s : State) (cards : List Nat) : State :=
  s.place fun o => if o.id ∈ cards then .moves .graveyard else .stays id

/-- The player's turn begins: every permanent they control untaps, and has been theirs since then. -/
@[cites "502.3" "302.6"]
def State.untap (s : State) (player : Nat) : State :=
  s.change fun o =>
    let theirs := o.zone = .battlefield ∧ o.controller = player
    { o with tapped := o.tapped && !theirs, sick := o.sick && !theirs }

/-- These permanents are tapped. -/
@[cites "701.26a"]
def State.tap (s : State) (objects : List Nat) : State :=
  s.change fun o => { o with tapped := o.tapped || o.id ∈ objects }

/-- All damage is removed from permanents. -/
@[cites "514.2"]
def State.heal (s : State) : State :=
  s.change fun o => { o with damage := if o.zone = .battlefield then 0 else o.damage }

end Magic.Game
