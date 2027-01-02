import Magic.Game.Check

/-!
# Situations, checked by the kernel

A few positions whose outcome is known, each run by Lean's kernel as this is built. Each is the rounds that are performed, and then what is where.
-/

namespace Magic.Game.Situations

private def players : List Player := [{ id := 1 }, { id := 2 }]

private def bear (id : Nat) (owner : Nat := 1) : Object :=
  { id, name := "Bear", owner, types := [.creature], toughness := 2 }

/-- A 2/2 that gives every other creature its controller controls +1/+1. -/
private def captain (id : Nat) : Object :=
  { id, name := "Captain", owner := 1, types := [.creature], toughness := 2
    boosts := [{ toughness := 1, reach := .yourOthers }] }

private def legend (id : Nat) (controller : Nat := 1) : Object :=
  { id, name := "Queen", owner := 1, controller, supertypes := [.legendary], types := [.creature]
    toughness := 3 }

private def did (cite : Citation) (action : Action) : Performed := ⟨cite.rule, action⟩

/-- What `settle` comes to: each round, and the identity, name and zone of each object left, and the question it stops at if it does. -/
private def outcome (objects : List Object) (keep : List Nat := []) (players := players) :
    Option Question × List (List Performed) × List (Nat × String × Zone) :=
  match settle { keep } { players, objects, next := 10 } with
  | .ok (rounds, s) => (none, rounds, s.objects.map fun o => (o.id, o.name, o.zone))
  | .error p => (some p.question, p.rounds, p.state.objects.map fun o => (o.id, o.name, o.zone))

/-- A Bear with 2 damage lives as a 3/3 while the Captain does. The Captain's death is what kills it, and that is seen by the next check and not by the one that finds the Captain. -/
example : outcome [{ captain 1 with damage := 2 }, { bear 2 with damage := 2 }, bear 3] =
    (none, [[did cr!"704.5g" (.destroy 1)], [did cr!"704.5g" (.destroy 2)]],
      [(10, "Captain", .graveyard), (11, "Bear", .graveyard), (3, "Bear", .battlefield)]) := by
  decide +kernel

/-- Two Captains with 3 damage each are both 3/3 because of the other, and die together: neither sees the other gone. -/
example : outcome [{ captain 1 with damage := 3 }, { captain 2 with damage := 3 }] =
    (none, [[did cr!"704.5g" (.destroy 1), did cr!"704.5g" (.destroy 2)]],
      [(10, "Captain", .graveyard), (11, "Captain", .graveyard)]) := by
  decide +kernel

/-- Two legends of one name: the choice decides which is left, -/
example : outcome [legend 1, legend 2] (keep := [1]) =
    (none, [[did cr!"704.5j" (.bury 2)]],
      [(1, "Queen", .battlefield), (10, "Queen", .graveyard)]) := by
  decide +kernel

/-- whichever it is, -/
example : outcome [legend 1, legend 2] (keep := [2]) =
    (none, [[did cr!"704.5j" (.bury 1)]],
      [(10, "Queen", .graveyard), (2, "Queen", .battlefield)]) := by
  decide +kernel

/-- and without one nothing is done: the check asks. Keeping both is no answer. -/
example : outcome [legend 1, legend 2] = (some ⟨1, "Queen", [1, 2]⟩, [], [(1, "Queen", .battlefield), (2, "Queen", .battlefield)]) := by
  decide +kernel

example : outcome [legend 1, legend 2] (keep := [1, 2]) =
    (some ⟨1, "Queen", [1, 2]⟩, [], [(1, "Queen", .battlefield), (2, "Queen", .battlefield)]) := by
  decide +kernel

/-- It asks nothing of two players with one each. -/
example : outcome [legend 1, legend 2 (controller := 2)] =
    (none, [], [(1, "Queen", .battlefield), (2, "Queen", .battlefield)]) := by
  decide +kernel

/-- The legend that is kept can die of its damage in the same round that the other is put into the graveyard. -/
example : outcome [{ legend 1 with damage := 3 }, legend 2] (keep := [1]) =
    (none, [[did cr!"704.5g" (.destroy 1), did cr!"704.5j" (.bury 2)]],
      [(10, "Queen", .graveyard), (11, "Queen", .graveyard)]) := by
  decide +kernel

