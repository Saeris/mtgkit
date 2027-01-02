import Lean.Data.Json
import Magic.Game.Check
import Magic.Game.Spells

/-!
# A situation as JSON

The way in and out of `settle` and `play` for whatever is not Lean, and not proved. The fields have the names they have in `Magic/Game/State.lean`, and one that is left out has the value it has there. What is written can be read again. A field that is not known is an error, and so is a position the state has no meaning for: nothing is settled or played by half.
-/

namespace Magic.Game

open Lean

deriving instance FromJson, ToJson for Zone, Kind, CardType, Supertype, Reach
deriving instance ToJson for Boost

instance : FromJson Enchantable where
  fromJson?
    | "player" => pure .player
    | "permanent" => pure .permanent
    | json => .type <$> fromJson? json

instance : ToJson Enchantable where
  toJson
    | .player => "player"
    | .permanent => "permanent"
    | .type type => toJson type

instance : FromJson Host where
  fromJson? json := .object <$> json.getObjValAs? Nat "object" <|> .player <$> json.getObjValAs? Nat "player"

instance : ToJson Host where
  toJson
    | .object id => json% { object: $id }
    | .player id => json% { player: $id }

instance : ToJson Performed where
  toJson p :=
    let (does, whom, id) := match p.action with
      | .lose id => ("lose", "player", id)
      | .cease id => ("cease", "object", id)
      | .bury id => ("bury", "object", id)
      | .destroy id => ("destroy", "object", id)
      | .unattach id => ("unattach", "object", id)
      | .cancel id => ("cancel", "object", id)
    .mkObj [("rule", toString p.rule), ("does", does), (whom, id)]

instance : ToJson Question where
  toJson q := json% {
    rule: $(toString legendRule.cite.rule), player: $q.player, name: $q.name, among: $q.among
  }

/-- A field, or `default` where it is missing. -/
def field {α} [FromJson α] (json : Json) (name : String) (default : α) : Except String α :=
  match json.getObjVal? name with
  | .error _ | .ok .null => pure default
  | .ok value => (fromJson? value).mapError (s!"{name}: {·}")

/-- A field that has to be there. -/
def need (α) [FromJson α] (json : Json) (name : String) : Except String α :=
  (json.getObjValAs? α name).mapError (s!"{name}: {·}")

/-- Refuses a field that is none of these. -/
def only (json : Json) (known : List String) : Except String Unit := do
  for (name, _) in (← json.getObj?).toList do
    unless known.contains name do throw s!"there is no field {name}"

instance : FromJson Boost where
  fromJson? json := do
    only json ["power", "toughness", "reach"]
    return {
      power := ← field json "power" 0
      toughness := ← field json "toughness" 0
      reach := ← need Reach json "reach" }

/-- An effect, by what it does: `{ "does": "damage", "amount": 3 }`, `{ "does": "destroy" }`. -/
instance : FromJson Effect where
  fromJson? json := do
    let amount (effect : Nat → Effect) := do
      only json ["does", "amount"]
      effect <$> need Nat json "amount"
    match ← need String json "does" with
    | "damage" => amount .damage
    | "destroy" => only json ["does"]; return .destroy
    | "draw" => amount .draw
    | "gain" => amount .gain
    | "lose" => amount .lose
    | does => throw s!"there is no effect {does}"

instance : ToJson Effect where
  toJson
    | .damage amount => json% { does: "damage", amount: $amount }
    | .destroy => json% { does: "destroy" }
    | .draw count => json% { does: "draw", amount: $count }
    | .gain amount => json% { does: "gain", amount: $amount }
    | .lose amount => json% { does: "lose", amount: $amount }

private def player (json : Json) : Except String Player := do
  only json ["id", "life", "poison", "drewFromEmpty", "lost"]
  let p : Player := { id := ← need Nat json "id" }
  return { p with
    life := ← field json "life" p.life
    poison := ← field json "poison" p.poison
    drewFromEmpty := ← field json "drewFromEmpty" p.drewFromEmpty
    lost := ← field json "lost" p.lost }

