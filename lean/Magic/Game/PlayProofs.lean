import Magic.Game.Play

/-!
# What is proved of the machine

That what is offered is exactly what `step` performs, that steps come in the order of the rules, that a player who receives priority receives it when no state-based action applies, that the step ends when all players have passed, and that there is always something to do until the game is over.
-/

namespace Magic.Game

/-! ## States a game can be played from -/

/-- The identities are sound, there are players, and nothing is on the stack. -/
structure State.Ready (s : State) : Prop where
  sound : s.Sound
  seated : s.players ≠ []
  stack : ∀ o ∈ s.objects, o.zone ≠ .stack

/-- No state-based action applies, whatever players would choose. -/
@[cites "704.3"]
def State.Settled (s : State) : Prop := ∀ c p, ¬ Applies c s p

namespace State

theorem Ready.place {s : State} (h : s.Ready) {fate : Object → Fate}
    (away : ∀ o, fate o ≠ .moves .stack) : (s.place fate).Ready where
  sound := h.sound.place fate
  seated := h.seated
  stack := by
    refine place_all (P := fun o => o.zone ≠ .stack) fate _ _ fun o ho => ?_
    have := away o
    split <;> simp_all [h.stack o ho, Object.moved]

theorem Ready.players {s : State} (h : s.Ready) (f : Player → Player) :
    State.Ready { s with players := s.players.map f } where
  sound := ⟨h.sound.distinct, h.sound.fresh⟩
  seated := by simpa using h.seated
  stack := h.stack

theorem Ready.checked {s : State} (h : s.Ready) : s.checked.Ready where
  sound := ⟨by simpa [State.checked, Function.comp_def, Object.checked] using h.sound.distinct,
    fun o ho => by obtain ⟨o, h', rfl⟩ := List.mem_map.mp ho; exact h.sound.fresh o h'⟩
  seated := by simpa [State.checked] using h.seated
  stack o ho := by obtain ⟨o, h', rfl⟩ := List.mem_map.mp ho; exact h.stack o h'

private theorem departure_away (acts : List Action) (o : Object) :
    departure acts o ≠ .moves .stack := by
  unfold departure; repeat' split
  all_goals simp

private theorem fate_away (acts : List Action) (o : Object) : fate acts o ≠ .moves .stack := by
  unfold fate; repeat' split
  all_goals simp

theorem Ready.perform {s : State} (h : s.Ready) (acts : List Action) : (s.perform acts).Ready :=
  ((h.checked.players _).place (fate_away acts)).place (departure_away acts)

theorem Ready.concede {s : State} (h : s.Ready) (player : Nat) : (s.concede player).Ready :=
  (h.players _).place (departure_away _)

theorem Ready.draw {s : State} (h : s.Ready) (player : Nat) : (s.draw player).Ready := by
  unfold State.draw
  split
  · exact h.players _
  · exact h.place fun o => by split <;> simp

theorem Ready.discard {s : State} (h : s.Ready) (cards : List Nat) : (s.discard cards).Ready :=
  h.place fun o => by split <;> simp

theorem Ready.change {s : State} (h : s.Ready) (change : Object → Object) :
    (s.change change).Ready := h.place fun _ => by simp

/-- The damage of a combat leaves who is in the game as it was. -/
theorem playing_deal (s : State) (dealt : List Damage) :
    (s.deal dealt).playing.map Player.id = s.playing.map Player.id := by
  simp only [playing, deal_players, List.filter_map, List.map_map]; rfl

theorem over_deal (s : State) (dealt : List Damage) : (s.deal dealt).over = s.over := by
  have := congrArg List.length (playing_deal s dealt)
  simp only [List.length_map] at this
  simp only [over, this]
  simp only [deal_players, List.any_map]; rfl

theorem Ready.deal {s : State} (h : s.Ready) (dealt : List Damage) : (s.deal dealt).Ready :=
  (h.players _).change _

theorem over_draw (s : State) (player : Nat) : (s.draw player).over = s.over := by
  unfold State.draw
  split
  · have lost (p : Player) :
        (if p.id = player then { p with drewFromEmpty := true } else p).lost = p.lost := by
      split <;> rfl
    simp only [State.over, State.playing, List.any_map, List.filter_map, List.length_map,
      Function.comp_def, lost]
    rfl
  · rfl

/-- Somebody is still in a game that is not over. -/
theorem Ready.playing {s : State} (h : s.Ready) (going : s.over = false) : s.playing ≠ [] := by
  intro none
  have lost : ∀ p ∈ s.players, p.lost = true := by simpa [State.playing] using none
  obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ h.seated
  have : s.over = true := by
    simp only [State.over, none, List.any_eq_true, Bool.and_eq_true]
    exact ⟨⟨p, hp, lost p hp⟩, by simp⟩
  simp [this] at going

theorem Ready.turnOrder {s : State} (h : s.Ready) (going : s.over = false) (player : Nat) :
    s.turnOrder player ≠ [] := fun none => by
  have same := (s.turnOrder_perm player).length_eq
  rw [none, List.length_map] at same
  exact h.playing going (List.length_eq_zero_iff.mp same.symm)

theorem Ready.settle {s : State} (h : s.Ready) (c : Choices) :
    match settle c s with
    | .ok out => out.2.Ready
    | .error p => p.state.Ready ∧ p.question ∈ questions c p.state :=
  settle_invariant (fun _ acts h => h.perform acts) (fun _ h => h.checked) h

/-- A settled state is left as it is by a check, which performs nothing. -/
theorem Settled.settle {s : State} (h : s.Settled) (c : Choices) :
    Magic.Game.settle c s = .ok ([], s.checked) := by
  have answered : Answered c s := by
    by_cases over : s.over = true
    · exact .inl over
    refine .inr fun o ho rivalled => absurd ?_ (h {} ⟨legendRule.cite.rule, .bury o.id⟩)
    exact ⟨by simpa using over, legendRule, by simp [stateBased], rfl, o, ho,
      ⟨rivalled.1, rivalled, by simp⟩, rfl⟩
  obtain ⟨rounds, settled⟩ := settle_complete (.done answered (h c))
  have := settle_sound settled
  cases this with
  | done => exact settled
  | again _ some all _ =>
    obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ some
    exact absurd ((all p).mp hp) (h c p)

