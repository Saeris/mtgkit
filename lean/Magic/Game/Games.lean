import Magic.Game.PlayProofs

/-!
# Games, checked by the kernel

A few games whose course is known, each played by Lean's kernel as this is built.
-/

namespace Magic.Game.Games

open Position

deriving instance DecidableEq for Except

private def players : List Player := [{ id := 1 }, { id := 2 }]

private def three : List Player := players ++ [{ id := 3 }]

private def bear (id : Nat) (owner : Nat := 1) (zone : Zone := .battlefield) : Object :=
  { id, name := "Bear", owner, zone, types := [.creature], toughness := 2 }

private def legend (id : Nat) : Object :=
  { id, name := "Queen", owner := 1, supertypes := [.legendary], types := [.creature], toughness := 3 }

/-- An enchantment of player 3 that gives every creature +1/+1. -/
private def banner : Object :=
  { id := 1, name := "Banner", owner := 3, types := [.enchantment]
    boosts := [{ toughness := 1, reach := .others }] }

private def cards (zone : Zone) (owner : Nat) (ids : List Nat) : List Object :=
  ids.map (bear · owner zone)

private def position (objects : List Object) (phase : Phase) (turn : Nat := 2)
    (players := players) : Step :=
  Position.begin { players, objects, next := 100 } turn 1 phase

private def round : List Event := [.pass 1, .pass 2]

/-- The game played on from `s`: what happened at the events, and where it stands. -/
private def play (s : Step) (events : List Event) : Except Refusal (List Did × Nat × Control) :=
  match s.2.run events with
  | .ok (did, g) => .ok (did, g.turn, g.control)
  | .error refusal => .error refusal

/-- The phases and steps that began. -/
private def course (s : Step) (events : List Event) : Option (List Moment) :=
  match s.2.run events with
  | .ok (did, _) => some (Position.began (s.1 ++ did))
  | .error _ => none

/-- The first turn of a game of two when everyone passes: no draw step, no blockers, no combat damage. The turn after it is the other player's, and has a draw step. -/
example : course (position (cards .library 2 [1]) (.beginning .untap) (turn := 1))
      ((List.replicate 7 round).flatten ++ [.pass 2, .pass 1]) =
    some [⟨1, .beginning .untap⟩, ⟨1, .beginning .upkeep⟩, ⟨1, .precombatMain⟩,
      ⟨1, .combat .beginningOfCombat⟩, ⟨1, .combat .declareAttackers⟩, ⟨1, .combat .endOfCombat⟩,
      ⟨1, .postcombatMain⟩, ⟨1, .ending .endStep⟩, ⟨1, .ending .cleanup⟩,
      ⟨2, .beginning .untap⟩, ⟨2, .beginning .upkeep⟩, ⟨2, .beginning .draw⟩] := by
  decide +kernel

/-- With three players the first turn has its draw step. -/
example : course (position (cards .library 1 [1]) (.beginning .upkeep) (turn := 1)
      (players := three)) [.pass 1, .pass 2, .pass 3] =
    some [⟨1, .beginning .upkeep⟩, ⟨1, .beginning .draw⟩] := by
  decide +kernel

/-- Only the active player's permanents untap. -/
example : (position [{ bear 1 with tapped := true }, { bear 2 2 with tapped := true }]
      (.beginning .untap)).1 =
    [.began ⟨2, .beginning .untap⟩ 1, .untapped [1], .began ⟨2, .beginning .upkeep⟩ 1] := by
  decide +kernel

/-- The player on turn draws the top card, which is another object in their hand. -/
example : play (position (cards .library 1 [7, 8]) (.beginning .upkeep)) round =
    .ok ([.began ⟨2, .beginning .draw⟩ 1, .drew 1 (some 100)],
      2, .at (.beginning .draw) .priority) := by
  decide +kernel

/-- With an empty library they lose, before anyone receives priority. -/
example : play (position [] (.beginning .upkeep)) round =
    .ok ([.began ⟨2, .beginning .draw⟩ 1, .drew 1 none,
      .performed [⟨cr!"704.5b".rule, .lose 1⟩]], 2, .over) := by
  decide +kernel