private def object (json : Json) : Except String Object := do
  only json ["id", "name", "kind", "owner", "controller", "zone", "tapped", "sick", "supertypes",
    "types", "subtypes", "power", "toughness", "indestructible", "boosts", "enchant",
    "effects", "targets", "attached", "plusOne", "minusOne", "loyalty", "damage", "deathtouched"]
  let o : Object := {
    id := ← need Nat json "id"
    name := ← need String json "name"
    owner := ← need Nat json "owner"
    types := ← field json "types" []
  }
  if o.is .creature then
    discard <| need Int json "power"
    discard <| need Int json "toughness"
  return { o with
    kind := ← field json "kind" o.kind
    controller := ← field json "controller" o.controller
    zone := ← field json "zone" o.zone
    tapped := ← field json "tapped" o.tapped
    sick := ← field json "sick" o.sick
    supertypes := ← field json "supertypes" o.supertypes
    subtypes := ← field json "subtypes" o.subtypes
    power := ← field json "power" o.power
    toughness := ← field json "toughness" o.toughness
    indestructible := ← field json "indestructible" o.indestructible
    boosts := ← field json "boosts" o.boosts
    enchant := ← field json "enchant" o.enchant
    effects := ← field json "effects" o.effects
    targets := ← field json "targets" o.targets
    attached := ← field json "attached" o.attached
    plusOne := ← field json "plusOne" o.plusOne
    minusOne := ← field json "minusOne" o.minusOne
    loyalty := ← field json "loyalty" o.loyalty
    damage := ← field json "damage" o.damage
    deathtouched := ← field json "deathtouched" o.deathtouched }

/-- Refuses an object that could not be where or whose it is said to be. -/
private def possible (s : State) (o : Object) : Except String Unit := do
  for id in [o.owner, o.controller] do
    unless s.playing.any (·.id = id) do throw s!"object {o.id}: no player {id} is in the game"
  unless o.zone = .battlefield || o.zone = .stack || o.controller = o.owner do
    throw s!"object {o.id}: only the battlefield and the stack have controllers"
  unless o.effects = [] || o.isInstruction do
    throw s!"object {o.id}: only an instant or a sorcery has effects"
  if o.zone = .stack then
    if o.is .land then throw s!"object {o.id}: a land is never a spell"
    unless o.targets.length = o.wants.length do
      throw s!"object {o.id}: a spell has a target for each that it asks for, {o.wants.length} here"
  else unless o.targets = [] do throw s!"object {o.id}: only a spell on the stack has targets"
  if let some host := o.attached then
    unless o.zone = .battlefield do throw s!"object {o.id}: only a permanent is attached to anything"
    let there := match host with
      | .object id => s.permanents.any (·.id = id)
      | .player id => s.playing.any (·.id = id)
    unless there do throw s!"object {o.id}: what it is attached to is not there"

def state (json : Json) : Except String State := do
  only json ["players", "objects", "next"]
  let players ← (← need (List Json) json "players").mapM player
  let objects ← (← need (List Json) json "objects").mapM object
  let ids := objects.map Object.id
  let least := ids.foldl (fun least id => max least (id + 1)) 1
  let s : State := { players, objects, next := ← field json "next" least }
  unless (players.map Player.id).Nodup do throw "two players have one id"
  unless ids.Nodup do throw "two objects have one id"
  unless least ≤ s.next do throw s!"next is {s.next}, and an object has that id or a greater one"
  objects.forM (possible s)
  return s

instance : ToJson State where
  toJson s := json% {
    players: $(s.players.map fun p => json% {
      id: $p.id, life: $p.life, poison: $p.poison, drewFromEmpty: $p.drewFromEmpty, lost: $p.lost
    }),
    objects: $(s.objects.map fun o => json% {
      id: $o.id, name: $o.name, kind: $o.kind, owner: $o.owner, controller: $o.controller,
      zone: $o.zone, tapped: $o.tapped, sick: $o.sick, supertypes: $o.supertypes, types: $o.types,
      subtypes: $o.subtypes, power: $o.power, toughness: $o.toughness, indestructible: $o.indestructible, boosts: $o.boosts,
      enchant: $o.enchant, effects: $o.effects, targets: $o.targets, attached: $o.attached, plusOne: $o.plusOne, minusOne: $o.minusOne,
      loyalty: $o.loyalty, damage: $o.damage, deathtouched: $o.deathtouched
    }),
    next: $s.next
  }

/-- A situation, `{ "name": …, "state": …, "keep": […] }`, settled. -/
def settleJson (json : Json) : Except String Json := do
  let name ← need String json "name"
  (do
    only json ["name", "state", "keep"]
    let s ← state (← json.getObjVal? "state")
    match settle { keep := ← field json "keep" [] } s with
    | .error p =>
      return json% { name: $name, asks: $p.question, rounds: $p.rounds, state: $p.state }
    | .ok (rounds, s) => return json% { name: $name, rounds: $rounds, state: $s }
  ).mapError (s!"{name}: {·}")

end Magic.Game
