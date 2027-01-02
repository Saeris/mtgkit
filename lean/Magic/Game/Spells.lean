import Magic.Game.Actions
import Magic.Game.Combat

/-!
# Spells

What a spell asks for and what it does: which of the cards can be cast at all, what each can target, how one is put on the stack, and what the state is after it has resolved. When each of these happens, and who is asked, is in `Magic/Game/Play.lean`.

What instants and sorceries do is data, `Effect` in `Magic/Game/State.lean`: a closed list, each with what it targets in `Effect.want` and what it does in `State.apply`. None of them lasts, and none has a player choose anything as it resolves.
-/

namespace Magic.Game

/-! ## Targets -/

/-- What one "target" in a spell's text asks for. -/
@[cites "115.1a" "115.1b"]
inductive Want where
  | creature
  | creatureOrPlayer
  /-- What an enchant ability allows. -/
  | enchant (what : List Enchantable)
  deriving DecidableEq, Repr

/-- Whether a permanent or a player can be chosen for it, or is still a legal target. Something that has changed zones since it was chosen no longer is: it has another identity. -/
@[cites "115.1" "115.2" "303.4a" "608.2b"]
def State.Targetable (s : State) : Want → Host → Prop
  | .creature, .player _ => False
  | .creatureOrPlayer, .player id => ∃ p ∈ s.playing, p.id = id
  | .creature, .object id | .creatureOrPlayer, .object id =>
    ∃ o ∈ s.permanents, o.id = id ∧ o.is .creature
  | .enchant what, host => s.enchantable what host

instance (s : State) (want : Want) (host : Host) : Decidable (s.Targetable want host) := by
  cases want <;> cases host <;> unfold State.Targetable <;> infer_instance

/-- All that can be chosen for it. -/
@[cites "115.1" "115.2"]
def State.targets (s : State) (want : Want) : List Host :=
  (s.permanents.map (Host.object ·.id) ++ s.playing.map (Host.player ·.id)).filter (s.Targetable want)

theorem mem_targets {s : State} {want : Want} {host : Host} :
    host ∈ s.targets want ↔ s.Targetable want host := by
  simp only [State.targets, List.mem_filter, List.mem_append, List.mem_map, decide_eq_true_eq,
    and_iff_right_iff_imp]
  intro h
  cases host <;> cases want <;> simp only [State.Targetable, State.enchantable] at h
  all_goals try simp only [Bool.and_eq_true, List.any_eq_true, decide_eq_true_eq] at h
  all_goals grind

/-- One legal target has been chosen for each that is wanted, in order. The same one can be chosen for two: each is another instance of the word. -/
@[cites "601.2c" "115.3"]
def State.TargetsLegal (s : State) (wants : List Want) (chosen : List Host) : Prop :=
  chosen.length = wants.length ∧ ∀ p ∈ wants.zip chosen, s.Targetable p.1 p.2

instance (s : State) (wants : List Want) (chosen : List Host) :
    Decidable (s.TargetsLegal wants chosen) := inferInstanceAs (Decidable (_ ∧ _))

/-- Whether one of each list has been chosen, in order. -/
def admitTargets (may : List (List Host)) (chosen : List Host) : Bool :=
  chosen.length = may.length ∧ ∀ p ∈ may.zip chosen, p.2 ∈ p.1

theorem admit_targets {s : State} {wants : List Want} {chosen : List Host} :
    admitTargets (wants.map s.targets) chosen = true ↔ s.TargetsLegal wants chosen := by
  unfold admitTargets State.TargetsLegal
  rw [decide_eq_true_eq, List.length_map, List.zip_map_left]
  refine and_congr_right fun _ => ?_
  rw [List.forall_mem_map]
  simp only [Prod.map, mem_targets, id]

/-! ## What is a spell -/

/-- What an effect targets, if it does. -/
@[cites "115.1a"]
def Effect.want : Effect → Option Want
  | .damage _ => some .creatureOrPlayer
  | .destroy => some .creature
  | .draw _ | .gain _ | .lose _ => none

/-- Whether it does what it says and is put into the graveyard, and does not become a permanent. -/
@[cites "304.2" "307.2" "304.4" "307.4"]
def Object.isInstruction (o : Object) : Bool := o.is .instant || o.is .sorcery

/-- What a spell targets: what each of its effects does, or for an Aura what it enchants. -/
@[cites "115.1a" "115.1b" "303.4a" "601.2c"]
def Object.wants (o : Object) : List Want :=
  if o.isInstruction then o.effects.filterMap Effect.want
  else if o.isAura then [.enchant o.enchant]
  else []

/-- Whether a card can be cast, at some time. A land never is. Planeswalkers and battles are, but not here: they enter with counters, for which there is no number in the state. -/
@[cites "305.9" "302.1" "304.1" "307.1" "306.5b"]
def Object.isCastable (o : Object) : Bool :=
  (o.isInstruction || o.is .creature || o.is .artifact || o.is .enchantment) &&
    !o.is .land && !o.is .planeswalker && !o.is .battle

/-- A legendary instant or sorcery is cast only by a player who controls a legendary creature or planeswalker. -/
@[cites "205.4e"]
def State.Allows (s : State) (player : Nat) (o : Object) : Prop :=
  o.isLegendary → o.isInstruction → ∃ q ∈ s.permanents,
    q.controller = player ∧ q.isLegendary ∧ (q.is .creature ∨ q.is .planeswalker)

instance (s : State) (player : Nat) (o : Object) : Decidable (s.Allows player o) :=
  inferInstanceAs (Decidable (_ → _ → _))