theorem Settled.checked {s : State} (h : s.Settled) : s.checked.Settled := fun c =>
  settles_settled (settle_sound (h.settle {})) c

end State

namespace Position

/-! ## The legal events -/

private theorem ok_iff (s : Step) : (∃ s', (.ok s : Except Refusal Step) = .ok s') ↔ True :=
  ⟨fun _ => trivial, fun _ => ⟨s, rfl⟩⟩

private theorem error_iff (r : Refusal) : (∃ s', (.error r : Except Refusal Step) = .ok s') ↔ False :=
  ⟨fun ⟨_, h⟩ => (by cases h), False.elim⟩

/-- An event is one that is offered exactly when the machine performs it. This is so in every position, whether or not a game could come to it. What `step` asks of a declaration or a division is the rule; what the offer asks is only that it fits the lists in the offer. -/
@[cites "117.3d" "704.5j" "508.1" "509.1" "510.1e" "514.1" "104.3a"]
theorem legal_iff (g : Position) (e : Event) : g.permits e = true ↔ ∃ s, g.step e = .ok s := by
  have branch {p : Prop} [Decidable p] {a b : Except Refusal Step} :
      (∃ s, (if p then a else b) = .ok s) ↔ if p then ∃ s, a = .ok s else ∃ s, b = .ok s := by
    split <;> rfl
  unfold permits legal step
  cases g.waiting <;> cases e <;> simp only [branch, ok_iff, error_iff] <;>
    simp [Offer.admits, admit_mayAttack, admit_mayBlock, admit_divisions] <;> grind

/-! ## Positions a game comes to -/

/-- What is so of every position a game comes to: what it waits for can be answered, by someone who is in the game. -/
structure WellPosed (g : Position) : Prop where
  ready : g.state.Ready
  rests : g.phase.rests = true
  /-- No creature attacks or blocks twice. -/
  once : (fighting g.attacks).Nodup
  waits : match g.waiting with
    | .priority player rest => g.state.over = false ∧
      ∀ p ∈ player :: rest, p ∈ g.state.playing.map Player.id
    | .keep question queue _ => g.state.over = false ∧ question.among ≠ [] ∧ queue ≠ [] ∧
      ∀ p ∈ queue, p ∈ g.state.playing.map Player.id
    | .attack => g.state.over = false ∧ g.phase = .combat .declareAttackers ∧
      g.active ∈ g.state.playing.map Player.id ∧ g.state.mayAttack g.active ≠ []
    | .block player _ => g.state.over = false ∧ g.phase = .combat .declareBlockers ∧
      player ∈ g.state.playing.map Player.id ∧ g.state.mayBlock g.attacks player ≠ []
    | .assign => g.state.over = false ∧ g.phase = .combat .combatDamage ∧
      g.state.divisions g.attacks ≠ []
    | .discard chosen => g.state.over = false ∧ g.phase = .ending .cleanup ∧
      chosen.length < excess g.state g.active
    | .over => g.state.over = true

private theorem requeue_spec {before after : State} {queue : List Nat} (ready : after.Ready)
    (going : after.over = false) (some : queue ≠ [])
    (here : ∀ p ∈ queue, p ∈ before.playing.map Player.id) :
    requeue before after queue ≠ [] ∧
      ∀ p ∈ requeue before after queue, p ∈ after.playing.map Player.id := by
  unfold requeue
  split
  · rename_i same; exact ⟨some, fun p hp => same ▸ here p hp⟩
  · exact ⟨ready.turnOrder going _, fun p hp => (after.turnOrder_perm _).mem_iff.mp hp⟩

private theorem questions_spec {c : Choices} {s : State} {q : Question} (h : q ∈ questions c s) :
    s.over = false ∧ q.among ≠ [] := by
  unfold questions at h
  split at h <;> rename_i over
  · simp at h
  · refine ⟨by simpa using over, ?_⟩
    simp only [List.mem_map, List.mem_filter, Bool.and_eq_true, decide_eq_true_eq] at h
    obtain ⟨o, ⟨_, rivalled, _⟩, rfl⟩ := h
    intro none
    have := rivalled.2.2
    simp only [List.map_eq_nil_iff] at none
    simp [none] at this

private theorem firstQuestion_mem {p : Pending} {kept : List Nat} (active : Nat)
    (h : p.question ∈ questions ⟨kept⟩ p.state) :
    firstQuestion p kept active ∈ questions ⟨kept⟩ p.state := by
  unfold firstQuestion
  cases found : (p.state.turnOrder active).findSome? fun player =>
      (questions ⟨kept⟩ p.state).find? (·.player = player) with
  | none => exact h
  | some q =>
    obtain ⟨_, _, found⟩ := List.exists_of_findSome?_eq_some found
    exact List.mem_of_find?_eq_some found

/-- Whoever receives priority does so in a position that can be played on from, with no state-based action left to perform. -/
@[cites "117.5" "704.3"]
private theorem receive_spec {g : Position} {queue : List Nat} (kept : List Nat)
    (ready : g.state.Ready) (rests : g.phase.rests = true) (once : (fighting g.attacks).Nodup)
    (some : queue ≠ [])
    (here : ∀ p ∈ queue, p ∈ g.state.playing.map Player.id) :
    (g.receive queue kept).2.WellPosed ∧
      ∀ holder rest, (g.receive queue kept).2.waiting = .priority holder rest →
        (g.receive queue kept).2.state.Settled ∧
          (queue.Perm (g.state.playing.map Player.id) →
            (holder :: rest).Perm ((g.receive queue kept).2.state.playing.map Player.id)) := by
  have spec := ready.settle ⟨kept⟩
  unfold receive
  cases settled : settle ⟨kept⟩ g.state with
  | error p =>
    simp only [settled] at spec
    have first := questions_spec (firstQuestion_mem g.active spec.2)
    have queue := requeue_spec spec.1 first.1 some here
    exact ⟨⟨spec.1, rests, once, first.1, first.2, queue.1, queue.2⟩, fun _ _ h => by cases h⟩
  | ok out =>
    obtain ⟨rounds, state⟩ := out
    simp only [settled] at spec
    dsimp only
    by_cases over : state.over = true
    · simp only [over, ite_true]
      exact ⟨⟨spec, rests, once, over⟩, fun _ _ h => by cases h⟩
    · have going : state.over = false := by simpa using over
      have next := requeue_spec spec going some here
      have all (everyone : queue.Perm (g.state.playing.map Player.id)) :
          (requeue g.state state queue).Perm (state.playing.map Player.id) := by
        unfold requeue
        split
        · rename_i same; exact same ▸ everyone
        · exact state.turnOrder_perm _
      simp only [going, Bool.false_eq_true, ite_false]
      cases same : requeue g.state state queue with
      | nil => exact absurd same next.1
      | cons player rest =>
        rw [same] at next all
        refine ⟨⟨spec, rests, once, going, next.2⟩, fun holder rest' h => ?_⟩
        cases h
        exact ⟨settles_settled (settle_sound settled), all⟩

