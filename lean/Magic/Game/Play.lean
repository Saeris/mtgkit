import Magic.Game.Combat
import Magic.Game.Turn

/-!
# Playing: the turn and priority as a machine

A `Position` is where the game stands, and `Position.step` is what an event does to it: it is performed, with all that the rules then have happen without anyone choosing, up to the next time a player has something to decide; or it is refused, and nothing happens. There is nothing between: it answers for every position and every event. `Position.legal` lists what it performs: each event, or where there can be too many, an offer that says what each creature can do.

Nobody can cast, activate or play a land here, and nothing triggers. So the stack is always empty, and when all players have passed in succession the phase or step always ends.
-/

namespace Magic.Game

/-- What the game waits for, and what it has to remember until then. -/
inductive Waiting where
  /-- `player` has priority. If they pass, those of `rest` receive it in that order, and when the last of them has passed all players have passed in succession. -/
  | priority (player : Nat) (rest : List Nat)
  /-- A check for state-based actions needs a choice. `kept` are the choices this check has been given, and `queue` are the players who receive priority after it, in order. -/
  | keep (question : Question) (queue : List Nat) (kept : List Nat)
  /-- The active player declares attackers, and has at least one creature that can attack. -/
  | attack
  /-- `player` declares blockers, and has at least one creature that can block. Those of `later` who are attacked follow in that order. -/
  | block (player : Nat) (later : List Nat)
  /-- The active player has damage to divide. -/
  | assign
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
  /-- The attacks of this combat, from the declaration of attackers to the end of the phase. -/
  attacks : List Attack := []
  deriving DecidableEq, Repr

inductive Event where
  | pass (player : Nat)
  /-- The player's answer to the legend rule: this is the one they keep. -/
  | keep (player : Nat) (object : Nat)
  /-- The player chooses a card to discard. Those chosen are discarded together once there are enough. -/
  | discard (player : Nat) (card : Nat)
  /-- The player declares all their attackers, each with the player it attacks. -/
  | attack (player : Nat) (attackers : Declaration)
  /-- The player declares all their blockers, each with the attacker it blocks. -/
  | block (player : Nat) (blockers : Declaration)
  /-- The player divides the damage of each attacker that two or more creatures block. -/
  | assign (player : Nat) (shares : List Share)
  | concede (player : Nat)
  deriving DecidableEq, Repr

def Event.kind : Event → EventKind
  | .pass _ => .pass
  | .keep .. => .keep
  | .discard .. => .discard
  | .attack .. => .attack
  | .block .. => .block
  | .assign .. => .assign
  | .concede _ => .concede

/-- What a player can do: one event, or any of those that fit. Every set of the creatures that can attack is a declaration, so there are as many as subsets, and the offer lists the creatures. -/
inductive Offer where
  | event (event : Event)
  /-- Any declaration that gives each of its creatures a player it can attack. -/
  | attack (player : Nat) (may : Options)
  /-- Any declaration that gives each of its creatures an attacker it can block. -/
  | block (player : Nat) (may : Options)
  /-- Any shares that divide the whole damage of each attacker among the creatures blocking it. -/
  | assign (player : Nat) (divide : List Division)
  deriving DecidableEq, Repr

/-- Whether an event is one of those offered. It reads the offer and the event, and nothing of the game. -/
def Offer.admits : Offer → Event → Bool
  | .event offered, e => e = offered
  | .attack player may, .attack player' declared => player' = player ∧ may.admit declared
  | .block player may, .block player' declared => player' = player ∧ may.admit declared
  | .assign player divide, .assign player' shares => player' = player ∧ admitShares divide shares
  | _, _ => false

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
  /-- They were asked, and this is not one of the answers: a declaration or a division that is not legal is none. -/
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
  | attacked (player : Nat) (attackers : Declaration)
  | blocked (player : Nat) (blockers : Declaration)
  /-- All combat damage, at once. -/
  | dealt (damage : List Damage)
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
  | .attack => some .attack
  | .block .. => some .block
  | .assign => some .assign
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

/-! ## Combat -/

/-- The active player is to declare attackers. If no creature of theirs can attack there is one declaration, of none, and they are not asked. Then the step goes on to priority. -/
@[cites "508.1" "508.2" "800.4j"]
def askAttack (g : Position) : Step :=
  if g.active ∈ g.state.playing.map Player.id ∧ g.state.mayAttack g.active ≠ [] then
    ([], { g with waiting := .attack })
  else g.receiveActive

/-- The attackers are declared, and tapped. -/
@[cites "508.1f" "508.1k" "508.2"]
def attack (g : Position) (declared : Declaration) : Step :=
  after [.attacked g.active declared] { g with
    state := g.state.tap (declared.map Prod.fst)
    attacks := attacking declared }.receiveActive

/-- Each of these players is to declare blockers, one after another. One who has no creature that can block anything is not asked. Then the active player receives priority. -/
@[cites "509.1" "509.2" "802.4"]
def askBlocks (g : Position) : List Nat → Step
  | [] => g.receiveActive
  | player :: later =>
    if player ∈ g.state.playing.map Player.id ∧ g.state.mayBlock g.attacks player ≠ [] then
      ([], { g with waiting := .block player later })
    else g.askBlocks later

/-- The players who are attacked, in the order in which they declare blockers. -/
@[cites "802.4" "101.4"]
def defenders (g : Position) : List Nat :=
  (g.state.turnOrder g.active).filter fun p => g.attacks.any (·.defender = p)

