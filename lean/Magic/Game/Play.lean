import Magic.Game.Spells
import Magic.Game.Turn

/-!
# Playing: the turn and priority as a machine

A `Position` is where the game stands, and `Position.step` is what an event does to it: it is performed, with all that the rules then have happen without anyone choosing, up to the next time a player has something to decide; or it is refused, and nothing happens. There is nothing between: it answers for every position and every event. `Position.legal` lists what it performs: each event, or where there can be too many, an offer that says what each creature can do or each target can be.

Players play lands and cast spells. Nothing has an ability, so nothing else is activated, and nothing triggers. A spell costs nothing here, but its casting does stop where the cost is paid.
-/

namespace Magic.Game

/-- A spell that is being cast. -/
@[cites "601.2" "734.1"]
structure Casting where
  player : Nat
  /-- What the card is on the stack. -/
  spell : Nat
  /-- The targets it asks for. -/
  wants : List Want
  /-- The state before its casting was proposed, for if it cannot be completed. -/
  before : State
  deriving DecidableEq, Repr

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
  /-- The player casting a spell chooses its targets, and there is at least one for each that it wants. -/
  | target (casting : Casting)
  /-- The player casting a spell pays for it. -/
  | pay (casting : Casting)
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
  /-- How many lands the active player has played this turn. -/
  lands : Nat := 0
  deriving DecidableEq, Repr

inductive Event where
  | pass (player : Nat)
  /-- The player plays a land from their hand. -/
  | play (player : Nat) (card : Nat)
  /-- The player begins to cast a card from their hand. -/
  | cast (player : Nat) (card : Nat)
  /-- The player chooses all targets of the spell they are casting, one for each that it wants, in order. -/
  | target (player : Nat) (chosen : List Host)
  /-- The player pays for the spell they are casting. -/
  | pay (player : Nat)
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
  | .play .. => .play
  | .cast .. => .cast
  | .target .. => .target
  | .pay _ => .pay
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
  /-- Any choice of one from each list, in order. -/
  | target (player : Nat) (may : List (List Host))
  deriving DecidableEq, Repr

/-- Whether an event is one of those offered. It reads the offer and the event, and nothing of the game. -/
def Offer.admits : Offer → Event → Bool
  | .event offered, e => e = offered
  | .attack player may, .attack player' declared => player' = player ∧ may.admit declared
  | .block player may, .block player' declared => player' = player ∧ may.admit declared
  | .assign player divide, .assign player' shares => player' = player ∧ admitShares divide shares
  | .target player may, .target player' chosen => player' = player ∧ admitTargets may chosen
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
  /-- They were asked, and this is not one of the answers: a declaration, a division or a choice of targets that is not legal is none, and neither is a card that cannot be played or cast now. -/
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
  /-- The land is on the battlefield, as this permanent. -/
  | played (player card permanent : Nat)
  /-- The card is on the stack, as this spell, and its casting has begun. -/
  | proposed (player card spell : Nat)
  | targeted (player spell : Nat) (chosen : List Host)
  /-- It is paid for, and cast. -/
  | cast (player spell : Nat)
  /-- It could not be cast, and is the card in hand that it was. -/
  | undone (player spell : Nat)
  /-- It was on top of the stack when all had passed, and this came of it. -/
  | resolved (spell : Nat) (came : Resolution)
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
  | .target _ => some .target
  | .pay _ => some .pay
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

/-! ## Playing a land -/

/-- Whether a player can do what is done only in their own main phase while the stack is empty. That they have priority is asked where this is used. -/
@[cites "307.5" "117.1a" "305.1"]
def AtLeisure (g : Position) (player : Nat) : Prop :=
  player = g.active ∧ g.phase.main ∧ g.state.stack = []

instance (g : Position) (player : Nat) : Decidable (g.AtLeisure player) :=
  inferInstanceAs (Decidable (_ ∧ _))

/-- Whether a card in hand is a land that can be played now: one a turn. -/
@[cites "116.2a" "305.1" "305.2" "305.2a" "305.3"]
def Playable (g : Position) (player : Nat) (o : Object) : Prop :=
  o.is .land ∧ g.AtLeisure player ∧ g.lands < 1