/-- A position in which a phase or step has begun, or the game has ended on the way there. If a player has priority no state-based action applies, and they and those to follow are all the players. -/
private structure Begun (g : Position) : Prop where
  posed : g.WellPosed
  priority : ∀ holder rest, g.waiting = .priority holder rest →
    g.state.Settled ∧ (holder :: rest).Perm (g.state.playing.map Player.id)

private theorem receiveActive_begun {g : Position} (ready : g.state.Ready)
    (going : g.state.over = false) (rests : g.phase.rests = true)
    (once : (fighting g.attacks).Nodup) : Begun g.receiveActive.2 := by
  have everyone := g.state.turnOrder_perm g.active
  have spec := receive_spec [] ready rests once (ready.turnOrder going g.active) fun _ hp =>
    everyone.mem_iff.mp hp
  exact ⟨spec.1, fun holder rest h => ⟨(spec.2 holder rest h).1, (spec.2 holder rest h).2 everyone⟩⟩

private theorem startTurn_begun {g : Position} (ready : g.state.Ready)
    (going : g.state.over = false) (once : (fighting g.attacks).Nodup) : Begun g.startTurn.2 :=
  receiveActive_begun (g := { g with state := g.state.untap g.active, phase := .beginning .upkeep })
    (ready.change _) going rfl once

private theorem finish_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (cleanup : g.phase = .ending .cleanup) (once : (fighting g.attacks).Nodup) :
    Begun g.finish.2 := by
  have healed : g.state.heal.Ready := ready.change _
  unfold finish
  simp only [after]
  split
  · exact startTurn_begun healed.checked ((over_checked _).trans going) once
  · exact receiveActive_begun (g := { g with state := g.state.heal }) healed going
      (by simp [cleanup, Phase.rests]) once

private theorem tidy_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (cleanup : g.phase = .ending .cleanup) (once : (fighting g.attacks).Nodup)
    (chosen : List Nat) : Begun (g.tidy chosen).2 := by
  unfold tidy
  split
  · exact finish_begun (g := { g with state := g.state.discard chosen }) (ready.discard _) going
      cleanup once
  · rename_i few
    exact ⟨⟨ready, by simp [cleanup, Phase.rests], once, going, cleanup, Nat.lt_of_not_le few⟩,
      fun _ _ h => by cases h⟩

private theorem askAttack_begun {g : Position} (ready : g.state.Ready)
    (going : g.state.over = false) (attackers : g.phase = .combat .declareAttackers)
    (once : (fighting g.attacks).Nodup) : Begun g.askAttack.2 := by
  have rests : g.phase.rests = true := by rw [attackers]; rfl
  unfold askAttack
  split
  · rename_i some
    exact ⟨⟨ready, rests, once, going, attackers, some⟩, fun _ _ h => by cases h⟩
  · exact receiveActive_begun ready going rests once

private theorem attack_begun {g : Position} (ready : g.state.Ready)
    (going : g.state.over = false) (rests : g.phase.rests = true) {declared : Declaration}
    (legal : g.state.AttackLegal g.active declared) : Begun (g.attack declared).2 :=
  receiveActive_begun (g := { g with
      state := g.state.tap (declared.map Prod.fst), attacks := attacking declared })
    (ready.change _) going rests (fighting_declared declared ▸ legal.1)

private theorem askBlocks_begun {g : Position} (ready : g.state.Ready)
    (going : g.state.over = false) (blockers : g.phase = .combat .declareBlockers)
    (once : (fighting g.attacks).Nodup) (players : List Nat) : Begun (g.askBlocks players).2 := by
  have rests : g.phase.rests = true := by rw [blockers]; rfl
  induction players with
  | nil => exact receiveActive_begun ready going rests once
  | cons player later ih =>
    unfold askBlocks
    split
    · rename_i some
      exact ⟨⟨ready, rests, once, going, blockers, some⟩, fun _ _ h => by cases h⟩
    · exact ih

private theorem strike_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (rests : g.phase.rests = true) (once : (fighting g.attacks).Nodup) (shares : List Share) :
    Begun (g.strike shares).2 :=
  receiveActive_begun (g := { g with state := g.state.deal (g.state.assigned g.attacks shares) })
    (ready.deal _) ((State.over_deal _ _).trans going) rests once

private theorem askDamage_begun {g : Position} (ready : g.state.Ready)
    (going : g.state.over = false) (damage : g.phase = .combat .combatDamage)
    (once : (fighting g.attacks).Nodup) : Begun g.askDamage.2 := by
  have rests : g.phase.rests = true := by rw [damage]; rfl
  unfold askDamage
  split
  · exact strike_begun ready going rests once []
  · rename_i some
    exact ⟨⟨ready, rests, once, going, damage, some⟩, fun _ _ h => by cases h⟩

private theorem enter_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (once : (fighting g.attacks).Nodup) (phase : Phase) : Begun (g.enter phase).2 := by
  have once : (fighting (if phase.fights then g.attacks else [])).Nodup := by
    split
    · exact once
    · exact List.nodup_nil
  unfold enter
  dsimp only
  generalize (if phase.fights then g.attacks else []) = attacks at *
  split
  · exact startTurn_begun (g := { g with phase := _, attacks }) ready going once
  · split
    · exact receiveActive_begun (g := { g with phase := _, attacks, state := _ }) (ready.draw _)
        ((State.over_draw _ _).trans going) rfl once
    · exact receiveActive_begun (g := { g with phase := _, attacks }) ready going rfl once
  · exact askAttack_begun (g := { g with phase := _, attacks }) ready going rfl once
  · exact askBlocks_begun (g := { g with phase := _, attacks }) ready going rfl once _
  · exact askDamage_begun (g := { g with phase := _, attacks }) ready going rfl once
  · exact tidy_begun (g := { g with phase := .ending .cleanup, attacks }) ready going rfl once _
  · rename_i untap _ _ _ _ _
    refine receiveActive_begun (g := { g with phase := _, attacks }) ready going ?_ once
    unfold Phase.rests
    split <;> first | rfl | simp_all