/-- A player's blockers are declared, and the next player is asked. -/
@[cites "509.1g" "802.4"]
def block (g : Position) (player : Nat) (later : List Nat) (declared : Declaration) : Step :=
  after [.blocked player declared]
    ({ g with attacks := Game.blocked g.attacks declared }.askBlocks later)

/-- All combat damage is assigned, as these shares have it where there was a choice, and dealt at once. Then the active player would receive priority, and the check before that is the first to see what it did. -/
@[cites "510.1" "510.2" "510.3"]
def strike (g : Position) (shares : List Share) : Step :=
  let dealt := g.state.assigned g.attacks shares
  after (if dealt = [] then [] else [.dealt dealt])
    { g with state := g.state.deal dealt }.receiveActive

/-- Combat damage is to be assigned. Where no attacker's can be divided there is one way to, and nobody is asked. A defending player never is: a creature blocks one attacker. -/
@[cites "510.1" "510.1c" "510.1d"]
def askDamage (g : Position) : Step :=
  if g.state.divisions g.attacks = [] then g.strike [] else ([], { g with waiting := .assign })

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
@[cites "703.3" "504.1" "504.2" "505.6" "507.2" "508.1" "509.1" "510.1" "511.1" "513.1" "514.1"]
def enter (g : Position) (phase : Phase) : Step :=
  let g := { g with phase, attacks := if phase.fights then g.attacks else [] }
  match phase with
  | .beginning .untap => g.startTurn
  | .beginning .draw =>
    if g.state.playing.any (·.id = g.active) then
      let card := (g.state.library g.active).head?.map fun _ => g.state.next
      after [.began g.moment g.active, .drew g.active card]
        { g with state := g.state.draw g.active }.receiveActive
    else after [.began g.moment g.active] g.receiveActive
  | .combat .declareAttackers => after [.began g.moment g.active] g.askAttack
  | .combat .declareBlockers => after [.began g.moment g.active] (g.askBlocks g.defenders)
  | .combat .combatDamage => after [.began g.moment g.active] g.askDamage
  | .ending .cleanup => after [.began g.moment g.active] (g.tidy [])
  | _ => after [.began g.moment g.active] g.receiveActive

/-- What is skipped this turn: the draw step of the first turn of a two-player game, and what follows the declaration of attackers if there were none. -/
@[cites "103.8a" "508.8"]
def skips (g : Position) : Phase.Skips where
  draw := g.turn = 1 ∧ g.state.players.length = 2
  fight := g.attacks = []

/-- All players have passed in succession, with the stack empty: the phase or step ends and the next begins. After a cleanup step in which players had priority there is another. -/
@[cites "117.4" "500.2" "514.3a"]
def advance (g : Position) : Step :=
  g.enter ((g.phase.next g.skips).getD (.ending .cleanup))

/-- The game at the beginning of a phase or step. -/
def begin (state : State) (turn active : Nat) (phase : Phase) : Step :=
  let g : Position := { state, turn, active, phase, waiting := .over }
  if state.over then ([], g) else g.enter phase

/-! ## Conceding -/

/-- The player leaves the game, at once and with what is theirs. This is no state-based action, and no check. -/
@[cites "104.3a" "104.5" "800.4a"]
def _root_.Magic.Game.State.concede (s : State) (player : Nat) : State :=
  State.place { s with players := s.players.map (outcome [.lose player]) } (departure [.lose player])

/-- A player concedes. If they had priority, the next player would receive it. If another player has it, they keep it. Either way, those who had passed are asked again. Whoever is asked something in combat is asked again too, if they are still there and there still is something to ask: creatures may have left. -/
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
    | .attack => g'.askAttack
    | .block defender later => g'.askBlocks (defender :: later)
    | .assign => g'.askDamage
    | .discard chosen => if player = g.active then g'.tidy [] else ([], { g' with waiting := .discard chosen })
    | .over => ([], g')

/-! ## Events -/

/-- What an event does: it is performed, or refused with the reason. -/
@[cites "117.3d" "117.4" "704.5j" "508.1" "509.1" "510.1e" "514.1" "104.3a"]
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
  | .attack, .attack player declared =>
    if player ≠ g.active then .error .notAsked
    else if g.state.AttackLegal g.active declared then .ok (g.attack declared)
    else .error .notOffered
  | .block defender later, .block player declared =>
    if player ≠ defender then .error .notAsked
    else if g.state.BlockLegal g.attacks defender declared then
      .ok (g.block defender later declared)
    else .error .notOffered
  | .assign, .assign player shares =>
    if player ≠ g.active then .error .notAsked
    else if g.state.DivisionLegal g.attacks shares then .ok (g.strike shares)
    else .error .notOffered
  | _, _ => .error .notAsked

/-- What can be done now. -/
@[cites "117.3d" "704.5j" "508.1" "509.1" "510.1c" "514.1" "104.3a"]
def legal (g : Position) : List Offer :=
  let concessions := g.state.playing.map (Offer.event <| .concede ·.id)
  match g.waiting with
  | .over => []
  | .priority holder _ => .event (.pass holder) :: concessions
  | .keep question _ _ => question.among.map (.event <| .keep question.player ·) ++ concessions
  | .attack => .attack g.active (g.state.mayAttack g.active) :: concessions
  | .block player _ => .block player (g.state.mayBlock g.attacks player) :: concessions
  | .assign => .assign g.active (g.state.divisions g.attacks) :: concessions
  | .discard chosen =>
    (((g.state.hand g.active).map Object.id).filter (· ∉ chosen)).map
      (.event <| .discard g.active ·) ++ concessions

/-- Whether an event is offered: whether it can be performed now. -/
def permits (g : Position) (e : Event) : Bool := g.legal.any (·.admits e)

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
