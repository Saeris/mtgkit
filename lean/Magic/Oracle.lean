import Lean.Data.Json
import Magic.Deck.Formats

/-!
# Reading a card as Scryfall describes it

The theorems speak of `Card` and `Deck`. This is the way from JSON to them, and nothing about it is proved: it is the part to suspect when a verdict looks wrong, and the fixture that `@mtgkit/formats` is tested with is what tests it. It reads the same fields of a Scryfall card that the package does, in its own way, and two more: `power`, which tells a Spacecraft with a power/toughness box from one without, and `printed_name`, which is where Scryfall keeps the other of two interchangeable names.
-/

namespace Magic.Oracle

open Lean

/-- The words of a line, without the empty ones. -/
private def words (text : String) : List String :=
  (text.splitOn " ").filter (· ≠ "")

private def has (text part : String) : Bool := (text.splitOn part).length > 1

/-- Text in parentheses is a reminder, and says nothing of its own. -/
@[cites "207.2a"]
private def withoutReminders (text : String) : String :=
  String.join <| (text.splitOn "(").zipIdx.map fun (part, at_) =>
    if at_ = 0 then part else String.intercalate ")" ((part.splitOn ")").drop 1)

/-- A type line's supertypes, card types and subtypes. In a deck, a double-faced card has only its front face's, and an adventurer card only its normal ones, which are the half before the slashes. (A split card has both halves', and is read as its left half: no split card is legendary, a basic land or a commander.) -/
@[cites "205.3b" "205.4a" "712.6a" "716.4"]
private def typeLine (line : String) : List String × List String × List String :=
  let front := (line.splitOn " // ").headD ""
  let (before, after) := match front.splitOn "—" with
    | before :: after => (words before, words (" ".intercalate after))
    | [] => ([], [])
  let (supertypes, types) := before.partition
    ["Basic", "Legendary", "Ongoing", "Snow", "World"].contains
  (supertypes, types, subtypes after)
where
  /-- Each word is a subtype, but for the one creature type of two words. -/
  subtypes : List String → List String
    | "Time" :: "Lord" :: rest => "Time Lord" :: subtypes rest
    | word :: rest => word :: subtypes rest
    | [] => []

private def numbers : List String :=
  ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
    "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
    "twenty"]

/-- "A deck can have any number of cards named …", or "up to seven". A number that is not read is an error and not the usual limit, since the card does say something else. -/
@[cites "101.1" "113.6n"]
private def ownLimit (text : String) : Except String (Option OwnLimit) :=
  if has text "A deck can have any number of cards named" then pure (some .any)
  else match text.splitOn "A deck can have up to " with
    | _ :: said :: _ =>
      match numbers.idxOf? ((words said).headD "") with
      | some at_ => pure (some (.upTo (at_ + 1)))
      | none => throw s!"cannot read how many a deck can have: {said}"
    | _ => pure none

/-- The partner abilities a line of text has. "Partner with" a name takes the whole line, since names have commas; the others can stand in a list of keywords. -/
@[cites "702.124a"]
private def partners (line : String) : List PartnerAbility :=
  if line.startsWith "Partner with " then
    [.partnerWith (line.splitOn "Partner with ")[1]!.trimAscii.toString]
  else (line.splitOn ", ").filterMap fun ability =>
    let ability := ability.trimAscii.toString
    match ability.toLower with
    | "partner" => some .partner
    | "choose a background" => some .chooseABackground
    | "doctor's companion" => some .doctorsCompanion
    | _ => match ability.splitOn "artner—" with
      | [_, text] => some (.sharing text)
      | _ => none

private def color : String → Except String Color
  | "W" => pure .white
  | "U" => pure .blue
  | "B" => pure .black
  | "R" => pure .red
  | "G" => pure .green
  | other => throw s!"{other} is not a colour"

/-- A field that may be missing or null, as `default` then. -/
private def optional {α} [FromJson α] [Inhabited α] (json : Json) (field : String) :
    Except String α :=
  match json.getObjVal? field with
  | .ok .null | .error _ => pure default
  | .ok value => fromJson? value

/-- A card from Scryfall's object for it. Of a printing under an interchangeable name, Scryfall's `name` is the name the card has with every printing counted as one, and its `printed_name` is the one on this printing. Scryfall counts a basic land's own colour in its colour identity; the rules do not, since the ability that makes the mana is not in its text (903.4), and keep it out of a deck by its basic land type instead (903.5d). -/
@[cites "201.3b" "903.4" "903.5d"]
def card (json : Json) : Except String Card := do
  let name ← json.getObjValAs? String "name"
  let printed : Option String ← optional json "printed_name"
  let (supertypes, types, subtypes) := typeLine (← json.getObjValAs? String "type_line")
  let faces : Array Json ← optional json "card_faces"
  let front := faces[0]?.getD json
  let text := withoutReminders (← optional front "oracle_text")
  let identity ← (← json.getObjValAs? (List String) "color_identity").mapM color
  let power : Option String ← optional front "power"
  let c : Card := {
    name := printed.getD name
    interchangeable := printed.map fun _ => name
    supertypes, types, subtypes
    sized := power.isSome
    identity
    ownLimit := ← ownLimit text
    saysCommander := has text "can be your commander"
    partners := (text.splitOn "\n").flatMap partners
  }
  return if c.basicLand then { c with identity := [] } else c

/-- A deck to judge: its name, the format, and its parts, each a list of quantities and names. -/
structure Case where
  name : String
  format : Format
  deck : Deck

/-- A companion is one of the cards beside a constructed deck. Beside a commander deck it is not modelled, and a constructed deck's commander means nothing, so a case with either is refused and not judged by half. -/
@[cites "100.4a" "400.11a"]
def case (cards : List Card) (json : Json) : Except String Case := do
  let name ← json.getObjValAs? String "name"
  let key ← json.getObjValAs? String "format"
  let some format := formats.find? (·.key == key) | throw s!"{name}: no format {key}"
  let part (field : String) : Except String (List Card) := do
    let entries : List (Nat × String) ← optional json field
    return (← entries.mapM fun (quantity, called) => do
      let some card := cards.find? (·.name == called) | throw s!"{name}: no card {called}"
      return List.replicate quantity card).flatten
  let commanders ← part "commander"
  let companion ← part "companion"
  if format.led && !companion.isEmpty then
    throw s!"{name}: a companion beside a commander deck is not modelled"
  if !format.led && !commanders.isEmpty then
    throw s!"{name}: a {key} deck has no commander"
  let deck := { commanders, main := ← part "mainboard", sideboard := (← part "sideboard") ++ companion }
  return { name, format, deck }

/-- The verdict on a case: what it breaks, by rule and by what the rule asks. -/
def verdict (case : Case) : Json :=
  let broken := broken case.format.rules case.deck
  json% {
    name: $(case.name),
    legal: $(legal case.format.rules case.deck),
    broken: $(broken.map fun r => json% { rule: $(toString r.cite), asks: $(r.name) })
  }

end Magic.Oracle
