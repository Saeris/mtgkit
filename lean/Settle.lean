import Magic.Game.Json

/-!
# `settle`: what state-based actions do to a position

Reads `{ "situations": […] }` on stdin and writes `{ "edition": …, "results": […] }` on stdout, a result to a situation and in the same order: the rounds, each with what was performed and the rule it follows, and the state they end in; or, where a choice is needed and was not given, the question, with the rounds before it and the state it is asked in. Anything it cannot read stops it with an error, and nothing is settled.
-/

open Lean Magic Game

def answer (input : String) : Except String Json := do
  let situations ← (← Json.parse input).getObjValAs? (List Json) "situations"
  return json% { edition: $(pinned.effective), results: $(← situations.mapM settleJson) }

def main : IO UInt32 := do
  match answer (← (← IO.getStdin).readToEnd) with
  | .ok results => IO.println results.compress; return 0
  | .error message => IO.eprintln message; return 1