/-- Before the first player receives priority they choose which of two legends to keep. Nobody can pass until then, and the other player is not asked. -/
example : (position [legend 1, legend 2] .precombatMain).2.control = .at .precombatMain .keep ∧
    play (position [legend 1, legend 2] .precombatMain) [.pass 1] = .error .notPriority ∧
    play (position [legend 1, legend 2] .precombatMain) [.keep 2 1] = .error .notAsked ∧
    play (position [legend 1, legend 2] .precombatMain) [.keep 1 3] = .error .notOffered ∧
    play (position [legend 1, legend 2] .precombatMain) [.keep 1 2] =
      .ok ([.performed [⟨cr!"704.5j".rule, .bury 1⟩]], 2, .at .precombatMain .priority) := by
  decide +kernel

/-- Nine cards in hand: two are chosen, and discarded together. Then damage wears off, and the next turn begins. -/
example : play (position ({ bear 20 with damage := 1 } :: cards .hand 1 (List.range 9))
      (.ending .endStep)) (round ++ [.discard 1 4, .discard 1 0]) =
    .ok ([.began ⟨2, .ending .cleanup⟩ 1, .discarded 1 [0, 4], .healed [20],
      .began ⟨3, .beginning .untap⟩ 2, .began ⟨3, .beginning .upkeep⟩ 2],
      3, .at (.beginning .upkeep) .priority) := by
  decide +kernel

/-- A card can be chosen once. -/
example : play (position (cards .hand 1 (List.range 9)) (.ending .cleanup))
    [.discard 1 4, .discard 1 4] = .error .notOffered := by
  decide +kernel

/-- A state-based action in the cleanup step has the players receive priority there, and another cleanup step follows. Here player 3 concedes while player 1 has a card to discard, and with them goes the enchantment that player 1's creature lived by. -/
example : play (position (banner :: { bear 2 with minusOne := 2 } :: cards .hand 1 (List.range' 10 8))
      (.ending .cleanup) (players := three)) [.concede 3, .discard 1 10, .pass 1, .pass 2] =
    .ok ([.conceded 3, .discarded 1 [10], .performed [⟨cr!"704.5f".rule, .bury 2⟩],
      .began ⟨2, .ending .cleanup⟩ 1, .began ⟨3, .beginning .untap⟩ 2,
      .began ⟨3, .beginning .upkeep⟩ 2], 3, .at (.beginning .upkeep) .priority) := by
  decide +kernel

/-- When the player with priority concedes, the next one receives it, and everyone left has to pass again. The turn goes on without its player. -/
example : play (position [] .precombatMain (players := three))
      [.pass 1, .concede 2, .pass 3, .concede 1] =
    .ok ([.conceded 2, .conceded 1], 2, .over) ∧
    play (position [] .precombatMain (players := three))
      [.concede 1, .pass 2, .pass 3] =
    .ok ([.conceded 1, .began ⟨2, .combat .beginningOfCombat⟩ 1],
      2, .at (.combat .beginningOfCombat) .priority) := by
  decide +kernel

private def start : Step :=
  position [banner, { bear 2 with minusOne := 2 }] .precombatMain (players := three)

/-- The exception of `step_settled`. Player 3 concedes while player 1 has priority, and the creature that lived by their enchantment has toughness 0 from then on. Player 1 still has priority: the check is when player 2 would receive it. -/
example : (start.2.run [.concede 3]).toOption.map
      (fun s => (s.2.waiting, applicable {} s.2.state)) =
    some (.priority 1 [2], [⟨cr!"704.5f".rule, .bury 2⟩]) := by
  decide +kernel

example : play start [.concede 3, .pass 1] =
    .ok ([.conceded 3, .performed [⟨cr!"704.5f".rule, .bury 2⟩]],
      2, .at .precombatMain .priority) := by
  decide +kernel

end Magic.Game.Games