/-! ## Onto the stack -/

/-- The card is put on top of the stack, where it is a new object, controlled by the player who casts it. -/
@[cites "601.2a" "405.2" "112.1" "112.2"]
def State.propose (s : State) (card player : Nat) : State :=
  let first (o : Object) : Bool := o.id = card
  let s := { s with objects := s.objects.filter first ++ s.objects.filter (!first ·) }
  s.put card .stack fun o => { o with controller := player }

/-- These are the targets of the spell. -/
@[cites "601.2c"]
def State.aim (s : State) (spell : Nat) (chosen : List Host) : State :=
  s.change fun o => if o.id = spell then { o with targets := chosen } else o

/-! ## What effects do -/

/-- What an effect did. -/
inductive Effected where
  | dealt (damage : Damage)
  | destroyed (object : Nat)
  /-- The card in hand, by its new identity, or none if the library was empty. -/
  | drew (player : Nat) (card : Option Nat)
  | gained (player amount : Nat)
  | lost (player amount : Nat)
  deriving DecidableEq, Repr

/-- The player draws so many cards, one after another. -/
@[cites "121.2"]
def State.draws (s : State) (player : Nat) : Nat → List Effected × State
  | 0 => ([], s)
  | count + 1 =>
    let card := (s.library player).head?.map fun _ => s.next
    let (did, s) := (s.draw player).draws player count
    (.drew player card :: did, s)

/-- The player's life total is changed. -/
@[cites "119.3"]
def State.live (s : State) (player : Nat) (change : Int) : State :=
  { s with players := s.players.map fun p =>
      if p.id = player then { p with life := p.life + change } else p }

/-- Whether a target is still there: an effect before this one in the same spell may have removed it. -/
def State.present (s : State) : Host → Bool
  | .object id => s.there id
  | .player id => s.playing.any (·.id = id)

/-- What an effect of `spell` does, given its target. Where it should have one and has none, the one chosen is illegal, and nothing is done. No damage is not dealt, and what is indestructible is not destroyed. -/
@[cites "608.2b" "608.2c" "120.3a" "120.3e" "120.8" "701.8a" "702.12b" "121.1" "119.3"]
def State.apply (s : State) (spell : Object) : Effect → Option Host → List Effected × State
  | .damage amount, some to =>
    if 0 < amount ∧ s.present to then
      let damage := ⟨spell.id, to, amount⟩
      ([.dealt damage], s.deal [damage])
    else ([], s)
  | .destroy, some (.object id) =>
    if ∃ o ∈ s.permanents, o.id = id ∧ o.indestructible = false then
      ([.destroyed id], s.put id .graveyard)
    else ([], s)
  | .draw count, _ => s.draws spell.controller count
  | .gain amount, _ => ([.gained spell.controller amount], s.live spell.controller amount)
  | .lose amount, _ => ([.lost spell.controller amount], s.live spell.controller (-amount))
  | .damage _, none | .destroy, _ => ([], s)

/-- Each effect with the target chosen for it, if it has one that is still legal. -/
@[cites "608.2b"]
def State.aimed (s : State) : List Effect → List Host → List (Effect × Option Host)
  | [], _ => []
  | effect :: effects, chosen =>
    match effect.want, chosen with
    | none, _ => (effect, none) :: s.aimed effects chosen
    | some want, host :: chosen =>
      (effect, if s.Targetable want host then some host else none) :: s.aimed effects chosen
    | some _, [] => (effect, none) :: s.aimed effects []

/-- The effects of `spell`, one after another. Which targets are legal was decided before the first. -/
@[cites "608.2c"]
def State.follow (s : State) (spell : Object) :
    List (Effect × Option Host) → List Effected × State
  | [] => ([], s)
  | (effect, target) :: later =>
    let (did, s) := s.apply spell effect target
    let (did', s) := s.follow spell later
    (did ++ did', s)

/-! ## Resolving -/

/-- What came of a spell that was to resolve. -/
inductive Resolution where
  /-- It did not resolve: it has targets, and none is legal any more. -/
  | unresolved
  /-- It did what it says. -/
  | did (effects : List Effected)
  /-- It is this permanent now. -/
  | entered (permanent : Nat)
  deriving DecidableEq, Repr

/-- Whether a spell has targets and every one of them is illegal. -/
@[cites "608.2b" "608.3b"]
def State.Missed (s : State) (spell : Object) : Prop :=
  spell.wants ≠ [] ∧ ∀ p ∈ spell.wants.zip spell.targets, ¬ s.Targetable p.1 p.2

instance (s : State) (spell : Object) : Decidable (s.Missed spell) :=
  inferInstanceAs (Decidable (_ ∧ _))

/-- A spell resolves. An instant or sorcery does what it says and is put into its owner's graveyard last. Any other spell becomes a permanent its controller controls, which has not been theirs since their turn began, and an Aura is attached to what it targeted. -/
@[cites "608.2b" "608.2c" "608.2n" "608.3a" "608.3b" "608.3c" "302.6" "110.2a"]
def State.resolve (s : State) (spell : Object) : Resolution × State :=
  if s.Missed spell then (.unresolved, s.put spell.id .graveyard)
  else if spell.isInstruction then
    let (did, s) := s.follow spell (s.aimed spell.effects spell.targets)
    (.did did, s.put spell.id .graveyard)
  else (.entered s.next, s.put spell.id .battlefield fun o =>
    { o with controller := spell.controller, sick := true, attached := spell.targets.head? })

end Magic.Game
