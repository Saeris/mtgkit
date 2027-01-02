import Magic.Game.Json
import Magic.Game.Play

/-!
# A game played, as JSON

The way in and out of `play`, and not proved. A phase is written as the name of the phase, or as the phase with the step of it the turn is in: `"precombatMain"`, `{ "beginning": "upkeep" }`.
-/

namespace Magic.Game

open Lean

deriving instance FromJson, ToJson for Beginning, Combat, Ending
deriving instance ToJson for Mode, EventKind, Refusal, Attack, Division, Damage
deriving instance FromJson, ToJson for Share

instance : ToJson Phase where
  toJson
    | .beginning step => json% { beginning: $step }
    | .precombatMain => "precombatMain"
    | .combat step => json% { combat: $step }
    | .postcombatMain => "postcombatMain"
    | .ending step => json% { ending: $step }

instance : FromJson Phase where
  fromJson? json :=
    match Phase.turn.find? (toJson · == json) with
    | some phase => pure phase
    | none => throw s!"there is no phase {json.compress}"

/-- A declaration, `verb` being what its creatures do: `[{ "creature": 1, "attacks": 2 }]`. -/
private def declarationTo (verb : String) (declared : Declaration) : Json :=
  toJson <| declared.map fun d => Json.mkObj [("creature", toJson d.1), (verb, toJson d.2)]

private def declarationFrom (json : Json) (name verb : String) : Except String Declaration := do
  (← need (List Json) json name).mapM fun json => do
    only json ["creature", verb]
    return (← need Nat json "creature", ← need Nat json verb)

instance : ToJson Event where
  toJson
    | .pass player => json% { player: $player, does: "pass" }
    | .keep player object => json% { player: $player, does: "keep", object: $object }
    | .discard player card => json% { player: $player, does: "discard", object: $card }
    | .attack player declared =>
      json% { player: $player, does: "attack", attackers: $(declarationTo "attacks" declared) }
    | .block player declared =>
      json% { player: $player, does: "block", blockers: $(declarationTo "blocks" declared) }
    | .assign player shares => json% { player: $player, does: "assign", shares: $shares }
    | .concede player => json% { player: $player, does: "concede" }

instance : FromJson Event where
  fromJson? json := do
    let player ← need Nat json "player"
    let whole (event : Event) := do only json ["player", "does"]; pure event
    let named (event : Nat → Event) := do
      only json ["player", "does", "object"]
      event <$> need Nat json "object"
    match ← need String json "does" with
    | "pass" => whole (.pass player)
    | "concede" => whole (.concede player)
    | "keep" => named (.keep player)
    | "discard" => named (.discard player)
    | "attack" =>
      only json ["player", "does", "attackers"]
      return .attack player (← declarationFrom json "attackers" "attacks")
    | "block" =>
      only json ["player", "does", "blockers"]
      return .block player (← declarationFrom json "blockers" "blocks")
    | "assign" =>
      only json ["player", "does", "shares"]
      let shares ← need (List Json) json "shares"
      shares.forM (only · ["attacker", "blocker", "amount"])
      return .assign player (← need (List Share) json "shares")
    | does => throw s!"there is no event {does}"

/-- An offer of one event is written as the event. One of many has its creatures in `may`, each with all it can attack or block, or in `divide` the damage to be divided. -/
instance : ToJson Offer where
  toJson :=
    let may (verb : String) (options : Options) : Json :=
      toJson <| options.map fun o => Json.mkObj [("creature", toJson o.1), (verb, toJson o.2)]
    fun
    | .event event => toJson event
    | .attack player options =>
      json% { player: $player, does: "attack", may: $(may "attacks" options) }
    | .block player options =>
      json% { player: $player, does: "block", may: $(may "blocks" options) }
    | .assign player divide => json% { player: $player, does: "assign", divide: $divide }

/-- The rule by which a phase or step is where it is in the turn. -/
def Phase.cite : Phase → Citation
  | .beginning _ => cr!"501.1"
  | .precombatMain | .postcombatMain => cr!"505.1"
  | .combat _ => cr!"506.1"
  | .ending _ => cr!"512.1"

