import Magic.Game.PlayJson

/-!
# `play`: a game, event by event

Reads `{ "games": […] }` on stdin and writes `{ "edition": …, "results": […] }` on stdout, a result to a game and in the same order: what happens before anyone has a decision to make and where the game then stands; for each event, what was done with the rules it follows and where that leads, or why it was refused; and the state at the end. Anything it cannot read stops it with an error, and nothing is played.

`play chart` writes the control states, the kinds of event each takes, and the chart of casting a spell, as lines of JSON.
-/

open Lean Magic Game

def answer (input : String) : Except String Json := do
  let games ← (← Json.parse input).getObjValAs? (List Json) "games"
  return json% { edition: $(pinned.effective), results: $(← games.mapM playJson) }

def main : List String → IO UInt32
  | ["chart"] => do
    for line in chart do IO.println line.compress
    return 0
  | _ => do
    match answer (← (← IO.getStdin).readToEnd) with
    | .ok results => IO.println results.compress; return 0
    | .error message => IO.eprintln message; return 1