instance (g : Position) (player : Nat) (o : Object) : Decidable (g.Playable player o) :=
  inferInstanceAs (Decidable (_ ∧ _))

/-- The land is put onto the battlefield, and the player receives priority again. -/
@[cites "116.2a" "116.3" "305.1" "305.2a"]
def play (g : Position) (player card : Nat) : Step :=
  after [.played player card g.state.next] <|
    { g with
      state := g.state.put card .battlefield fun o => { o with controller := player, sick := true }
      lands := g.lands + 1 }.receive (g.state.turnOrder player) []

/-! ## Casting a spell -/

/-- Whether a card in hand can be cast now: an instant at any time the player has priority, anything else when they are at leisure. A spell that wants a target for which there is nothing cannot be: its casting could only be undone. -/
@[cites "117.1a" "302.1" "304.1" "307.1" "601.3" "601.2c" "205.4e"]
def Castable (g : Position) (player : Nat) (o : Object) : Prop :=
  o.isCastable ∧ (o.is .instant ∨ g.AtLeisure player) ∧ g.state.Allows player o ∧
    ∀ want ∈ o.wants, g.state.targets want ≠ []

instance (g : Position) (player : Nat) (o : Object) : Decidable (g.Castable player o) :=
  inferInstanceAs (Decidable (_ ∧ _ ∧ _ ∧ _))

/-- The next question of casting a spell. Its targets come first: if there is nothing left for one of them, the casting is undone, and the player who had priority before it has it again. Without targets it is the cost. -/
@[cites "601.2c" "601.2f" "734.1"]
def askTargets (g : Position) (casting : Casting) : Step :=
  if casting.wants = [] then ([], { g with waiting := .pay casting })
  else if ∀ want ∈ casting.wants, g.state.targets want ≠ [] then
    ([], { g with waiting := .target casting })
  else ([.undone casting.player casting.spell], { g with
    state := casting.before
    waiting := .priority casting.player (casting.before.turnOrder casting.player).tail })

/-- The card is put on the stack. -/
@[cites "601.2a" "601.2c"]
def propose (g : Position) (player : Nat) (o : Object) : Step :=
  after [.proposed player o.id g.state.next] <|
    { g with state := g.state.propose o.id player }.askTargets
      { player, spell := g.state.next, wants := o.wants, before := g.state }

/-- The targets are chosen, and the cost is next. -/
@[cites "601.2c" "601.2f"]
def target (g : Position) (casting : Casting) (chosen : List Host) : Step :=
  ([.targeted casting.player casting.spell chosen], { g with
    state := g.state.aim casting.spell chosen
    waiting := .pay casting })

/-- The cost is paid, which is none here, and the spell is cast. Its controller receives priority. -/
@[cites "601.2h" "601.2i" "117.3c"]
def cast (g : Position) (casting : Casting) : Step :=
  after [.cast casting.player casting.spell] (g.receive (g.state.turnOrder casting.player) [])

/-! ## Resolving -/

/-- All players have passed in succession, with this spell on top of the stack: it resolves, and then the active player would receive priority. -/
@[cites "117.4" "405.5" "608.1" "117.3b"]
def resolve (g : Position) (spell : Object) : Step :=
  let (came, state) := g.state.resolve spell
  after [.resolved spell.id came] { g with state }.receiveActive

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

/-- A turn begins: the active player has played no land in it, they untap their permanents, and no one receives priority before the upkeep step. -/
@[cites "502.3" "502.4" "500.3" "503.1" "305.2"]
def startTurn (g : Position) : Step :=
  let untaps := (g.state.permanents.filter fun o => o.tapped ∧ o.controller = g.active).map Object.id
  let g := { g with state := g.state.untap g.active, phase := .beginning .upkeep, lands := 0 }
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

/-- All players have passed in succession: the spell on top of the stack resolves, and only if there is none does the phase or step end. -/
@[cites "117.4" "405.5" "500.2"]
def proceed (g : Position) : Step :=
  match g.state.stack with
  | [] => g.advance
  | spell :: _ => g.resolve spell

