import Magic.Game.Check

/-!
# The turn as a chart

What is finite about playing: the phases and the steps inside them, in order, what the game can be waiting for in each, and the kinds of event that can answer it. All of it can be listed, so that a machine written in another language can be held against the same lists: `controls`, `Mode.offers` and `Phase.successors`. What is not finite, such as who the players are and what is where, is the `State`, and the machine that joins the two is in `Magic/Game/Play.lean`.
-/

namespace Magic.Game

@[cites "501.1"]
inductive Beginning where
  | untap | upkeep | draw
  deriving DecidableEq, Repr

@[cites "506.1"]
inductive Combat where
  | beginningOfCombat | declareAttackers | declareBlockers | combatDamage | endOfCombat
  deriving DecidableEq, Repr

@[cites "512.1"]
inductive Ending where
  | endStep | cleanup
  deriving DecidableEq, Repr

/-- A phase, and in which of its steps the turn is if it has any. -/
@[cites "500.1" "505.2"]
inductive Phase where
  | beginning (step : Beginning)
  | precombatMain
  | combat (step : Combat)
  | postcombatMain
  | ending (step : Ending)
  deriving DecidableEq, Repr

namespace Phase

/-- A turn, in order. -/
@[cites "500.1" "501.1" "506.1" "512.1"]
def turn : List Phase :=
  [.beginning .untap, .beginning .upkeep, .beginning .draw, .precombatMain,
    .combat .beginningOfCombat, .combat .declareAttackers, .combat .declareBlockers,
    .combat .combatDamage, .combat .endOfCombat, .postcombatMain, .ending .endStep,
    .ending .cleanup]

/-- Which steps the turn skips, as it stands. -/
@[cites "508.8" "103.8a"]
structure Skips where
  /-- The draw step: this is the turn of a two-player game that has none. -/
  draw : Bool
  /-- The declare blockers and combat damage steps: no creature was declared as an attacker. -/
  fight : Bool
  deriving DecidableEq, Repr

def skipped (skips : Skips) : Phase → Bool
  | .beginning .draw => skips.draw
  | .combat .declareBlockers | .combat .combatDamage => skips.fight
  | _ => false

/-- What comes after a phase or step in the same turn: the first that is not skipped. After the cleanup step there is nothing. -/
@[cites "500.1" "500.11"]
def next (skips : Skips) (p : Phase) : Option Phase :=
  ((turn.dropWhile (· ≠ p)).drop 1).find? (!·.skipped skips)

/-- The phases and steps in which the game waits for a player: all but the untap step, in which no one receives priority. -/
@[cites "502.4"]
def rests : Phase → Bool
  | .beginning .untap => false
  | _ => true

/-- The steps in which creatures are attacking, those that attack having been declared. -/
@[cites "508.1k" "511.3"]
def fights : Phase → Bool
  | .combat .declareBlockers | .combat .combatDamage | .combat .endOfCombat => true
  | _ => false

/-- The two main phases. -/
@[cites "505.1"]
def main : Phase → Bool
  | .precombatMain | .postcombatMain => true
  | _ => false

/-- What there can be to skip. -/
def Skips.all : List Skips := [⟨false, false⟩, ⟨false, true⟩, ⟨true, false⟩, ⟨true, true⟩]

theorem Skips.mem_all (skips : Skips) : skips ∈ Skips.all := by
  rcases skips with ⟨_ | _, _ | _⟩ <;> decide

/-- All that can begin when a phase or step has ended: what is next in the turn, and after the cleanup step another one or the next turn. -/
@[cites "500.1" "514.3a"]
def successors (p : Phase) : List Phase :=
  turn.filter fun q =>
    Skips.all.any (p.next · = some q) ||
      p = .ending .cleanup && (q = .ending .cleanup || q = .beginning .untap)

theorem mem_turn (p : Phase) : p ∈ turn := by
  rcases p with (_ | _ | _) | _ | (_ | _ | _ | _ | _) | _ | (_ | _) <;> decide

/-- What is next is later in the turn, and all between the two is skipped. -/
theorem next_order {skips : Skips} {p q : Phase} (h : p.next skips = some q) :
    turn.idxOf p < turn.idxOf q ∧
      ∀ r ∈ turn, turn.idxOf p < turn.idxOf r → turn.idxOf r < turn.idxOf q →
        r.skipped skips = true := by
  have all : ∀ b ∈ Skips.all, ∀ p ∈ turn, ∀ q ∈ turn, p.next b = some q →
      turn.idxOf p < turn.idxOf q ∧ ∀ r ∈ turn, turn.idxOf p < turn.idxOf r →
        turn.idxOf r < turn.idxOf q → r.skipped b = true := by
    decide +kernel
  exact all skips skips.mem_all p p.mem_turn q q.mem_turn h