private theorem advance_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (once : (fighting g.attacks).Nodup) : Begun g.advance.2 := enter_begun ready going once _

/-- A game can begin at any phase or step. One that begins after attackers are declared begins with none. -/
theorem begin_wellPosed {state : State} (ready : state.Ready) (turn active : Nat) (phase : Phase) :
    (begin state turn active phase).2.waiting ≠ .over →
    (begin state turn active phase).2.WellPosed := by
  unfold begin
  dsimp only
  split
  · intro h; simp at h
  · rename_i going
    exact fun _ => (enter_begun
      (g := { state, turn, active, phase, waiting := .over }) ready (by simpa using going)
      List.nodup_nil phase).posed

private theorem playing_concede {s : State} {player p : Nat} (other : p ≠ player)
    (h : p ∈ s.playing.map Player.id) : p ∈ (s.concede player).playing.map Player.id := by
  obtain ⟨q, hq, rfl⟩ := List.mem_map.mp h
  obtain ⟨hq, still⟩ := List.mem_filter.mp hq
  refine List.mem_map.mpr ⟨outcome [.lose player] q, List.mem_filter.mpr ⟨?_, ?_⟩, rfl⟩
  · exact List.mem_map_of_mem hq
  · simpa [outcome, other] using still

private theorem hand_concede (s : State) {player p : Nat} (other : p ≠ player) :
    (s.concede player).hand p = s.hand p := by
  refine place_filter _ _ _ fun o _ => ?_
  by_cases owner : o.owner = player
  · simp [departure, owner, Ne.symm other]
  by_cases controller : o.controller = player
  · cases zone : o.zone
    case stack => by_cases card : o.kind = .card <;>
      simp [departure, owner, controller, zone, card, Object.moved]
    all_goals simp [departure, owner, controller, zone, Object.moved]
  · simp [departure, owner, controller]

/-- What a concession comes to, in a position that is played on from. -/
private theorem concede_spec {g : Position} (posed : g.WellPosed) (on : g.waiting ≠ .over)
    (player : Nat) :
    (g.concede player).2.WellPosed ∧
      ∀ holder rest, (g.concede player).2.waiting = .priority holder rest →
        (∀ other rest', g.waiting = .priority other rest' → player = other) →
          (g.concede player).2.state.Settled := by
  have ready := posed.ready.concede player
  unfold concede
  dsimp only [after]
  by_cases over : (g.state.concede player).over = true
  · simp only [over, ite_true]
    exact ⟨⟨ready, posed.rests, posed.once, over⟩, fun _ _ h => by cases h⟩
  have going : (g.state.concede player).over = false := by simpa using over
  simp only [going, Bool.false_eq_true, ite_false]
  have order (p : Nat) := ready.turnOrder going p
  have here (p : Nat) := fun q hq => ((g.state.concede player).turnOrder_perm p).mem_iff (a := q) |>.mp hq
  have others {p} := playing_concede (s := g.state) (player := player) (p := p)
  have hands {p} := hand_concede g.state (player := player) (p := p)
  generalize g.state.concede player = state at *
  have waits := posed.waits
  cases waiting : g.waiting with
  | over => exact absurd waiting on
  | priority holder rest =>
    dsimp only
    split
    · have spec := receive_spec (g := { g with state }) []
        ready posed.rests posed.once (order holder) (here holder)
      exact ⟨spec.1, fun h r w _ => (spec.2 h r w).1⟩
    · rename_i other
      simp only [waiting] at waits
      refine ⟨⟨ready, posed.rests, posed.once, going, fun p hp => ?_⟩,
        fun _ _ _ same => absurd (same holder rest rfl) other⟩
      rcases List.mem_cons.mp hp with rfl | hp
      · exact others (Ne.symm other) (waits.2 _ List.mem_cons_self)
      · exact here holder p (List.mem_of_mem_tail hp)
  | keep question queue kept =>
    have spec := receive_spec (g := { g with state }) kept
      ready posed.rests posed.once (order _) (here (queue.headD 0))
    exact ⟨spec.1, fun h r w _ => (spec.2 h r w).1⟩
  | attack =>
    simp only [waiting] at waits
    have spec := askAttack_begun (g := { g with state, waiting := .attack }) ready going waits.2.1 posed.once
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  | block defender later =>
    simp only [waiting] at waits
    have spec := askBlocks_begun (g := { g with state, waiting := .block defender later }) ready going
      waits.2.1 posed.once
      (defender :: later)
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  | assign =>
    simp only [waiting] at waits
    have spec := askDamage_begun (g := { g with state, waiting := .assign }) ready going waits.2.1 posed.once
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  | discard chosen =>
    simp only [waiting] at waits
    dsimp only
    split
    · have spec := tidy_begun (g := { g with state }) ready going waits.2.1 posed.once []
      exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
    · rename_i other
      refine ⟨⟨ready, posed.rests, posed.once, going, waits.2.1, ?_⟩, fun _ _ h => by cases h⟩
      simpa only [excess, hands (Ne.symm other)] using waits.2.2