/-- The game at the beginning of a phase or step. -/
def begin (state : State) (turn active : Nat) (phase : Phase) : Step :=
  let g : Position := { state, turn, active, phase, waiting := .over }
  if state.over then ([], g) else g.enter phase

/-! ## Conceding -/

/-- The player leaves the game, at once and with what is theirs. This is no state-based action, and no check. -/
@[cites "104.3a" "104.5" "800.4a"]
def _root_.Magic.Game.State.concede (s : State) (player : Nat) : State :=
  State.place { s with players := s.players.map (outcome [.lose player]) } (departure [.lose player])

/-- The casting, when another player has left the game. If it is undone they have left all the same. -/
@[cites "734.1" "800.4a"]
def _root_.Magic.Game.Casting.without (casting : Casting) (player : Nat) : Casting :=
  { casting with before := casting.before.concede player }

/-- A player concedes. If they had priority, the next player would receive it. If another player has it, they keep it. Either way, those who had passed are asked again. Whoever is asked something in combat is asked again too, if they are still there and there still is something to ask: creatures may have left. So is a player choosing the targets of a spell. If the player casting a spell leaves, so does the spell, and the next player receives priority. -/
@[cites "104.3a" "104.2a" "800.4a" "800.4j" "117.4" "601.2c" "734.1"]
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
    | .target casting =>
      if player = casting.player then g'.receive (state.turnOrder player) []
      else g'.askTargets (casting.without player)
    | .pay casting =>
      if player = casting.player then g'.receive (state.turnOrder player) []
      else ([], { g' with waiting := .pay (casting.without player) })
    | .discard chosen => if player = g.active then g'.tidy [] else ([], { g' with waiting := .discard chosen })
    | .over => ([], g')

/-! ## Events -/

/-- What an event does: it is performed, or refused with the reason. -/
@[cites "117.1a" "116.2a" "601.2" "608.1" "117.3d" "117.4" "704.5j" "508.1" "509.1" "510.1e" "514.1" "104.3a"]
def step (g : Position) (e : Event) : Except Refusal Step :=
  match g.waiting, e with
  | .over, _ => .error .over
  | _, .concede player =>
    if player ∈ g.state.playing.map Player.id then .ok (g.concede player) else .error .notPlaying
  | .priority holder rest, .pass player =>
    if player = holder then
      .ok (match rest with
        | [] => g.proceed
        | _ => g.receive rest [])
    else .error .notPriority
  | .priority holder _, .play player card =>
    if player ≠ holder then .error .notPriority
    else if ∃ o ∈ g.state.hand player, o.id = card ∧ g.Playable player o then
      .ok (g.play player card)
    else .error .notOffered
  | .priority holder _, .cast player card =>
    if player ≠ holder then .error .notPriority
    else ((g.state.hand player).find? fun o => o.id = card ∧ g.Castable player o).elim
      (.error .notOffered) fun o => .ok (g.propose player o)
  | _, .pass _ | _, .play .. | _, .cast .. => .error .notPriority
  | .target casting, .target player chosen =>
    if player ≠ casting.player then .error .notAsked
    else if g.state.TargetsLegal casting.wants chosen then .ok (g.target casting chosen)
    else .error .notOffered
  | .pay casting, .pay player =>
    if player ≠ casting.player then .error .notAsked else .ok (g.cast casting)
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
@[cites "117.1a" "116.2a" "601.2c" "601.2h" "117.3d" "704.5j" "508.1" "509.1" "510.1c" "514.1" "104.3a"]
def legal (g : Position) : List Offer :=
  let concessions := g.state.playing.map (Offer.event <| .concede ·.id)
  match g.waiting with
  | .over => []
  | .priority holder _ =>
    let hand := g.state.hand holder
    .event (.pass holder) ::
      ((hand.filter (g.Playable holder ·)).map (.event <| .play holder ·.id) ++
        (hand.filter (g.Castable holder ·)).map (.event <| .cast holder ·.id) ++ concessions)
  | .target casting =>
    .target casting.player (casting.wants.map g.state.targets) :: concessions
  | .pay casting => .event (.pay casting.player) :: concessions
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