/-- What is next is a phase or step the game waits in. -/
theorem next_rests {skips : Skips} {p q : Phase} (h : p.next skips = some q) :
    q.rests = true := by
  have all : ∀ b ∈ Skips.all, ∀ p ∈ turn, ∀ q ∈ turn, p.next b = some q → q.rests = true := by
    decide +kernel
  exact all skips skips.mem_all p p.mem_turn q q.mem_turn h

/-- Only the cleanup step is the last. -/
theorem next_none {skips : Skips} {p : Phase} (h : p.next skips = none) :
    p = .ending .cleanup := by
  have all : ∀ b ∈ Skips.all, ∀ p ∈ turn, p.next b = none → p = .ending .cleanup := by
    decide +kernel
  exact all skips skips.mem_all p p.mem_turn h

/-- Blockers are declared and damage is dealt when a creature attacks, and only then. -/
@[cites "508.8" "506.1"]
theorem next_attackers (skips : Skips) : (Phase.combat .declareAttackers).next skips =
    some (.combat (if skips.fight then .endOfCombat else .declareBlockers)) := by
  rcases skips with ⟨_ | _, _ | _⟩ <;> decide

end Phase

/-! ## What the game waits for -/

/-- What the game is waiting for in a phase or step that has it wait. -/
inductive Mode where
  /-- For the player with priority. -/
  | priority
  /-- For the choice of the legend rule. -/
  | keep
  /-- For the active player to declare attackers. -/
  | attack
  /-- For a defending player to declare blockers. -/
  | block
  /-- For the active player to divide an attacker's damage among the creatures blocking it. -/
  | assign
  /-- For the cards to discard down to the maximum hand size. -/
  | discard
  /-- For the targets of the spell that is being cast. -/
  | target
  /-- For the cost of the spell that is being cast to be determined and paid. Nothing is owed here. -/
  | pay
  deriving DecidableEq, Repr

/-- What kind of thing a player does. -/
inductive EventKind where
  | pass | play | cast | target | pay | keep | attack | block | assign | discard | concede
  deriving DecidableEq, Repr

/-- The kinds of event that the game takes while it waits for this. A player can concede at any time. -/
@[cites "117.1a" "117.3d" "116.2a" "601.2c" "601.2h" "704.5j" "508.1" "509.1" "510.1c" "514.1" "104.3a"]
def Mode.offers : Mode → List EventKind
  | .priority => [.pass, .play, .cast, .concede]
  | .keep => [.keep, .concede]
  | .attack => [.attack, .concede]
  | .block => [.block, .concede]
  | .assign => [.assign, .concede]
  | .discard => [.discard, .concede]
  | .target => [.target, .concede]
  | .pay => [.pay, .concede]

/-- The chart of casting a spell, which each of them goes through: from what the game waited for, by which event, to what it can wait for next. A spell without targets goes past that question. Once it is cast a player receives priority, which state-based actions come before: so the legend rule can have a question first, or the game be over, here `none`. -/
@[cites "601.2" "601.2a" "601.2c" "601.2f" "601.2h" "601.2i" "117.3c"]
def casting : List (Mode × EventKind × List (Option Mode)) :=
  [(.priority, .cast, [some .target, some .pay]),
    (.target, .target, [some .pay]),
    (.pay, .pay, [some .priority, some .keep, none])]

/-- Where the game stands between events: in a phase or step, waiting, or over. -/
@[cites "104.1"]
inductive Control where
  | at (phase : Phase) (mode : Mode)
  | over
  deriving DecidableEq, Repr

/-- The kinds of event a control state takes: those of what it waits for, but that lands are played in a main phase only. -/
@[cites "305.1"]
def Control.offers : Control → List EventKind
  | .at phase mode => mode.offers.filter fun kind => kind ≠ .play || phase.main
  | .over => []

/-- Every control state. Priority is in every phase and step the game waits in, and with it the choice that can be needed before a player receives it and the questions of casting a spell; each of the other questions is in the one step it belongs to. -/
@[cites "117.3a" "117.5" "117.1a" "508.1" "509.1" "510.1" "514.1" "514.3a"]
def controls : List Control :=
  (Phase.turn.filter Phase.rests).flatMap (fun p =>
      [.at p .priority, .at p .keep, .at p .target, .at p .pay]) ++
    [.at (.combat .declareAttackers) .attack, .at (.combat .declareBlockers) .block,
      .at (.combat .combatDamage) .assign, .at (.ending .cleanup) .discard, .over]

end Magic.Game
