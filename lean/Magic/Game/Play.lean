import Magic.Game.Turn

/-!
# Playing: the turn and priority as a machine

A `Position` is where the game stands, and `Position.step` is what an event does to it: it is performed, with all that the rules then have happen without anyone choosing, up to the next time a player has something to decide; or it is refused, and nothing happens. There is nothing between: it answers for every position and every event. `Position.legal` lists the events it performs.

Nobody can cast, activate, attack or play a land here, and nothing triggers. So the stack is always empty, and when all players have passed in succession the phase or step always ends.
-/

namespace Magic.Game

/-- What the game waits for, and what it has to remember until then. -/
inductive Waiting where
  /-- `player` has priority. If they pass, those of `rest` receive it in that order, and when the last of them has passed all players have passed in succession. -/
  | priority (player : Nat) (rest : List Nat)
  /-- A check for state-based actions needs a choice. `kept` are the choices this check has been given, and `queue` are the players who receive priority after it, in order. -/
  | keep (question : Question) (queue : List Nat) (kept : List Nat)
  /-- The active player has more cards than the maximum hand size, and has chosen these to discard so far. -/
  | discard (chosen : List Nat)
  | over
  deriving DecidableEq, Repr

structure Position where
  state : State
  /-- Which turn of the game it is, counted from 1. -/
  turn : Nat
  /-- Whose turn it is. They may have left the game: the turn goes on without them. -/
  active : Nat
  phase : Phase
  waiting : Waiting
  deriving DecidableEq, Repr

inductive Event where
  | pass (player : Nat)
  /-- The player's answer to the legend rule: this is the one they keep. -/
  | keep (player : Nat) (object : Nat)
  /-- The player chooses a card to discard. Those chosen are discarded together once there are enough. -/
  | discard (player : Nat) (card : Nat)
  | concede (player : Nat)
  deriving DecidableEq, Repr

def Event.kind : Event → EventKind
  | .pass _ => .pass
  | .keep .. => .keep
  | .discard .. => .discard
  | .concede _ => .concede

/-- Why an event is not performed. -/
inductive Refusal where
  /-- The game is over. -/
  | over
  /-- The player is not in the game. -/
  | notPlaying
  /-- The player does not have priority. -/
  | notPriority
  /-- Nobody asked the player for this. -/
  | notAsked
  /-- They were asked, and this is not one of the answers. -/
  | notOffered
  deriving DecidableEq, Repr

/-- A point in the game's turns. -/
structure Moment where
  turn : Nat
  phase : Phase
  deriving DecidableEq, Repr

/-- What happened, in order. -/
inductive Did where
  | began (moment : Moment) (active : Nat)
  | untapped (objects : List Nat)
  /-- The card in hand, by its new identity, or none if the library was empty. -/
  | drew (player : Nat) (card : Option Nat)
  /-- One round of state-based actions. -/
  | performed (round : List Performed)
  | discarded (player : Nat) (cards : List Nat)
  /-- Damage was removed from these. -/
  | healed (objects : List Nat)
  | conceded (player : Nat)
  deriving DecidableEq, Repr

/-- What happened, and the position it led to. -/
abbrev Step := List Did × Position

def after (did : List Did) (s : Step) : Step := (did ++ s.1, s.2)

namespace Position

def mode (g : Position) : Option Mode :=
  match g.waiting with
  | .priority .. => some .priority
  | .keep .. => some .keep
  | .discard _ => some .discard
  | .over => none

/-- The control state the position is in. -/
def control (g : Position) : Control :=
  match g.mode with
  | some mode => .at g.phase mode
  | none => .over

def moment (g : Position) : Moment := ⟨g.turn, g.phase⟩

/-! ## Receiving priority -/

/-- Which choice to ask for first, where several players have one to make: the active player's, and then in turn order. -/
@[cites "101.4"]
def firstQuestion (p : Pending) (kept : List Nat) (active : Nat) : Question :=
  ((p.state.turnOrder active).findSome? fun player =>
    (questions ⟨kept⟩ p.state).find? (·.player = player)).getD p.question