/-- What an event that is performed comes to: a position that can be played on from, where a player has priority with no state-based action left, but for what a player who did not have priority changes by conceding. -/
private theorem step_spec {g g' : Position} {e : Event} {did : List Did} (posed : g.WellPosed)
    (h : g.step e = .ok (did, g')) : g'.WellPosed ∧
      ∀ holder rest, g'.waiting = .priority holder rest →
        (∀ p other rest', e = .concede p → g.waiting = .priority other rest' → p = other) →
          g'.state.Settled := by
  have waits := posed.waits
  unfold step at h
  cases waiting : g.waiting <;> cases e <;> simp only [waiting] at h waits <;>
    (try split at h) <;> (try split at h) <;> (try cases h)
  case h_1 =>
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    have spec := advance_begun posed.ready waits.1 posed.once
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  case h_2 some =>
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    have here := fun p hp => waits.2 p (List.mem_cons_of_mem _ hp)
    exact ⟨(receive_spec _ posed.ready posed.rests posed.once some here).1,
      fun h r w _ => ((receive_spec _ posed.ready posed.rests posed.once some here).2 h r w).1⟩
  case keep.keep.isFalse.isTrue =>
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    obtain ⟨_, _, some, here⟩ := waits
    exact ⟨(receive_spec _ posed.ready posed.rests posed.once some here).1,
      fun h r w _ => ((receive_spec _ posed.ready posed.rests posed.once some here).2 h r w).1⟩
  case attack.attack.isFalse.isTrue legal =>
    have spec := attack_begun posed.ready waits.1 posed.rests legal
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  case block.block.isFalse.isTrue legal =>
    have spec := askBlocks_begun (g := { g with attacks := Game.blocked g.attacks _ }) posed.ready
      waits.1 waits.2.1 (fighting_blocked posed.once legal) ‹List Nat›
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  case assign.assign.isFalse.isTrue =>
    have spec := strike_begun posed.ready waits.1 posed.rests posed.once ‹List Share›
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  case discard.discard.isFalse.isTrue =>
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    exact ⟨(tidy_begun posed.ready waits.1 waits.2.1 posed.once _).posed,
      fun h r w _ => ((tidy_begun posed.ready waits.1 waits.2.1 posed.once _).priority h r w).1⟩
  all_goals exact ⟨(concede_spec posed (by simp [waiting]) _).1, fun h r w only =>
    (concede_spec posed (by simp [waiting]) _).2 h r w fun other rest' same =>
      only _ other rest' rfl (waiting.symm.trans same)⟩

/-- Every event that is performed leads to a position that can be played on from. -/
theorem step_wellPosed {g g' : Position} {e : Event} {did : List Did} (posed : g.WellPosed)
    (h : g.step e = .ok (did, g')) : g'.WellPosed := (step_spec posed h).1

/-- Wherever an event has a player with priority, no state-based action applies, with one exception: when a player who did not have priority concedes, the one who has it keeps it, and there is no check until a player would receive priority again. -/
@[cites "117.5" "704.3" "800.4a"]
theorem step_settled {g g' : Position} {e : Event} {did : List Did} {holder : Nat} {rest : List Nat}
    (posed : g.WellPosed) (h : g.step e = .ok (did, g')) (w : g'.waiting = .priority holder rest)
    (only : ∀ p other rest', e = .concede p → g.waiting = .priority other rest' → p = other) :
    g'.state.Settled := (step_spec posed h).2 holder rest w only

/-- When a phase or step ends and a player has priority after that, no state-based action applies, and that player and those who receive it next are all the players in the game. -/
@[cites "117.3a" "117.4" "117.5"]
theorem advance_everyone {g : Position} (posed : g.WellPosed) (going : g.state.over = false)
    {holder : Nat} {rest : List Nat} (w : g.advance.2.waiting = .priority holder rest) :
    g.advance.2.state.Settled ∧
      (holder :: rest).Perm (g.advance.2.state.playing.map Player.id) :=
  (advance_begun posed.ready going posed.once).priority holder rest w

/-! ## It never sticks -/

/-- Until the game is over there is something to do, and not only to concede. -/
@[cites "117.3d" "704.5j" "508.1" "509.1" "510.1c" "514.1"]
theorem legal_progress {g : Position} (posed : g.WellPosed) (on : g.waiting ≠ .over) :
    ∃ e, g.permits e = true ∧ e.kind ≠ .concede := by
  have waits := posed.waits
  unfold permits legal
  cases waiting : g.waiting with
  | over => exact absurd waiting on
  | priority holder rest => exact ⟨.pass holder, by simp [Offer.admits], by simp [Event.kind]⟩
  | keep question queue kept =>
    simp only [waiting] at waits
    obtain ⟨o, ho⟩ := List.exists_mem_of_ne_nil _ waits.2.1
    exact ⟨.keep question.player o, by simp [Offer.admits, ho], by simp [Event.kind]⟩
  | attack => exact ⟨.attack g.active [], by simp [Offer.admits, Options.admit], by simp [Event.kind]⟩
  | block player later =>
    exact ⟨.block player [], by simp [Offer.admits, Options.admit], by simp [Event.kind]⟩
  | assign =>
    obtain ⟨shares, legal⟩ := exists_division (s := g.state) posed.once
    exact ⟨.assign g.active shares, by simp [Offer.admits, admit_divisions, legal],
      by simp [Event.kind]⟩
  | discard chosen =>
    simp only [waiting] at waits
    have ⟨card, held, free⟩ : ∃ card ∈ (g.state.hand g.active).map Object.id, card ∉ chosen := by
      refine Classical.byContradiction fun none => ?_
      have distinct : ((g.state.hand g.active).map Object.id).Nodup :=
        posed.ready.sound.distinct.sublist (List.filter_sublist.map _)
      have few := distinct.length_le_of_subset fun card held =>
        Classical.byContradiction fun free => none ⟨card, held, free⟩
      have := waits.2.2
      simp only [excess, List.length_map] at *
      omega
    refine ⟨.discard g.active card, ?_, by simp [Event.kind]⟩
    obtain ⟨o, ho, rfl⟩ := List.mem_map.mp held
    simp only [List.any_append, List.any_map, Bool.or_eq_true, List.any_eq_true, List.mem_filter]
    exact .inl ⟨o.id, ⟨held, by simpa using free⟩, by simp [Offer.admits]⟩

/-- A choice that is made is not asked for again: with the answer, the state needs the choices it needed before but that one, and no others. -/
@[cites "704.5j"]
theorem answered_once {s : State} (sound : s.Sound) {kept : List Nat} {q : Question} {o : Nat}
    (asked : q ∈ questions ⟨kept⟩ s) (offered : o ∈ q.among) :
    ∀ q' ∈ questions ⟨o :: kept.filter (· ∉ q.among)⟩ s, q' ∈ questions ⟨kept⟩ s ∧ q' ≠ q := by
  unfold questions at *
  split <;> rename_i over
  · simp
  simp only [over, Bool.false_eq_true, ite_false, List.mem_map, List.mem_filter, Bool.and_eq_true,
    decide_eq_true_eq, Bool.not_eq_true'] at asked ⊢
  obtain ⟨x, ⟨_, rivalled, _⟩, rfl⟩ := asked
  rintro _ ⟨y, ⟨hy, rivalled', open_⟩, rfl⟩
  have distinct : ((s.namesakes x).map Object.id).Nodup :=
    sound.distinct.sublist ((List.filter_sublist.trans List.filter_sublist).map _)
  by_cases same : y.controller = x.controller ∧ y.name = x.name
  · exfalso
    have group : s.namesakes y = s.namesakes x := by simp only [State.namesakes, same.1, same.2]
    have one : (s.namesakes x).filter (fun q => q.id ∈ o :: kept.filter
        (· ∉ (s.namesakes x).map Object.id)) = (s.namesakes x).filter fun q => q.id = o := by
      refine List.filter_congr fun z hz => ?_
      have : z.id ∈ (s.namesakes x).map Object.id := List.mem_map_of_mem hz
      simp only [List.mem_cons, List.mem_filter, decide_eq_true_eq, decide_eq_decide]
      exact ⟨fun h => h.resolve_right fun h => h.2 this, .inl⟩
    have count := distinct.count (a := o)
    rw [ite_eq_left_of_eq_true _ _ (eq_true offered), List.count_eq_length_filter] at count
    simp only [State.oneKept, group, one, decide_eq_false_iff_not] at open_
    refine open_ ?_
    rw [← count, List.filter_map, List.length_map]
    congr 1
  · have apart : ∀ z ∈ s.namesakes y, z.id ∉ (s.namesakes x).map Object.id := by
      intro z hz shared
      obtain ⟨w, hw, e⟩ := List.mem_map.mp shared
      simp only [State.namesakes, State.permanents, List.mem_filter, decide_eq_true_eq] at hz hw
      have : w = z := sound.same hw.1.1 hz.1.1 e
      subst this
      exact same ⟨hz.2.2.1.symm.trans hw.2.2.1, hz.2.2.2.1.symm.trans hw.2.2.2.1⟩
    refine ⟨⟨y, ⟨hy, rivalled', ?_⟩, rfl⟩, fun equal => ?_⟩
    · rw [← open_]
      simp only [State.oneKept]
      congr 2
      refine congrArg _ (List.filter_congr fun z hz => ?_)
      have other := apart z hz
      have : z.id ≠ o := fun e => other (e ▸ offered)
      simp only [List.mem_cons, this, false_or, List.mem_filter, decide_eq_true_eq]
      exact decide_eq_decide.mpr ⟨fun h => ⟨h, other⟩, fun h => h.1⟩
    · have two := rivalled'.2.2
      obtain ⟨z, hz⟩ : ∃ z, z ∈ s.namesakes y := List.exists_mem_of_length_pos (by omega)
      have among : (s.namesakes y).map Object.id = (s.namesakes x).map Object.id :=
        congrArg Question.among equal
      exact apart z hz (among ▸ List.mem_map_of_mem hz)

/-- The machine is over only when the game is. -/
@[cites "104.1" "104.2a" "104.4a"]
theorem over_iff {g : Position} (posed : g.WellPosed) : g.waiting = .over ↔ g.state.over = true := by
  have waits := posed.waits
  cases waiting : g.waiting <;> simp_all

/-! ## The chart -/

/-- Every position is in one of the control states that are listed. -/
theorem control_mem {g : Position} (posed : g.WellPosed) : g.control ∈ controls := by
  have waits := posed.waits
  have rests := posed.rests
  have all : ∀ p ∈ Phase.turn, p.rests = true →
      .at p .priority ∈ controls ∧ .at p .keep ∈ controls := by decide +kernel
  have here := all g.phase g.phase.mem_turn rests
  unfold control mode
  cases waiting : g.waiting <;> simp only [waiting] at waits ⊢
  · exact here.1
  · exact here.2
  all_goals first | decide | (rw [waits.2.1]; decide)

/-- The kinds of event a control state is listed with are exactly those of the events that are legal there. -/
theorem offers_iff {g : Position} (posed : g.WellPosed) (kind : EventKind) :
    kind ∈ g.control.offers ↔ ∃ e, g.permits e = true ∧ e.kind = kind := by
  by_cases on : g.waiting = .over
  · simp [control, mode, permits, legal, on, Control.offers]
  have ⟨e, he, other⟩ := legal_progress posed on
  have going : g.state.over = false := by
    simpa using fun over => on ((over_iff posed).mpr over)
  obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ (posed.ready.playing going)
  have concedes : g.permits (.concede p.id) = true := by
    unfold permits legal
    cases waiting : g.waiting <;> simp_all [Offer.admits]
    all_goals grind
  constructor
  · intro h
    by_cases concede : kind = .concede
    · exact ⟨_, concedes, concede.symm⟩
    · refine ⟨e, he, ?_⟩
      unfold control mode at h
      unfold permits legal at he
      cases waiting : g.waiting <;> simp only [waiting] at h he <;>
        simp [Control.offers, Mode.offers, concede] at h he <;>
        cases e <;> simp_all [Offer.admits, Event.kind]
  · rintro ⟨e, he, rfl⟩
    unfold control mode
    unfold permits legal at he
    cases waiting : g.waiting <;> simp only [waiting] at he ⊢ <;>
      cases e <;> simp_all [Control.offers, Mode.offers, Offer.admits, Event.kind]

/-! ## The steps come in order -/

/-- `b` comes right after `a`: the next phase or step of the turn, or after a cleanup step another one or the next turn. -/
@[cites "500.1" "500.12" "514.3a"]
def Follows (a b : Moment) : Prop :=
  b.turn = a.turn ∧ ((∃ skips, a.phase.next skips = some b.phase) ∨
      a.phase = .ending .cleanup ∧ b.phase = .ending .cleanup) ∨
    b.turn = a.turn + 1 ∧ a.phase = .ending .cleanup ∧ b.phase = .beginning .untap

/-- What comes right after a phase or step is always among those the chart lists after it. -/
@[cites "500.1" "514.3a"]
theorem Follows.successors {a b : Moment} (h : Follows a b) : b.phase ∈ a.phase.successors := by
  refine List.mem_filter.mpr ⟨b.phase.mem_turn, ?_⟩
  rcases h with ⟨_, ⟨skips, next⟩ | ⟨last, again⟩⟩ | ⟨_, last, first⟩
  · have : Phase.Skips.all.any (a.phase.next · = some b.phase) = true :=
      List.any_eq_true.mpr ⟨skips, skips.mem_all, by simpa using next⟩
    simp [this]
  · simp [last, again]
  · simp [last, first]

/-- What began, in order. -/
def began (did : List Did) : List Moment :=
  did.filterMap fun | .began moment _ => some moment | _ => none

/-- From `a`, the moments in the list come one right after another, and `b` is the last. -/
def Leads : Moment → List Moment → Moment → Prop
  | a, [], b => a = b
  | a, m :: rest, b => Follows a m ∧ Leads m rest b

private theorem began_receive (g : Position) (queue kept : List Nat) :
    began (g.receive queue kept).1 = [] ∧ (g.receive queue kept).2.moment = g.moment := by
  have none (rounds : List (List Performed)) : began (rounds.map .performed) = [] := by
    simp [began]
  unfold receive
  split <;> exact ⟨none _, rfl⟩

private theorem leads_receive {a : Moment} (g : Position) (queue kept : List Nat)
    (here : a = g.moment) :
    Leads a (began (g.receive queue kept).1) (g.receive queue kept).2.moment := by
  rw [(began_receive ..).1, (began_receive ..).2]; exact here

private theorem began_append (a b : List Did) : began (a ++ b) = began a ++ began b := by
  simp [began]

private theorem began_having {f : List Nat → Did} (objects : List Nat)
    (h : ∀ l, began [f l] = []) : began (having f objects) = [] := by
  unfold having; split
  · rfl
  · exact h _

private theorem leads_startTurn {g : Position} {a : Moment}
    (h : Follows a ⟨g.turn, .beginning .untap⟩) :
    Leads a (began g.startTurn.1) g.startTurn.2.moment := by
  unfold startTurn after receiveActive
  simp only [List.cons_append, List.append_assoc]
  rw [show ∀ m p l, began (.began m p :: l) = m :: began l from fun _ _ _ => rfl, began_append,
    began_having _ fun _ => rfl, List.nil_append]
  have next : Phase.next ⟨false, false⟩ (.beginning .untap) = some (.beginning .upkeep) := by decide
  exact ⟨h, .inl ⟨rfl, .inl ⟨_, next⟩⟩, leads_receive _ _ _ rfl⟩

private theorem leads_finish {g : Position} (cleanup : g.phase = .ending .cleanup) :
    Leads g.moment (began g.finish.1) g.finish.2.moment := by
  unfold finish
  simp only [after]
  rw [began_append, began_having _ fun _ => rfl, List.nil_append]
  split
  · exact leads_startTurn (.inr ⟨rfl, cleanup, rfl⟩)
  · exact leads_receive { g with state := g.state.heal } _ _ rfl

private theorem leads_tidy {g : Position} (cleanup : g.phase = .ending .cleanup)
    (chosen : List Nat) : Leads g.moment (began (g.tidy chosen).1) (g.tidy chosen).2.moment := by
  unfold tidy
  split
  · simp only [after]
    rw [began_append, began_having _ fun _ => rfl, List.nil_append]
    exact leads_finish (g := { g with state := g.state.discard chosen }) cleanup
  · rfl

private theorem leads_askAttack (g : Position) :
    Leads g.moment (began g.askAttack.1) g.askAttack.2.moment := by
  unfold askAttack
  split
  · rfl
  · exact leads_receive _ _ _ rfl

private theorem leads_askBlocks (g : Position) (players : List Nat) :
    Leads g.moment (began (g.askBlocks players).1) (g.askBlocks players).2.moment := by
  induction players with
  | nil => exact leads_receive _ _ _ rfl
  | cons player later ih =>
    unfold askBlocks
    split
    · rfl
    · exact ih

private theorem leads_strike (g : Position) (shares : List Share) :
    Leads g.moment (began (g.strike shares).1) (g.strike shares).2.moment := by
  unfold strike
  simp only [after, began_append]
  rw [show began (if g.state.assigned g.attacks shares = [] then [] else
      [.dealt (g.state.assigned g.attacks shares)]) = [] by split <;> rfl, List.nil_append]
  exact leads_receive { g with state := _ } _ _ rfl

private theorem leads_askDamage (g : Position) :
    Leads g.moment (began g.askDamage.1) g.askDamage.2.moment := by
  unfold askDamage
  split
  · exact leads_strike g []
  · rfl

private theorem leads_enter {g : Position} {phase : Phase} {a : Moment}
    (h : Follows a ⟨g.turn, phase⟩) :
    Leads a (began (g.enter phase).1) (g.enter phase).2.moment := by
  unfold enter
  dsimp only
  generalize (if phase.fights then g.attacks else []) = attacks
  split
  · exact leads_startTurn (g := { g with phase := _, attacks }) h
  · split <;> simp only [after, receiveActive, began_append, began_receive] <;> exact ⟨h, rfl⟩
  · exact ⟨h, leads_askAttack _⟩
  · exact ⟨h, leads_askBlocks _ _⟩
  · exact ⟨h, leads_askDamage _⟩
  · exact ⟨h, leads_tidy (g := { g with phase := .ending .cleanup, attacks }) rfl []⟩
  · simp only [after, receiveActive, began_append, began_receive]
    exact ⟨h, rfl⟩

private theorem leads_advance (g : Position) :
    Leads g.moment (began g.advance.1) g.advance.2.moment := by
  refine leads_enter (.inl ⟨rfl, ?_⟩)
  cases same : g.phase.next g.skips with
  | none => exact .inr ⟨Phase.next_none same, rfl⟩
  | some q => exact .inl ⟨_, same⟩

private theorem leads_concede {g : Position} (posed : g.WellPosed) (player : Nat) :
    Leads g.moment (began (g.concede player).1) (g.concede player).2.moment := by
  have waits := posed.waits
  unfold concede
  simp only [after]
  rw [began_append, show began [.conceded player] = [] from rfl, List.nil_append]
  split
  · rfl
  cases waiting : g.waiting <;> simp only [waiting] at waits ⊢
  · split
    · exact leads_receive _ _ _ rfl
    · rfl
  · exact leads_receive _ _ _ rfl
  · exact leads_askAttack { g with state := g.state.concede player, waiting := .attack }
  · exact leads_askBlocks { g with state := g.state.concede player, waiting := .block _ _ } _
  · exact leads_askDamage { g with state := g.state.concede player, waiting := .assign }
  · split
    · exact leads_tidy (g := { g with state := g.state.concede player }) waits.2.1 []
    · rfl
  · rfl

/-- Whatever is done, the phases and steps that begin come one right after another as the rules order them, from where the game stood to where it stands. -/
@[cites "500.1" "501.1" "506.1" "512.1" "500.12"]
theorem step_order {g g' : Position} {e : Event} {did : List Did} (posed : g.WellPosed)
    (h : g.step e = .ok (did, g')) : Leads g.moment (began did) g'.moment := by
  have waits := posed.waits
  unfold step at h
  cases waiting : g.waiting <;> cases e <;> simp only [waiting] at h waits <;>
    (try split at h) <;> (try split at h) <;> (try cases h)
  case h_1 =>
    obtain rfl := congrArg Prod.fst (Except.ok.inj h)
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    exact leads_advance g
  case h_2 =>
    obtain rfl := congrArg Prod.fst (Except.ok.inj h)
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    exact leads_receive _ _ _ rfl
  case keep.keep.isFalse.isTrue =>
    obtain rfl := congrArg Prod.fst (Except.ok.inj h)
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    exact leads_receive _ _ _ rfl
  case attack.attack.isFalse.isTrue => exact leads_receive _ _ _ rfl
  case block.block.isFalse.isTrue =>
    exact leads_askBlocks { g with attacks := Game.blocked g.attacks _ } _
  case assign.assign.isFalse.isTrue => exact leads_strike g _
  case discard.discard.isFalse.isTrue =>
    obtain rfl := congrArg Prod.fst (Except.ok.inj h)
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    exact leads_tidy waits.2.1 _
  all_goals exact leads_concede posed _

/-! ## What combat damage comes to -/

/-- After combat damage, no creature that was dealt lethal damage is on the battlefield, or anywhere else as the object it was, by the time a player has priority, unless it is indestructible. Until then it is, whatever else it was dealt: `deal_marks`. If the legend rule asks something first, it is still there while the game waits for that. -/
@[cites "510.3" "704.5g" "117.5" "120.5"]
theorem strike_kills {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    {shares : List Share} {holder : Nat} {rest : List Nat}
    (w : (g.strike shares).2.waiting = .priority holder rest) {o : Object} :
    let dealt := g.state.deal (g.state.assigned g.attacks shares)
    o ∈ dealt.permanents → o.is .creature → 0 < dealt.toughness o → 0 < o.damage →
      dealt.toughness o ≤ o.damage → o.indestructible = false →
        ∀ o' ∈ (g.strike shares).2.state.objects, o'.id ≠ o.id := by
  intro dealt ho creature alive damaged lethal mortal
  obtain ⟨ho, zone⟩ := List.mem_filter.mp ho
  have applies : Applies {} dealt ⟨lethalDamage.cite.rule, .destroy o.id⟩ :=
    ⟨(State.over_deal _ _).trans going, lethalDamage, by simp [stateBased], rfl, o, ho,
      ⟨of_decide_eq_true zone, creature, alive, damaged, lethal, mortal⟩, rfl⟩
  have sound := (ready.deal (g.state.assigned g.attacks shares)).sound
  unfold strike receiveActive receive after at w ⊢
  dsimp only at w ⊢
  cases settled : settle ⟨[]⟩ dealt with
  | error p => simp [dealt, settled] at w
  | ok out =>
    have := settles_destroyed sound (settle_sound settled) applies
    simpa only [dealt, settled] using this

/-! ## All players passing -/

private theorem receive_settled {g : Position} (going : g.state.over = false)
    (settled : g.state.Settled) {player : Nat} {rest : List Nat} :
    g.receive (player :: rest) [] =
      ([], { g with state := g.state.checked, waiting := .priority player rest }) := by
  have same : g.state.checked.playing.map Player.id = g.state.playing.map Player.id := by
    rw [playing_checked, List.map_map]; rfl
  simp [receive, settled.settle, over_checked, going, requeue, same]

private theorem began_enter (g : Position) (phase : Phase) :
    ∃ later, began (g.enter phase).1 = ⟨g.turn, phase⟩ :: later := by
  unfold enter
  dsimp only
  split
  · exact ⟨_, rfl⟩
  · split <;> exact ⟨_, rfl⟩
  all_goals exact ⟨_, rfl⟩

/-- When the player with priority and then each of those to follow pass, and nothing else happens, every one of those passes is performed, and the phase or step ends: what begins is the one that is next. By `advance_everyone` they are all the players in the game. -/
@[cites "117.3d" "117.4" "500.2"]
theorem run_passes {g : Position} {holder : Nat} {rest : List Nat}
    (w : g.waiting = .priority holder rest) (going : g.state.over = false)
    (settled : g.state.Settled) :
    ∃ did g', g.run ((holder :: rest).map .pass) = .ok (did, g') ∧ ∃ later,
      began did = ⟨g.turn, (g.phase.next g.skips).getD (.ending .cleanup)⟩ :: later := by
  induction rest generalizing g holder with
  | nil =>
    refine ⟨g.advance.1, g.advance.2, ?_, began_enter _ _⟩
    simp [run, step, w, after]
  | cons player rest ih =>
    obtain ⟨did, g', ran, later, next⟩ := ih (holder := player) (g := { g with
      state := g.state.checked, waiting := .priority player rest }) rfl
      ((over_checked _).trans going) settled.checked
    refine ⟨did, g', ?_, later, ?_⟩
    · have first : g.step (.pass holder) = .ok (g.receive (player :: rest) []) := by
        simp [step, w]
      rw [List.map_cons, run, first, receive_settled going settled]
      simp only [ran, after, List.nil_append]
    · simpa [skips, State.checked] using next

end Position

end Magic.Game
