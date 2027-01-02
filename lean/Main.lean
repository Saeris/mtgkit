import Magic.Oracle

/-!
# `verdicts`: which decks the rules take, and what the others break

Reads `{ "cards": […], "decks": […] }` on stdin and writes `{ "edition": …, "verdicts": […] }` on stdout, a verdict to a deck and in the same order. Anything it cannot read stops it with an error, and nothing is judged.
-/

open Lean Magic

def judge (input : String) : Except String Json := do
  let json ← Json.parse input
  let cards ← (← json.getObjValAs? (List Json) "cards").mapM Oracle.card
  let cases ← (← json.getObjValAs? (List Json) "decks").mapM (Oracle.case cards)
  return json% { edition: $(pinned.effective), verdicts: $(cases.map Oracle.verdict) }

def main : IO UInt32 := do
  match judge (← (← IO.getStdin).readToEnd) with
  | .ok verdicts => IO.println verdicts.compress; return 0
  | .error message => IO.eprintln message; return 1