/-- Who receives priority, in order, after players may have left the game. If one has, those who passed are asked again. -/
@[cites "800.4a" "117.4"]
def requeue (before after : State) (queue : List Nat) : List Nat :=
  if after.playing.map Player.id = before.playing.map Player.id then queue
  else after.turnOrder (queue.headD 0)

/-- The first of `queue` would receive priority. State-based actions are performed first, until none applies, and if that needs a choice the game waits for it. -/
@[cites "117.5" "704.3" "704.5j"]
def receive (g : Position) (queue kept : List Nat) : Step :=
  match settle ⟨kept⟩ g.state with
  | .error p =>
    (p.rounds.map .performed, { g with
      state := p.state
      waiting := .keep (firstQuestion p kept g.active) (requeue g.state p.state queue) kept })
  | .ok (rounds, state) =>
    (rounds.map .performed, { g with
      state
      waiting := if state.over then .over else
        match requeue g.state state queue with
        | player :: rest => .priority player rest
        | [] => .over })

/-- The active player would receive priority, or if they have left the game the next player in turn order. -/
@[cites "117.3a" "800.4j"]
def receiveActive (g : Position) : Step := g.receive (g.state.turnOrder g.active) []

/-! ## Phases and steps -/

/-- `objects` by identity, as something that happened to them, if there are any. -/
def having (did : List Nat → Did) (objects : List Nat) : List Did :=
  if objects = [] then [] else [did objects]

/-- A turn begins: the active player untaps their permanents, and no one receives priority before the upkeep step. -/
@[cites "502.3" "502.4" "500.3" "503.1"]
def startTurn (g : Position) : Step :=
  let untaps := (g.state.permanents.filter fun o => o.tapped ∧ o.controller = g.active).map Object.id
  let g := { g with state := g.state.untap g.active, phase := .beginning .upkeep }
  after (.began ⟨g.turn, .beginning .untap⟩ g.active :: having .untapped untaps ++
    [.began g.moment g.active]) g.receiveActive

/-- The next player in turn order takes the next turn. -/
@[cites "102.1" "800.4k"]
def nextTurn (g : Position) : Step :=
  let active := ((g.state.turnOrder g.active).find? (· ≠ g.active)).getD g.active
  { g with turn := g.turn + 1, active }.startTurn

/-- The rest of the cleanup step, once the hand is small enough: damage is removed, and then the turn ends, unless there are state-based actions to perform. Then players do receive priority. -/
@[cites "514.2" "514.3" "514.3a"]
def finish (g : Position) : Step :=
  let hurt := (g.state.permanents.filter fun o => o.damage ≠ 0).map Object.id
  let g := { g with state := g.state.heal }
  after (having .healed hurt) <|
    if applicable {} g.state = [] then { g with state := g.state.checked }.nextTurn
    else g.receiveActive

/-- How many cards a player has in hand over the maximum hand size. -/
@[cites "402.2"]
def excess (s : State) (player : Nat) : Nat := (s.hand player).length - 7

/-- The active player has chosen to discard these. If they are enough they are discarded, and the cleanup step goes on. -/
@[cites "514.1" "402.2"]
def tidy (g : Position) (chosen : List Nat) : Step :=
  if excess g.state g.active ≤ chosen.length then
    after (having (.discarded g.active) chosen) { g with state := g.state.discard chosen }.finish
  else ([], { g with waiting := .discard chosen })

/-- A phase or step begins. Its turn-based actions come first, and then the active player receives priority. Those that the state has no means to perform are left out. -/
@[cites "703.3" "504.1" "504.2" "505.6" "507.2" "508.2" "511.1" "513.1" "514.1"]
def enter (g : Position) (phase : Phase) : Step :=
  let g := { g with phase }
  match phase with
  | .beginning .untap => g.startTurn
  | .beginning .draw =>
    if g.state.playing.any (·.id = g.active) then
      let card := (g.state.library g.active).head?.map fun _ => g.state.next
      after [.began g.moment g.active, .drew g.active card]
        { g with state := g.state.draw g.active }.receiveActive
    else after [.began g.moment g.active] g.receiveActive
  | .ending .cleanup => after [.began g.moment g.active] (g.tidy [])
  | _ => after [.began g.moment g.active] g.receiveActive

