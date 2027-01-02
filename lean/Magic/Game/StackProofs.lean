import Magic.Game.PlayProofs

/-!
# What is proved of the stack and of lands, across every event

`Magic/Game/SpellProofs.lean` says what one spell does to a state. Here the same is followed through everything the machine does at an event, with the state-based actions and turns that come after it: that what is on the stack keeps its order, so that what resolves is always what was put there last, that a turn has one land, and that casting goes through its chart.
-/

namespace Magic.Game

private theorem departure_away (acts : List Action) (o : Object) :
    departure acts o ≠ .moves .stack := by
  unfold departure; repeat' split
  all_goals simp

private theorem fate_away (acts : List Action) (o : Object) : fate acts o ≠ .moves .stack := by
  unfold fate; repeat' split
  all_goals simp

/-- The spells on the stack, by identity, the top one first. -/
abbrev State.spells (s : State) : List Nat := s.stack.map Object.id

private theorem spells_checked (s : State) : s.checked.spells = s.spells := by
  simp only [State.spells, State.stack, State.checked, List.filter_map, List.map_map]; rfl

private theorem spells_settle (s : State) (c : Choices) : match settle c s with
    | .ok out => out.2.spells.Sublist s.spells
    | .error p => p.state.spells.Sublist s.spells ∧ p.question ∈ questions c p.state :=
  settle_invariant (P := fun s' => s'.spells.Sublist s.spells)
    (fun s' acts h => by
      refine .trans ?_ h
      refine .trans (State.place_stack _ (departure_away acts)) ?_
      refine .trans (State.place_stack _ (fate_away acts)) ?_
      exact spells_checked s' ▸ List.Sublist.refl _)
    (fun s' h => spells_checked s' ▸ h) (List.Sublist.refl _)

private theorem spells_change (s : State) (change : Object → Object) :
    (s.change change).spells.Sublist s.spells := State.place_stack _ fun _ => by simp

/-- That the spells are still in order is so of whatever does not put one on the stack. -/
private theorem spells_closed (l : List Nat) : State.Closed fun s => s.spells.Sublist l :=
  ⟨fun away h => (State.place_stack _ away).trans h, fun _ h => h⟩

/-- How many lands were played. -/
def landsPlayed (did : List Did) : Nat :=
  (did.filter fun | .played .. => true | _ => false).length

namespace Position

/-- What is so of all that the machine does without a player playing a land or casting a spell. -/
private structure Quiet (g : Position) (s : Step) : Prop where
  stack : s.2.state.spells.Sublist g.state.spells
  none : landsPlayed s.1 = 0
  turn : s.2.turn = g.turn ∧ s.2.lands = g.lands ∨ g.turn < s.2.turn ∧ s.2.lands = 0

private theorem landsPlayed_append (a b : List Did) :
    landsPlayed (a ++ b) = landsPlayed a + landsPlayed b := by simp [landsPlayed]

private theorem landsPlayed_having {f : List Nat → Did} (objects : List Nat)
    (h : ∀ l, landsPlayed [f l] = 0) : landsPlayed (having f objects) = 0 := by
  unfold having; split
  · rfl
  · exact h _

private theorem Quiet.after {g g' : Position} {did : List Did} {s : Step} (q : Quiet g' s)
    (stack : g'.state.spells.Sublist g.state.spells) (turn : g'.turn = g.turn)
    (lands : g'.lands = g.lands) (none : landsPlayed did = 0) : Quiet g (after did s) where
  stack := q.stack.trans stack
  none := by simp only [Game.after, landsPlayed_append, none, q.none]
  turn := by rw [← turn, ← lands]; exact q.turn

private theorem receive_same (g : Position) (queue kept : List Nat) :
    (g.receive queue kept).2.state.spells.Sublist g.state.spells ∧
      landsPlayed (g.receive queue kept).1 = 0 ∧
        (g.receive queue kept).2.turn = g.turn ∧ (g.receive queue kept).2.lands = g.lands := by
  have spec := spells_settle g.state ⟨kept⟩
  have none (rounds : List (List Performed)) : landsPlayed (rounds.map .performed) = 0 := by
    simp [landsPlayed]
  unfold receive
  cases settled : settle ⟨kept⟩ g.state <;> simp only [settled] at spec
  · exact ⟨spec.1, none _, rfl, rfl⟩
  · exact ⟨spec, none _, rfl, rfl⟩

private theorem quiet_receive (g : Position) (queue kept : List Nat) :
    Quiet g (g.receive queue kept) :=
  have same := receive_same g queue kept
  ⟨same.1, same.2.1, .inl same.2.2⟩

private theorem quiet_nextTurn (g : Position) : Quiet g g.nextTurn := by
  unfold nextTurn startTurn
  have same := receive_same ({ g with
    turn := g.turn + 1, active := ((g.state.turnOrder g.active).find? (· ≠ g.active)).getD g.active,
    state := g.state.untap (((g.state.turnOrder g.active).find? (· ≠ g.active)).getD g.active),
    phase := .beginning .upkeep, lands := 0 })
      ((g.state.untap (((g.state.turnOrder g.active).find? (· ≠ g.active)).getD g.active)).turnOrder
        (((g.state.turnOrder g.active).find? (· ≠ g.active)).getD g.active)) []
  refine ⟨same.1.trans (spells_change _ _), ?_, .inr ⟨?_, same.2.2.2⟩⟩
  · simp only [Game.after, List.cons_append]
    rw [show ∀ m p l, landsPlayed (.began m p :: l) = landsPlayed l from fun _ _ _ => rfl,
      List.append_assoc, landsPlayed_append, landsPlayed_having _ fun _ => rfl, landsPlayed_append]
    simp only [show ∀ m p, landsPlayed [.began m p] = 0 from fun _ _ => rfl, Nat.zero_add]
    exact same.2.1
  · exact same.2.2.1 ▸ Nat.lt_succ_self _

private theorem quiet_finish (g : Position) : Quiet g g.finish := by
  unfold finish
  dsimp only
  split
  · refine (quiet_nextTurn _).after ?_ rfl rfl (landsPlayed_having _ fun _ => rfl)
    show g.state.heal.checked.spells.Sublist _
    exact (spells_checked g.state.heal).symm ▸ spells_change _ _
  · exact (quiet_receive _ _ _).after (spells_change _ _) rfl rfl (landsPlayed_having _ fun _ => rfl)

private theorem Quiet.refl (g : Position) (waiting : Waiting) : Quiet g ([], { g with waiting }) :=
  ⟨List.Sublist.refl _, rfl, .inl ⟨rfl, rfl⟩⟩

private theorem quiet_tidy (g : Position) (chosen : List Nat) : Quiet g (g.tidy chosen) := by
  unfold tidy
  split
  · refine (quiet_finish _).after (State.place_stack _ fun o => ?_) rfl rfl
      (landsPlayed_having _ fun _ => rfl)
    split <;> simp
  · exact .refl g _

private theorem quiet_askAttack (g : Position) : Quiet g g.askAttack := by
  unfold askAttack
  split
  · exact .refl g _
  · exact quiet_receive _ _ _

private theorem quiet_askBlocks (g : Position) (players : List Nat) :
    Quiet g (g.askBlocks players) := by
  induction players with
  | nil => exact quiet_receive _ _ _
  | cons player later ih =>
    unfold askBlocks
    split
    · exact .refl g _
    · exact ih

private theorem quiet_strike (g : Position) (shares : List Share) : Quiet g (g.strike shares) := by
  refine (quiet_receive _ _ _).after (g' := { g with state := _ })
    ((spells_closed _).deal _ (List.Sublist.refl _)) rfl rfl ?_
  split <;> rfl

private theorem quiet_askDamage (g : Position) : Quiet g g.askDamage := by
  unfold askDamage
  split
  · exact quiet_strike g []
  · exact .refl g _

private theorem quiet_enter (g : Position) {phase : Phase} (rests : phase.rests = true) :
    Quiet g (g.enter phase) := by
  have start {g' : Position} {s : Step} (q : Quiet g' s) (stack : g'.state = g.state)
      (turn : g'.turn = g.turn) (lands : g'.lands = g.lands) :
      Quiet g (Game.after [.began g'.moment g'.active] s) :=
    q.after (stack ▸ List.Sublist.refl _) turn lands rfl
  unfold enter
  dsimp only
  generalize (if phase.fights then g.attacks else []) = attacks
  split
  · cases rests
  · split
    · exact (quiet_receive _ _ _).after (g' := { g with phase := _, attacks, state := _ })
        ((spells_closed _).draw _ (List.Sublist.refl _)) rfl rfl rfl
    · exact start (quiet_receive _ _ _) rfl rfl rfl
  · exact start (quiet_askAttack _) rfl rfl rfl
  · exact start (quiet_askBlocks _ _) rfl rfl rfl
  · exact start (quiet_askDamage _) rfl rfl rfl
  · exact start (quiet_tidy _ _) rfl rfl rfl
  · exact start (quiet_receive _ _ _) rfl rfl rfl

private theorem quiet_proceed (g : Position) : Quiet g g.proceed := by
  unfold proceed
  split
  · refine quiet_enter g ?_
    cases next : g.phase.next g.skips with
    | none => rfl
    | some q => exact Phase.next_rests next
  · exact (quiet_receive _ _ _).after (g' := { g with state := _ })
      ((spells_closed _).resolve _ (List.Sublist.refl _)) rfl rfl rfl

private theorem spells_concede (s : State) (player : Nat) :
    (s.concede player).spells.Sublist s.spells :=
  State.place_stack _ (departure_away _)

private theorem quiet_askTargets {g : Position} {casting : Casting}
    (below : casting.before.spells.Sublist g.state.spells) : Quiet g (g.askTargets casting) := by
  unfold askTargets
  split
  · exact .refl g _
  · split
    · exact .refl g _
    · exact ⟨below, rfl, .inl ⟨rfl, rfl⟩⟩

private theorem quiet_concede {g : Position} (posed : g.WellPosed) (player : Nat) :
    Quiet g (g.concede player) := by
  have on {s : Step} (q : Quiet { g with state := g.state.concede player } s) :
      Quiet g (Game.after [.conceded player] s) := q.after (spells_concede _ _) rfl rfl rfl
  have waits := posed.waits
  unfold concede
  dsimp only
  split
  · exact on (.refl _ _)
  cases waiting : g.waiting <;> simp only [waiting] at waits ⊢
  case priority =>
    split
    · exact on (quiet_receive _ _ _)
    · exact on (.refl _ _)
  case keep => exact on (quiet_receive _ _ _)
  case attack => exact (quiet_askAttack _).after (spells_concede _ _) rfl rfl rfl
  case block => exact (quiet_askBlocks _ _).after (spells_concede _ _) rfl rfl rfl
  case assign => exact (quiet_askDamage _).after (spells_concede _ _) rfl rfl rfl
  case discard =>
    split
    · exact (quiet_tidy _ _).after (spells_concede _ _) rfl rfl rfl
    · exact on (.refl _ _)
  case target casting =>
    split
    · exact (quiet_receive _ _ _).after (spells_concede _ _) rfl rfl rfl
    · rename_i other
      obtain ⟨o, top, _⟩ := (without_posed waits.2.1 other).top
      refine (quiet_askTargets ?_).after (spells_concede _ _) rfl rfl rfl
      simp only [State.spells, top, List.map_cons]
      exact List.sublist_cons_self _ _
  case pay casting =>
    split
    · exact (quiet_receive _ _ _).after (spells_concede _ _) rfl rfl rfl
    · exact on (.refl _ _)
  case over => exact ⟨spells_concede _ _, rfl, .inl ⟨rfl, rfl⟩⟩

/-- What is so of every event. -/
private structure Tally (g : Position) (s : Step) : Prop where
  stack : s.2.state.spells.Sublist (g.state.next :: g.state.spells)
  lands : s.2.turn = g.turn ∧ s.2.lands = g.lands + landsPlayed s.1 ∧
      (landsPlayed s.1 = 0 ∨ s.2.lands ≤ 1) ∨
    g.turn < s.2.turn ∧ s.2.lands = 0 ∧ landsPlayed s.1 = 0

private theorem Quiet.tally {g : Position} {s : Step} (q : Quiet g s) : Tally g s where
  stack := q.stack.trans (List.sublist_cons_self _ _)
  lands := q.turn.imp (fun h => ⟨h.1, by rw [q.none, h.2]; rfl, .inl q.none⟩)
    fun h => ⟨h.1, h.2, q.none⟩

private theorem tally_play {g : Position} {player card : Nat} (few : g.lands < 1) :
    Tally g (g.play player card) := by
  have same := receive_same { g with
      state := g.state.put card .battlefield fun o => { o with controller := player, sick := true }
      lands := g.lands + 1 } (g.state.turnOrder player) []
  have played : landsPlayed (g.play player card).1 = 1 := by
    simp only [play, Game.after, landsPlayed_append, same.2.1]; rfl
  refine ⟨?_, .inl ⟨same.2.2.1, ?_, .inr ?_⟩⟩
  · refine (same.1.trans ?_).trans (List.sublist_cons_self _ _)
    refine (spells_change _ _).trans (State.place_stack _ fun o => ?_)
    split <;> simp
  · rw [played]; exact same.2.2.2
  · exact same.2.2.2 ▸ few

private theorem tally_propose {g : Position} (ready : g.state.Ready) {player : Nat} {o : Object}
    (held : o ∈ g.state.hand player) : Tally g (g.propose player o) := by
  have ⟨ho, zone, _⟩ : o ∈ g.state.objects ∧ o.zone = .hand ∧ o.owner = player := by
    simpa [State.hand] using held
  have stack : (g.state.propose o.id player).spells = g.state.next :: g.state.spells := by
    simp only [State.spells, State.propose_stack ready.sound ho (by simp [zone]), List.map_cons]
    rfl
  have q := quiet_askTargets (g := { g with state := g.state.propose o.id player })
    (casting := { player, spell := g.state.next, wants := o.wants, before := g.state })
    (stack ▸ List.sublist_cons_self _ _)
  have none : landsPlayed (g.propose player o).1 = 0 := by
    simp only [propose, Game.after, landsPlayed_append, q.none]; rfl
  refine ⟨stack ▸ q.stack, q.turn.imp (fun h => ⟨h.1, ?_, .inl none⟩) fun h => ⟨h.1, h.2, none⟩⟩
  rw [none]; exact h.2

private theorem step_tally {g : Position} {e : Event} {s : Step} (posed : g.WellPosed)
    (h : g.step e = .ok s) : Tally g s := by
  unfold step at h
  cases waiting : g.waiting <;> cases e <;> simp only [waiting] at h <;>
    (try split at h) <;> (try split at h) <;> (try cases h)
  case h_1 => exact (quiet_proceed g).tally
  case h_2 => exact (quiet_receive _ _ _).tally
  case keep.keep.isFalse.isTrue => exact (quiet_receive _ _ _).tally
  case priority.play.isFalse.isTrue playable =>
    obtain ⟨_, _, _, playable⟩ := playable
    exact tally_play playable.2.2
  case priority.cast.isFalse =>
    rename_i player card _
    cases found : (g.state.hand player).find? fun o => o.id = card ∧ g.Castable player o with
    | none => rw [found] at h; cases h
    | some o =>
      rw [found] at h
      cases h
      exact tally_propose posed.ready (List.mem_of_find?_eq_some found)
  case target.target.isFalse.isTrue =>
    exact Quiet.tally ⟨spells_change _ _, rfl, .inl ⟨rfl, rfl⟩⟩
  case pay.pay.isFalse =>
    exact ((quiet_receive g _ _).after (List.Sublist.refl _) rfl rfl rfl).tally
  case attack.attack.isFalse.isTrue =>
    exact ((quiet_receive _ _ _).after (g' := { g with state := _, attacks := _ })
      (spells_change _ _) rfl rfl rfl).tally
  case block.block.isFalse.isTrue =>
    exact (Quiet.after (g := g) (g' := { g with attacks := Game.blocked g.attacks _ })
      (quiet_askBlocks _ _) (List.Sublist.refl _) rfl rfl rfl).tally
  case assign.assign.isFalse.isTrue => exact (quiet_strike g _).tally
  case discard.discard.isFalse.isTrue => exact (quiet_tidy g _).tally
  all_goals exact (quiet_concede posed _).tally

/-- The stack is last in, first out. After any event, whatever else follows from it, what is on the stack is what is left of what was there, in the order it was in, and on top of it the one spell that the event may have put there, which is new. What resolves is always the one on top: `run_passes_resolve`. -/
@[cites "405.2" "405.5" "601.2a"]
theorem step_stack {g g' : Position} {e : Event} {did : List Did} (posed : g.WellPosed)
    (h : g.step e = .ok (did, g')) :
    g'.state.spells.Sublist (g.state.next :: g.state.spells) := (step_tally posed h).stack

/-! ## One land a turn -/

/-- However many events there are, as long as they are in one turn no more than one land is played in them, with those played in it before. -/
@[cites "305.2" "305.2a" "305.2b"]
theorem run_lands {g g' : Position} {events : List Event} {did : List Did} (posed : g.WellPosed)
    (few : g.lands ≤ 1) (h : g.run events = .ok (did, g')) (turn : g'.turn = g.turn) :
    g.lands + landsPlayed did ≤ 1 := by
  have all : g.turn ≤ g'.turn ∧ g'.lands ≤ 1 ∧
      (g'.turn = g.turn → g'.lands = g.lands + landsPlayed did) := by
    clear turn
    induction events generalizing g did with
    | nil => cases h; exact ⟨Nat.le_refl _, few, fun _ => rfl⟩
    | cons e later ih =>
      rw [run] at h
      cases first : g.step e with
      | error => simp [first] at h
      | ok s =>
        obtain ⟨did₁, g₁⟩ := s
        simp only [first] at h
        cases rest : g₁.run later with
        | error => simp [rest] at h
        | ok s =>
          obtain ⟨did₂, g₂⟩ := s
          simp only [rest, Except.ok.injEq, Game.after, Prod.mk.injEq] at h
          obtain ⟨rfl, rfl⟩ := h
          have tally := (step_tally posed first).lands
          simp only at tally
          have next := ih (step_wellPosed posed first) (by omega) rest
          rw [landsPlayed_append]
          omega
  exact all.2.2 turn ▸ all.2.1

/-! ## The chart of casting -/

/-- Casting a spell goes as its chart has it. In particular its casting is never undone as it begins. -/
@[cites "601.2" "601.2c" "601.2i"]
theorem step_casting {g g' : Position} {e : Event} {did : List Did} (posed : g.WellPosed)
    (h : g.step e = .ok (did, g')) (kind : e.kind ∈ [.cast, .target, .pay]) :
    ∃ line ∈ casting, some line.1 = g.mode ∧ line.2.1 = e.kind ∧ g'.mode ∈ line.2.2 := by
  unfold step at h
  cases waiting : g.waiting <;> cases e <;> simp only [waiting] at h <;>
    simp [Event.kind] at kind <;> (try cases h)
  case priority.cast =>
    rename_i player card
    split at h
    · cases h
    cases found : (g.state.hand player).find? fun o => o.id = card ∧ g.Castable player o with
    | none => rw [found] at h; cases h
    | some o =>
      rw [found] at h
      cases h
      have castable := List.find?_some found
      simp only [decide_eq_true_eq] at castable
      have asks := propose_asks posed.ready (List.mem_of_find?_eq_some found) castable.2
      refine ⟨_, List.mem_cons_self, by simp [mode, waiting], rfl, ?_⟩
      simp only [propose, askTargets, Game.after] at asks ⊢
      split
      · simp [mode]
      · rename_i wants
        rw [ite_eq_right wants] at asks
        split
        · simp [mode]
        · rename_i none
          rw [ite_eq_right none] at asks
          exact absurd rfl (asks _ _)
  case target.target =>
    split at h
    · cases h
    split at h <;> cases h
    exact ⟨_, List.mem_cons_of_mem _ List.mem_cons_self, by simp [mode, waiting], rfl, by
      simp [mode]⟩
  case pay.pay =>
    split at h <;> cases h
    refine ⟨_, List.mem_cons_of_mem _ (List.mem_cons_of_mem _ List.mem_cons_self),
      by simp [mode, waiting], rfl, ?_⟩
    simp only [receive]
    repeat' split
    all_goals simp [mode]

/-- While a spell is being cast, the state that would be gone back to is the one in which it was begun. -/
@[cites "601.2" "734.1"]
theorem cast_before {g g' : Position} {player card : Nat} {did : List Did} {casting : Casting}
    (h : g.step (.cast player card) = .ok (did, g'))
    (asks : g'.waiting = .target casting ∨ g'.waiting = .pay casting) :
    casting.before = g.state := by
  unfold step at h
  cases waiting : g.waiting <;> simp only [waiting] at h <;> (try cases h)
  split at h
  · cases h
  cases found : (g.state.hand player).find? fun o => o.id = card ∧ g.Castable player o with
  | none => rw [found] at h; cases h
  | some o =>
    rw [found] at h
    cases h
    simp only [askTargets] at asks
    repeat' split at asks
    all_goals simp at asks
    all_goals simp [← asks]

/-- A spell is undone only because another player left the game and took with them all that could be its target. What is left is the state in which its casting was begun, without them: the card is in hand as the object it was. -/
@[cites "734.1" "800.4a"]
theorem undone_state {g g' : Position} {e : Event} {did : List Did} {player spell : Nat}
    (h : g.step e = .ok (did, g')) (casting : Casting) (asked : g.waiting = .target casting)
    (undone : .undone player spell ∈ did) :
    ∃ leaver, e = .concede leaver ∧ g'.state = casting.before.concede leaver := by
  unfold step at h
  cases e <;> simp only [asked] at h <;> (try cases h)
  case target =>
    split at h
    · cases h
    split at h <;> cases h
    simp at undone
  case concede leaver =>
    refine ⟨leaver, rfl, ?_⟩
    split at h <;> cases h
    simp only [asked] at undone ⊢
    split at undone
    · simp at undone
    rename_i over
    rw [ite_eq_right over]
    split at undone
    · simp only [receive, List.mem_append, List.mem_singleton, reduceCtorEq, false_or] at undone
      split at undone <;> simp at undone
    · rename_i other
      rw [ite_eq_right other]
      unfold askTargets at undone ⊢
      split at undone
      · simp at undone
      rename_i wants
      rw [ite_eq_right wants]
      split at undone
      · simp at undone
      rename_i none
      rw [ite_eq_right none]
      rfl

/-! ## That the chart lists no more than there is -/

/-- Player 1 has priority in this phase or step, with a card in hand that can be cast at any time and a land. -/
private def showing (phase : Phase) : Position where
  state := {
    players := [{ id := 1 }, { id := 2 }]
    objects := [{ id := 1, name := "Instant", owner := 1, zone := .hand, types := [.instant] },
      { id := 2, name := "Land", owner := 1, zone := .hand, types := [.land] }]
    next := 3 }
  turn := 1
  active := 1
  phase
  waiting := .priority 1 [2]

/-- `offers_iff` leaves out playing a land and casting a spell, which not every player with priority can. In every phase and step that has someone receive priority there is a position in which they can cast, and in both main phases one in which they can play a land. -/
@[cites "117.1a" "305.1"]
theorem offers_showing {phase : Phase} (rests : phase.rests = true) :
    ∃ g : Position, g.WellPosed ∧ g.control = .at phase .priority ∧
      (∃ e, g.permits e = true ∧ e.kind = .cast) ∧
        (phase.main = true → ∃ e, g.permits e = true ∧ e.kind = .play) := by
  have all : ∀ p ∈ Phase.turn, (showing p).permits (.cast 1 1) = true ∧
      (p.main = true → (showing p).permits (.play 1 2) = true) := by decide +kernel
  have here := all phase phase.mem_turn
  refine ⟨showing phase, ⟨⟨⟨?_, ?_⟩, ?_⟩, rests, List.nodup_nil, ?_⟩, rfl, ⟨_, here.1, rfl⟩,
    fun main => ⟨_, here.2 main, rfl⟩⟩
  · show [1, 2].Nodup; decide
  · show ∀ o ∈ (showing phase).state.objects, o.id < 3
    simp [showing]
  · simp [showing]
  · exact ⟨rfl, by simp [showing, State.playing]⟩

end Position

end Magic.Game