instance : ToJson Did where
  toJson did :=
    let by' (cite : Citation) (does : String) (more : List (String × Json)) : Json :=
      .mkObj (("rule", toString cite.rule) :: ("does", does) :: more)
    match did with
    | .began moment active => by' moment.phase.cite "begin"
        [("turn", toJson moment.turn), ("phase", toJson moment.phase), ("active", toJson active)]
    | .untapped objects => by' cr!"502.3" "untap" [("objects", toJson objects)]
    | .drew player card => by' cr!"504.1" "draw" [("player", toJson player), ("object", toJson card)]
    | .attacked player declared => by' cr!"508.1" "attack"
        [("player", toJson player), ("attackers", declarationTo "attacks" declared)]
    | .blocked player declared => by' cr!"509.1" "block"
        [("player", toJson player), ("blockers", declarationTo "blocks" declared)]
    | .dealt damage => by' cr!"510.2" "deal" [("damage", toJson damage)]
    | .performed round => by' cr!"704.3" "perform" [("round", toJson round)]
    | .discarded player cards => by' cr!"514.1" "discard"
        [("player", toJson player), ("objects", toJson cards)]
    | .healed objects => by' cr!"514.2" "heal" [("objects", toJson objects)]
    | .conceded player => by' cr!"104.3a" "concede" [("player", toJson player)]

/-- Where the game stands: its control state, what goes with it, the attacks if there are any, and what is legal. -/
private def stands (g : Position) : Json :=
  let waits := match g.waiting with
    | .priority player rest =>
      [("waits", toJson Mode.priority), ("player", toJson player), ("then", toJson rest)]
    | .keep question queue _ =>
      [("waits", toJson Mode.keep), ("asks", toJson question), ("then", toJson queue)]
    | .attack => [("waits", toJson Mode.attack), ("player", toJson g.active)]
    | .block player later =>
      [("waits", toJson Mode.block), ("player", toJson player), ("then", toJson later)]
    | .assign => [("waits", toJson Mode.assign), ("player", toJson g.active)]
    | .discard chosen =>
      [("waits", toJson Mode.discard), ("player", toJson g.active), ("chosen", toJson chosen),
        ("needed", toJson (Position.excess g.state g.active))]
    | .over => [("waits", "nothing")]
  .mkObj <| [("turn", toJson g.turn), ("active", toJson g.active), ("phase", toJson g.phase)] ++
    (if g.attacks = [] then [] else [("attacks", toJson g.attacks)]) ++ waits ++ [("legal", toJson g.legal)]

/-- Each event in turn. One that is refused changes nothing, and the next is tried. -/
private def played (g : Position) : List Event → List Json × Position
  | [] => ([], g)
  | event :: later =>
    let (entry, g) := match g.step event with
      | .error refusal => (json% { event: $event, refused: $refusal }, g)
      | .ok (did, g) => (json% { event: $event, did: $did, stands: $(stands g) }, g)
    let (entries, last) := played g later
    (entry :: entries, last)

/-- A game, `{ "name": …, "state": …, "active": …, "turn": …, "phase": …, "events": […] }`, begun where it says and played. -/
def playJson (json : Json) : Except String Json := do
  let name ← need String json "name"
  let result : Except String Json := do
    only json ["name", "state", "active", "turn", "phase", "events"]
    let s ← state (← json.getObjVal? "state")
    let active ← need Nat json "active"
    let phase ← field json "phase" (Phase.beginning .untap)
    let events ← field json "events" ([] : List Event)
    unless s.playing.any (·.id = active) do throw s!"active: no player {active} is in the game"
    if let some o := s.objects.find? (·.zone = .stack) then
      throw s!"object {o.id}: a game with the stack in use cannot be played"
    if phase = .combat .declareBlockers || phase = .combat .combatDamage then
      throw s!"phase: {(toJson phase).compress} is skipped where nothing attacks, and a game does not begin with attackers"
    let (did, g) := Position.begin s (← field json "turn" 1) active phase
    let (entries, last) := played g events
    return json% {
      name: $name, begins: { did: $did, stands: $(stands g) }, events: $entries, state: $last.state
    }
  result.mapError (s!"{name}: {·}")

/-- The chart, a line to a phase or step: what the game can wait for there, with the kinds of event it then takes, and what can begin next. The last line is the one control state outside the turn, in which the game is over. -/
def chart : List Json :=
  let waits (phase : Phase) := controls.filterMap fun
    | c@(.at p mode) => if p = phase then some (json% { waits: $mode, takes: $c.offers }) else none
    | .over => none
  Phase.turn.map (fun p => json% { phase: $p, controls: $(waits p), next: $p.successors }) ++
    [json% { phase: null, controls: [{ waits: "nothing", takes: $Control.over.offers }], next: [] }]

end Magic.Game