/-- Whether this is the turn of a two-player game that has no draw step. -/
@[cites "103.8a"]
def firstDraw (g : Position) : Bool := g.turn = 1 ∧ g.state.players.length = 2

/-- All players have passed in succession, with the stack empty: the phase or step ends and the next begins. After a cleanup step in which players had priority there is another. -/
@[cites "117.4" "500.2" "514.3a"]
def advance (g : Position) : Step :=
  g.enter ((g.phase.next g.firstDraw).getD (.ending .cleanup))

/-- The game at the beginning of a phase or step. -/
def begin (state : State) (turn active : Nat) (phase : Phase) : Step :=
  let g : Position := { state, turn, active, phase, waiting := .over }
  if state.over then ([], g) else g.enter phase

/-! ## Conceding -/

/-- The player leaves the game, at once and with what is theirs. This is no state-based action, and no check. -/
@[cites "104.3a" "104.5" "800.4a"]
def _root_.Magic.Game.State.concede (s : State) (player : Nat) : State :=
  State.place { s with players := s.players.map (outcome [.lose player]) } (departure [.lose player])

/-- A player concedes. If they had priority, the next player would receive it. If another player has it, they keep it. Either way, those who had passed are asked again. -/
@[cites "104.3a" "104.2a" "800.4a" "800.4j" "117.4"]
def concede (g : Position) (player : Nat) : Step :=
  let state := g.state.concede player
  let g' := { g with state }
  after [.conceded player] <|
    if state.over then ([], { g' with waiting := .over }) else
    match g.waiting with
    | .priority holder _ =>
      if player = holder then g'.receive (state.turnOrder holder) []
      else ([], { g' with waiting := .priority holder (state.turnOrder holder).tail })
    | .keep _ queue kept => g'.receive (state.turnOrder (queue.headD 0)) kept
    | .discard chosen => if player = g.active then g'.tidy [] else ([], { g' with waiting := .discard chosen })
    | .over => ([], g')

/-! ## Events -/

/-- What an event does: it is performed, or refused with the reason. -/
@[cites "117.3d" "117.4" "704.5j" "514.1" "104.3a"]
def step (g : Position) (e : Event) : Except Refusal Step :=
  match g.waiting, e with
  | .over, _ => .error .over
  | _, .concede player =>
    if player ∈ g.state.playing.map Player.id then .ok (g.concede player) else .error .notPlaying
  | .priority holder rest, .pass player =>
    if player = holder then
      .ok (match rest with
        | [] => g.advance
        | _ => g.receive rest [])
    else .error .notPriority
  | _, .pass _ => .error .notPriority
  | .keep question queue kept, .keep player object =>
    if player ≠ question.player then .error .notAsked
    else if object ∈ question.among then
      .ok (g.receive queue (object :: kept.filter (· ∉ question.among)))
    else .error .notOffered
  | .discard chosen, .discard player card =>
    if player ≠ g.active then .error .notAsked
    else if card ∈ (g.state.hand g.active).map Object.id ∧ card ∉ chosen then
      .ok (g.tidy (card :: chosen))
    else .error .notOffered
  | _, _ => .error .notAsked

/-- The events that can be performed now. -/
@[cites "117.3d" "704.5j" "514.1" "104.3a"]
def legal (g : Position) : List Event :=
  let concessions := g.state.playing.map (Event.concede ·.id)
  match g.waiting with
  | .over => []
  | .priority holder _ => .pass holder :: concessions
  | .keep question _ _ => question.among.map (.keep question.player) ++ concessions
  | .discard chosen =>
    (((g.state.hand g.active).map Object.id).filter (· ∉ chosen)).map (.discard g.active) ++
      concessions

/-- Events one after another: what happened at each and the position at the end, or the first refusal. -/
def run (g : Position) : List Event → Except Refusal Step
  | [] => .ok ([], g)
  | e :: later =>
    match g.step e with
    | .error refusal => .error refusal
    | .ok (did, g') =>
      match g'.run later with
      | .error refusal => .error refusal
      | .ok s => .ok (after did s)

end Position

end Magic.Game
