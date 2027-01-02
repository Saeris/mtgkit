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

/-- The steps that are skipped. No creature can be declared as an attacker here, so there are never blockers or combat damage. The draw step is skipped only in one turn of a game of two, which `firstDraw` says this is. -/
@[cites "508.8" "103.8a" "500.11"]
def skipped (firstDraw : Bool) : Phase → Bool
  | .beginning .draw => firstDraw
  | .combat .declareBlockers | .combat .combatDamage => true
  | _ => false

/-- What comes after a phase or step in the same turn: the first that is not skipped. After the cleanup step there is nothing. -/
@[cites "500.1" "500.11"]
def next (firstDraw : Bool) (p : Phase) : Option Phase :=
  ((turn.dropWhile (· ≠ p)).drop 1).find? (!·.skipped firstDraw)

/-- The phases and steps in which the game waits for a player. In the untap step no one receives priority, and the skipped ones never begin. -/
@[cites "502.4" "508.8"]
def rests : Phase → Bool
  | .beginning .untap | .combat .declareBlockers | .combat .combatDamage => false
  | _ => true

/-- All that can begin when a phase or step has ended: what is next in the turn, and after the cleanup step another one or the next turn. -/
@[cites "500.1" "514.3a"]
def successors (p : Phase) : List Phase :=
  turn.filter fun q =>
    p.next false = some q || p.next true = some q ||
      p = .ending .cleanup && (q = .ending .cleanup || q = .beginning .untap)

theorem mem_turn (p : Phase) : p ∈ turn := by
  rcases p with (_ | _ | _) | _ | (_ | _ | _ | _ | _) | _ | (_ | _) <;> decide

/-- What is next is later in the turn, and all between the two is skipped. -/
theorem next_order {firstDraw : Bool} {p q : Phase} (h : p.next firstDraw = some q) :
    turn.idxOf p < turn.idxOf q ∧
      ∀ r ∈ turn, turn.idxOf p < turn.idxOf r → turn.idxOf r < turn.idxOf q →
        r.skipped firstDraw = true := by
  have all : ∀ b ∈ [false, true], ∀ p ∈ turn, ∀ q ∈ turn, p.next b = some q →
      turn.idxOf p < turn.idxOf q ∧ ∀ r ∈ turn, turn.idxOf p < turn.idxOf r →
        turn.idxOf r < turn.idxOf q → r.skipped b = true := by
    decide +kernel
  exact all firstDraw (by cases firstDraw <;> simp) p p.mem_turn q q.mem_turn h

/-- What is next is a phase or step the game waits in. -/
theorem next_rests {firstDraw : Bool} {p q : Phase} (h : p.next firstDraw = some q) :
    q.rests = true := by
  have all : ∀ b ∈ [false, true], ∀ p ∈ turn, ∀ q ∈ turn, p.next b = some q → q.rests = true := by
    decide +kernel
  exact all firstDraw (by cases firstDraw <;> simp) p p.mem_turn q q.mem_turn h

/-- Only the cleanup step is the last. -/
theorem next_none {firstDraw : Bool} {p : Phase} (h : p.next firstDraw = none) :
    p = .ending .cleanup := by
  have all : ∀ b ∈ [false, true], ∀ p ∈ turn, p.next b = none → p = .ending .cleanup := by
    decide +kernel
  exact all firstDraw (by cases firstDraw <;> simp) p p.mem_turn h

end Phase

/-! ## What the game waits for -/

/-- What the game is waiting for in a phase or step that has it wait. -/
inductive Mode where
  /-- For the player with priority. -/
  | priority
  /-- For the choice of the legend rule. -/
  | keep
  /-- For the cards to discard down to the maximum hand size. -/
  | discard
  deriving DecidableEq, Repr

/-- What kind of thing a player does. -/
inductive EventKind where
  | pass | keep | discard | concede
  deriving DecidableEq, Repr

/-- The kinds of event that the game takes while it waits for this. A player can concede at any time. -/
@[cites "117.3d" "704.5j" "514.1" "104.3a"]
def Mode.offers : Mode → List EventKind
  | .priority => [.pass, .concede]
  | .keep => [.keep, .concede]
  | .discard => [.discard, .concede]

/-- Where the game stands between events: in a phase or step, waiting, or over. -/
@[cites "104.1"]
inductive Control where
  | at (phase : Phase) (mode : Mode)
  | over
  deriving DecidableEq, Repr

def Control.offers : Control → List EventKind
  | .at _ mode => mode.offers
  | .over => []

/-- Every control state. Priority, and with it the choice that can be needed before a player receives it, is in every phase and step the game waits in; the discard is in the cleanup step only. -/
@[cites "117.3a" "117.5" "514.1" "514.3a"]
def controls : List Control :=
  (Phase.turn.filter Phase.rests).flatMap (fun p => [.at p .priority, .at p .keep]) ++
    [.at (.ending .cleanup) .discard, .over]

end Magic.Game