/-- One +1/+1 counter and three −1/−1 counters on a Bear: its toughness is 0 with them all, so it goes to the graveyard in the round that would have taken a pair of them off. -/
example : outcome [{ bear 1 with plusOne := 1, minusOne := 3 }] =
    (none, [[did cr!"704.5f" (.bury 1), did cr!"704.5q" (.cancel 1)]],
      [(10, "Bear", .graveyard)]) := by
  decide +kernel

/-- Counters cancel first and toughness fails after when the two are not seen together: here the Bear lives by the Captain until the second check. -/
example : outcome [{ captain 1 with damage := 2 }, { bear 2 with plusOne := 1, minusOne := 3 }] =
    (none, [[did cr!"704.5g" (.destroy 1), did cr!"704.5q" (.cancel 2)],
        [did cr!"704.5f" (.bury 2)]],
      [(10, "Captain", .graveyard), (11, "Bear", .graveyard)]) := by
  decide +kernel

/-- A token that dies is in the graveyard until the next check, and then it is nowhere. -/
example : outcome [{ bear 1 with kind := .token, deathtouched := true }] =
    (none, [[did cr!"704.5h" (.destroy 1)], [did cr!"704.5d" (.cease 10)]], []) := by
  decide +kernel

/-- Indestructible is no help against toughness 0, and is against all else that damage does. -/
example : outcome [{ bear 1 with indestructible := true, damage := 9, deathtouched := true },
      { bear 2 with indestructible := true, minusOne := 2 }] =
    (none, [[did cr!"704.5f" (.bury 2)]], [(1, "Bear", .battlefield), (10, "Bear", .graveyard)]) := by
  decide +kernel

/-- When a creature dies, its Aura follows it to the graveyard and its Equipment stays behind, in the round after. -/
example : outcome [{ bear 1 with damage := 2 },
      { id := 2, name := "Pact", owner := 2, types := [.enchantment], subtypes := ["Aura"]
        enchant := [.type .creature], attached := some (.object 1) },
      { id := 3, name := "Sword", owner := 1, types := [.artifact], subtypes := ["Equipment"]
        attached := some (.object 1) }] =
    (none, [[did cr!"704.5g" (.destroy 1)],
        [did cr!"704.5m" (.bury 2), did cr!"704.5n" (.unattach 3)]],
      [(10, "Bear", .graveyard), (11, "Pact", .graveyard), (3, "Sword", .battlefield)]) := by
  decide +kernel

/-- An Aura that has become a creature lets go of what it enchants, and is put into the graveyard by the next check. -/
example : outcome [bear 1,
      { id := 2, name := "Pact", owner := 1, types := [.enchantment, .creature]
        subtypes := ["Aura"], toughness := 4, enchant := [.type .creature]
        attached := some (.object 1) }] =
    (none, [[did cr!"704.5p" (.unattach 2)], [did cr!"704.5m" (.bury 2)]],
      [(1, "Bear", .battlefield), (10, "Pact", .graveyard)]) := by
  decide +kernel

/-- A player who has tried to draw from an empty library loses at the next check. With three players the game goes on: what the loser owned has left, what else they controlled is exiled, and a creature that lived by the loser's enchantment dies. -/
example : outcome (players := [{ id := 1, drewFromEmpty := true }, { id := 2 }, { id := 3 }])
      [{ id := 1, name := "Banner", owner := 1, types := [.enchantment]
         boosts := [{ toughness := 1, reach := .others }] },
        { bear 2 2 with controller := 1 }, { bear 3 3 with damage := 2 }] =
    (none, [[did cr!"704.5b" (.lose 1)], [did cr!"704.5g" (.destroy 3)]],
      [(10, "Bear", .exile), (11, "Bear", .graveyard)]) := by
  decide +kernel

/-- With two players the game is over at once, and there is no second check. -/
example : outcome (players := [{ id := 1, life := 0 }, { id := 2 }])
      [{ id := 1, name := "Banner", owner := 1, types := [.enchantment]
         boosts := [{ toughness := 1, reach := .others }] },
        { bear 2 2 with damage := 2 }] =
    (none, [[did cr!"704.5a" (.lose 1)]], [(2, "Bear", .battlefield)]) := by
  decide +kernel

/-- Both players can lose in one round: the game is then a draw. -/
example : outcome (players := [{ id := 1, life := -1, poison := 10 }, { id := 2, poison := 12 }])
      [] = (none, [[did cr!"704.5a" (.lose 1), did cr!"704.5c" (.lose 1),
        did cr!"704.5c" (.lose 2)]], []) := by
  decide +kernel

end Magic.Game.Situations
