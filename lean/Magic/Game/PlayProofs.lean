import Magic.Game.Play
import Magic.Game.SpellProofs

/-!
# What is proved of the machine

That what is offered is exactly what `step` performs, that steps come in the order of the rules, that a player who receives priority receives it when no state-based action applies, that the spell on top of the stack resolves when all players have passed and the step ends when there is none, that a player plays no more than one land a turn, and that there is always something to do until the game is over.
-/

namespace Magic.Game

/-! ## States a game can be played from -/

/-- The identities are sound, and there are players. That no object is in two zones needs no proof: an object has one zone, and by `State.Sound` no two are one. -/
structure State.Ready (s : State) : Prop where
  sound : s.Sound
  seated : s.players ≠ []

/-- No state-based action applies, whatever players would choose. -/
@[cites "704.3"]
def State.Settled (s : State) : Prop := ∀ c p, ¬ Applies c s p

namespace State

theorem Ready.place {s : State} (h : s.Ready) (fate : Object → Fate) : (s.place fate).Ready where
  sound := h.sound.place fate
  seated := h.seated

theorem Ready.players {s : State} (h : s.Ready) (f : Player → Player) :
    State.Ready { s with players := s.players.map f } where
  sound := ⟨h.sound.distinct, h.sound.fresh⟩
  seated := by simpa using h.seated

theorem Ready.checked {s : State} (h : s.Ready) : s.checked.Ready where
  sound := ⟨by simpa [State.checked, Function.comp_def, Object.checked] using h.sound.distinct,
    fun o ho => by obtain ⟨o, h', rfl⟩ := List.mem_map.mp ho; exact h.sound.fresh o h'⟩
  seated := by simpa [State.checked] using h.seated

theorem Ready.perform {s : State} (h : s.Ready) (acts : List Action) : (s.perform acts).Ready :=
  ((h.checked.players _).place _).place _

theorem Ready.concede {s : State} (h : s.Ready) (player : Nat) : (s.concede player).Ready :=
  (h.players _).place _

theorem Ready.draw {s : State} (h : s.Ready) (player : Nat) : (s.draw player).Ready := by
  unfold State.draw
  split
  · exact h.players _
  · exact h.place _

theorem Ready.discard {s : State} (h : s.Ready) (cards : List Nat) : (s.discard cards).Ready :=
  h.place _

theorem Ready.change {s : State} (h : s.Ready) (change : Object → Object) :
    (s.change change).Ready := h.place _

theorem Ready.put {s : State} (h : s.Ready) (object : Nat) (zone : Zone)
    (change : Object → Object) : (s.put object zone change).Ready := (h.place _).change _

theorem Ready.propose {s : State} (h : s.Ready) (card player : Nat) :
    (s.propose card player).Ready := ⟨h.sound.propose card player, h.seated⟩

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

/-- A spell that resolves leaves the state one a game can be played from. -/
theorem Ready.resolve {s : State} (h : s.Ready) (going : s.over = false) (spell : Object) :
    (s.resolve spell).2.Ready ∧ (s.resolve spell).2.over = false := by
  refine Closed.resolve (P := fun s => s.Ready ∧ s.over = false)
    ⟨fun _ h => ⟨h.1.place _, h.2⟩, fun {s f} same h => ⟨h.1.players _, ?_⟩⟩ spell ⟨h, going⟩
  have going := h.2
  simp only [State.over, State.playing, List.filter_map, List.any_map, List.length_map,
    Function.comp_def, fun p => (same p).1] at going ⊢
  exact going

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

/-- When a player leaves, the spells they own or control leave the stack, and the others stay as they are. -/
@[cites "800.4a"]
theorem stack_concede (s : State) (player : Nat) : (s.concede player).stack =
    s.stack.filter fun o => o.owner ≠ player ∧ o.controller ≠ player := by
  refine place_kept _ _ _ fun o _ => ?_
  by_cases owner : o.owner = player
  · simp [departure, owner]
  by_cases controller : o.controller = player
  · cases zone : o.zone
    case stack => by_cases card : o.kind = .card <;>
      simp [departure, owner, controller, zone, card, Object.moved]
    all_goals simp [departure, owner, controller, zone, Object.moved]
  · simp [departure, owner, controller]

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
  have found (p : Object → Bool) (l : List Object) (f : Object → Step) (r : Refusal) :
      (∃ s, (l.find? p).elim (.error r : Except Refusal Step) (fun o => .ok (f o)) = .ok s) ↔
        ∃ o ∈ l, p o = true := by
    cases h : l.find? p with
    | none => simpa using h
    | some o =>
      exact ⟨fun _ => ⟨o, List.mem_of_find?_eq_some h, List.find?_some h⟩, fun _ => ⟨_, rfl⟩⟩
  unfold permits legal step
  cases g.waiting <;> cases e <;> simp only [branch, ok_iff, error_iff, found] <;>
    simp [Offer.admits, admit_mayAttack, admit_mayBlock, admit_divisions, admit_targets] <;> grind

/-! ## Positions a game comes to -/

/-- What is so of a spell that is being cast in a state: it is on top of the stack, and under it is what was there before, in order. -/
@[cites "601.2a" "734.1"]
structure _root_.Magic.Game.Casting.Posed (casting : Casting) (s : State) : Prop where
  before : casting.before.Ready
  players : casting.before.players = s.players
  here : casting.player ∈ s.playing.map Player.id
  top : ∃ o, s.stack = o :: casting.before.stack ∧ o.id = casting.spell ∧
    o.owner = casting.player ∧ o.controller = casting.player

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
    | .target casting => g.state.over = false ∧ casting.Posed g.state ∧
      ∀ want ∈ casting.wants, g.state.targets want ≠ []
    | .pay casting => g.state.over = false ∧ casting.Posed g.state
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
  receiveActive_begun (g := { g with state := g.state.untap g.active, phase := .beginning .upkeep, lands := 0 })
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

private theorem resolve_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (rests : g.phase.rests = true) (once : (fighting g.attacks).Nodup) (spell : Object) :
    Begun (g.resolve spell).2 :=
  have after := ready.resolve going spell
  receiveActive_begun (g := { g with state := _ }) after.1 after.2 rests once

private theorem proceed_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (rests : g.phase.rests = true) (once : (fighting g.attacks).Nodup) : Begun g.proceed.2 := by
  unfold proceed
  split
  · exact advance_begun ready going once
  · exact resolve_begun ready going rests once _

/-! ### While a spell is cast -/

private theorem over_players {s s' : State} (same : s'.players = s.players) : s'.over = s.over := by
  cases s; cases s'; cases same; rfl

private theorem askTargets_posed {g : Position} {casting : Casting} (ready : g.state.Ready)
    (going : g.state.over = false) (rests : g.phase.rests = true)
    (once : (fighting g.attacks).Nodup) (posed : casting.Posed g.state) :
    (g.askTargets casting).2.WellPosed := by
  unfold askTargets
  split
  · exact ⟨ready, rests, once, going, posed⟩
  split
  · rename_i some
    exact ⟨ready, rests, once, going, posed, some⟩
  · refine ⟨posed.before, rests, once, (over_players posed.players).trans going, fun p hp => ?_⟩
    have same : casting.before.playing = g.state.playing := by
      simp only [State.playing, posed.players]
    rcases List.mem_cons.mp hp with rfl | hp
    · rw [same]; exact posed.here
    · exact (casting.before.turnOrder_perm _).mem_iff.mp (List.mem_of_mem_tail hp)

private theorem hand_mem {s : State} {player : Nat} {o : Object} (h : o ∈ s.hand player) :
    o ∈ s.objects ∧ o.zone = .hand ∧ o.owner = player := by
  simpa [State.hand] using h

private theorem propose_posed {g : Position} {player : Nat} {o : Object} (ready : g.state.Ready)
    (going : g.state.over = false) (rests : g.phase.rests = true)
    (once : (fighting g.attacks).Nodup) (here : player ∈ g.state.playing.map Player.id)
    (held : o ∈ g.state.hand player) : (g.propose player o).2.WellPosed := by
  obtain ⟨ho, zone, owner⟩ := hand_mem held
  refine askTargets_posed (g := { g with state := g.state.propose o.id player })
    (ready.propose _ _) going rests once ⟨ready, rfl, here, _,
      State.propose_stack ready.sound ho (by simp [zone]) player, rfl, owner, rfl⟩

/-- A spell that is cast has something to ask: there is a target for each that it wants, in the state it is put on the stack in as in the one before. -/
theorem propose_asks {g : Position} {player : Nat} {o : Object} (ready : g.state.Ready)
    (held : o ∈ g.state.hand player) (castable : g.Castable player o) (holder : Nat)
    (rest : List Nat) : (g.propose player o).2.waiting ≠ .priority holder rest := by
  obtain ⟨ho, zone, _⟩ := hand_mem held
  have same (want : Want) := State.targets_congr
    (State.propose_permanents ready.sound ho (by simp [zone]) player)
    (State.propose_players g.state o.id player) want
  have all : ∀ want ∈ o.wants, (g.state.propose o.id player).targets want ≠ [] := fun want h =>
    same want ▸ castable.2.2.2 want h
  simp only [propose, askTargets, after]
  split <;> simp

private theorem stack_aim {s : State} (sound : s.Sound) {o : Object} {rest : List Object}
    (top : s.stack = o :: rest) (chosen : List Host) :
    (s.aim o.id chosen).stack = { o with targets := chosen } :: rest := by
  have distinct : (s.stack.map Object.id).Nodup :=
    sound.distinct.sublist (List.filter_sublist.map _)
  have zone : o.zone = .stack := by
    have : o ∈ s.stack := top ▸ List.mem_cons_self
    simpa [State.stack] using (List.mem_filter.mp this).2
  rw [top, List.map_cons, List.nodup_cons] at distinct
  unfold State.aim State.stack
  rw [State.change_objects, List.filter_map]
  have same : (fun q : Object => decide (q.zone = .stack)) ∘ (fun q : Object =>
      let q' := if q.id = o.id then { q with targets := chosen } else q
      { q' with id := q.id, zone := q.zone }) = fun q => decide (q.zone = .stack) := rfl
  have top' : s.objects.filter (fun q => decide (q.zone = .stack)) = o :: rest := top
  simp only at same ⊢
  rw [same, top', List.map_cons]
  simp only [ite_true]
  refine congrArg (List.cons _) ?_
  rw [List.map_congr_left (g := id) fun q hq => ?_, List.map_id]
  have : q.id ≠ o.id := fun e => distinct.1 (e ▸ List.mem_map_of_mem hq)
  simp [this]

private theorem target_posed {g : Position} {casting : Casting} (ready : g.state.Ready)
    (going : g.state.over = false) (rests : g.phase.rests = true)
    (once : (fighting g.attacks).Nodup) (posed : casting.Posed g.state) (chosen : List Host) :
    (g.target casting chosen).2.WellPosed := by
  obtain ⟨o, top, same, owner, controller⟩ := posed.top
  refine ⟨ready.change _, rests, once, going, posed.before, posed.players, posed.here,
    { o with targets := chosen }, ?_, same, owner, controller⟩
  simp only [target, ← same]
  exact stack_aim ready.sound top chosen

private theorem receive_from {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (rests : g.phase.rests = true) (once : (fighting g.attacks).Nodup) (player : Nat) :
    Begun (g.receive (g.state.turnOrder player) []).2 := by
  have everyone := g.state.turnOrder_perm player
  have spec := receive_spec [] ready rests once (ready.turnOrder going player) fun _ hp =>
    everyone.mem_iff.mp hp
  exact ⟨spec.1, fun holder rest h => ⟨(spec.2 holder rest h).1, (spec.2 holder rest h).2 everyone⟩⟩

private theorem play_begun {g : Position} (ready : g.state.Ready) (going : g.state.over = false)
    (rests : g.phase.rests = true) (once : (fighting g.attacks).Nodup) (player card : Nat) :
    Begun (g.play player card).2 :=
  receive_from (g := { g with state := g.state.put card .battlefield _, lands := g.lands + 1 })
    (ready.put _ _ _) going rests once player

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

/-- Another player leaves while a spell is cast. It is still on top of the stack, and both the state and the one to go back to are without them. -/
theorem without_posed {s : State} {casting : Casting} (posed : casting.Posed s)
    {player : Nat} (other : player ≠ casting.player) :
    (casting.without player).Posed (s.concede player) := by
  obtain ⟨o, top, same, owner, controller⟩ := posed.top
  refine ⟨posed.before.concede player, ?_, playing_concede (Ne.symm other) posed.here,
    o, ?_, same, owner, controller⟩
  · simp only [Casting.without, State.concede, State.place, posed.players]
  · rw [State.stack_concede, top, List.filter_cons, ite_eq_left_of_eq_true]
    · exact congrArg _ (State.stack_concede _ _).symm
    · simp [owner, controller, Ne.symm other]

/-- The player who has priority, or who had it when they began to cast the spell they are casting. -/
def holder (g : Position) : Option Nat :=
  match g.waiting with
  | .priority player _ => some player
  | .target casting | .pay casting => some casting.player
  | _ => none

/-- What a concession comes to, in a position that is played on from. -/
private theorem concede_spec {g : Position} (posed : g.WellPosed) (on : g.waiting ≠ .over)
    (player : Nat) :
    (g.concede player).2.WellPosed ∧
      ∀ holder rest, (g.concede player).2.waiting = .priority holder rest →
        (∀ other, g.holder = some other → player = other) →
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
  have without {casting : Casting} := without_posed (s := g.state) (casting := casting) (player := player)
  generalize g.state.concede player = state at *
  unfold holder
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
        fun _ _ _ same => absurd (same holder rfl) other⟩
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
  | target casting =>
    simp only [waiting] at waits
    dsimp only
    split
    · have spec := receive_from (g := { g with state }) ready going posed.rests posed.once player
      exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
    · rename_i other
      exact ⟨askTargets_posed (g := { g with state }) ready going posed.rests posed.once
        (without waits.2.1 other), fun _ _ _ same => absurd (same casting.player rfl) other⟩
  | pay casting =>
    simp only [waiting] at waits
    dsimp only
    split
    · have spec := receive_from (g := { g with state }) ready going posed.rests posed.once player
      exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
    · rename_i other
      exact ⟨⟨ready, posed.rests, posed.once, going, without waits.2 other⟩, fun _ _ h => by cases h⟩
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
        (∀ p other, e = .concede p → g.holder = some other → p = other) →
          g'.state.Settled := by
  have waits := posed.waits
  unfold step at h
  cases waiting : g.waiting <;> cases e <;> simp only [waiting] at h waits <;>
    (try split at h) <;> (try split at h) <;> (try cases h)
  case h_1 =>
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    have spec := proceed_begun posed.ready waits.1 posed.rests posed.once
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
  case priority.play.isFalse.isTrue =>
    rename_i player card _ _
    have spec := play_begun posed.ready waits.1 posed.rests posed.once player card
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
  case priority.cast.isFalse =>
    rename_i player card mine
    cases found : (g.state.hand player).find? fun o => o.id = card ∧ g.Castable player o with
    | none => rw [found] at h; cases h
    | some o =>
      rw [found] at h
      have h := Except.ok.inj h
      obtain rfl := congrArg Prod.snd h
      have here : player ∈ g.state.playing.map Player.id :=
        (Decidable.not_not.mp mine) ▸ waits.2 _ List.mem_cons_self
      have castable := List.find?_some found
      simp only [decide_eq_true_eq] at castable
      refine ⟨propose_posed posed.ready waits.1 posed.rests posed.once here
        (List.mem_of_find?_eq_some found), fun h r w _ => ?_⟩
      exact absurd w (propose_asks posed.ready (List.mem_of_find?_eq_some found) castable.2 h r)
  case target.target.isFalse.isTrue =>
    exact ⟨target_posed posed.ready waits.1 posed.rests posed.once waits.2.1 _, fun _ _ w => by cases w⟩
  case pay.pay.isFalse =>
    have spec := receive_from posed.ready waits.1 posed.rests posed.once ‹Casting›.player
    exact ⟨spec.posed, fun h r w _ => (spec.priority h r w).1⟩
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
    (concede_spec posed (by simp [waiting]) _).2 h r w fun other same => only _ other rfl same⟩

/-- Every event that is performed leads to a position that can be played on from. -/
theorem step_wellPosed {g g' : Position} {e : Event} {did : List Did} (posed : g.WellPosed)
    (h : g.step e = .ok (did, g')) : g'.WellPosed := (step_spec posed h).1

/-- Wherever an event has a player with priority, no state-based action applies, with one exception: when a player who did not have priority concedes, the one who has it keeps it, or has it again if the spell they were casting is undone, and there is no check until a player would receive priority again. -/
@[cites "117.5" "704.3" "800.4a"]
theorem step_settled {g g' : Position} {e : Event} {did : List Did} {holder : Nat} {rest : List Nat}
    (posed : g.WellPosed) (h : g.step e = .ok (did, g')) (w : g'.waiting = .priority holder rest)
    (only : ∀ p other, e = .concede p → g.holder = some other → p = other) :
    g'.state.Settled := (step_spec posed h).2 holder rest w only

/-- When a phase or step ends and a player has priority after that, no state-based action applies, and that player and those who receive it next are all the players in the game. -/
@[cites "117.3a" "117.4" "117.5"]
theorem advance_everyone {g : Position} (posed : g.WellPosed) (going : g.state.over = false)
    {holder : Nat} {rest : List Nat} (w : g.advance.2.waiting = .priority holder rest) :
    g.advance.2.state.Settled ∧
      (holder :: rest).Perm (g.advance.2.state.playing.map Player.id) :=
  (advance_begun posed.ready going posed.once).priority holder rest w

/-! ## It never sticks -/

private theorem exists_targets {s : State} {wants : List Want}
    (some : ∀ want ∈ wants, s.targets want ≠ []) : ∃ chosen, s.TargetsLegal wants chosen := by
  induction wants with
  | nil => exact ⟨[], rfl, by simp⟩
  | cons want wants ih =>
    obtain ⟨chosen, length, legal⟩ := ih fun w h => some w (List.mem_cons_of_mem _ h)
    obtain ⟨host, legal'⟩ := List.exists_mem_of_ne_nil _ (some want List.mem_cons_self)
    refine ⟨host :: chosen, by simp [length], fun p hp => ?_⟩
    rcases List.mem_cons.mp hp with rfl | hp
    · exact mem_targets.mp legal'
    · exact legal p hp

private theorem legal_answer {g : Position} (posed : g.WellPosed) (on : g.waiting ≠ .over) :
    ∃ e, g.permits e = true ∧ e.kind ∉ [.concede, .play, .cast] := by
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
  | target casting =>
    simp only [waiting] at waits
    obtain ⟨chosen, legal⟩ := exists_targets waits.2.2
    exact ⟨.target casting.player chosen, by simp [Offer.admits, admit_targets, legal],
      by simp [Event.kind]⟩
  | pay casting =>
    exact ⟨.pay casting.player, by simp [Offer.admits], by simp [Event.kind]⟩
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

/-- Until the game is over there is something to do, and not only to concede. -/
@[cites "117.3d" "601.2c" "601.2h" "704.5j" "508.1" "509.1" "510.1c" "514.1"]
theorem legal_progress {g : Position} (posed : g.WellPosed) (on : g.waiting ≠ .over) :
    ∃ e, g.permits e = true ∧ e.kind ≠ .concede := by
  obtain ⟨e, he, other⟩ := legal_answer posed on
  exact ⟨e, he, fun same => other (by simp [same])⟩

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
      .at p .priority ∈ controls ∧ .at p .keep ∈ controls ∧
        .at p .target ∈ controls ∧ .at p .pay ∈ controls := by decide +kernel
  have here := all g.phase g.phase.mem_turn rests
  unfold control mode
  cases waiting : g.waiting <;> simp only [waiting] at waits ⊢
  case priority => exact here.1
  case keep => exact here.2.1
  case target => exact here.2.2.1
  case pay => exact here.2.2.2
  all_goals first | decide | (rw [waits.2.1]; decide)

/-- Every event that is legal is of a kind that the control state is listed with. -/
theorem offers_listed {g : Position} {e : Event} (h : g.permits e = true) :
    e.kind ∈ g.control.offers := by
  unfold control mode
  unfold permits legal at h
  cases waiting : g.waiting <;> simp only [waiting] at h ⊢ <;> cases e <;>
    simp_all [Control.offers, Mode.offers, Offer.admits, Event.kind]
  obtain ⟨_, _, playable, _⟩ := h
  exact playable.2.1.2.1

/-- And there is a legal event of each of those kinds, but that a player with priority may have nothing to play or to cast. What they have is in `Playable` and `Castable`, and `legal_iff` says it of those too. -/
theorem offers_iff {g : Position} (posed : g.WellPosed) {kind : EventKind} (land : kind ≠ .play)
    (spell : kind ≠ .cast) :
    kind ∈ g.control.offers ↔ ∃ e, g.permits e = true ∧ e.kind = kind := by
  by_cases on : g.waiting = .over
  · simp [control, mode, permits, legal, on, Control.offers]
  have ⟨e, he, other⟩ := legal_answer posed on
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
        simp [Control.offers, Mode.offers, concede, land, spell] at h he <;>
        cases e <;> simp_all [Offer.admits, Event.kind]
  · rintro ⟨e, he, rfl⟩
    exact offers_listed he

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

private theorem leads_resolve (g : Position) (spell : Object) :
    Leads g.moment (began (g.resolve spell).1) (g.resolve spell).2.moment :=
  leads_receive { g with state := _ } _ _ rfl

private theorem leads_askTargets (g : Position) (casting : Casting) :
    Leads g.moment (began (g.askTargets casting).1) (g.askTargets casting).2.moment := by
  unfold askTargets
  split
  · rfl
  · split <;> rfl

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
  rotate_left
  · split
    · exact leads_receive _ _ _ rfl
    · exact leads_askTargets { g with state := g.state.concede player, waiting := .target _ } _
  · split
    · exact leads_receive _ _ _ rfl
    · rfl
  rotate_left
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
    unfold proceed
    split
    · exact leads_advance g
    · exact leads_resolve g _
  case h_2 =>
    obtain rfl := congrArg Prod.fst (Except.ok.inj h)
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    exact leads_receive _ _ _ rfl
  case keep.keep.isFalse.isTrue =>
    obtain rfl := congrArg Prod.fst (Except.ok.inj h)
    obtain rfl := congrArg Prod.snd (Except.ok.inj h)
    exact leads_receive _ _ _ rfl
  case priority.play.isFalse.isTrue =>
    exact leads_receive { g with state := _, lands := g.lands + 1 } _ _ rfl
  case priority.cast.isFalse =>
    rename_i player card _
    cases found : (g.state.hand player).find? fun o => o.id = card ∧ g.Castable player o with
    | none => rw [found] at h; cases h
    | some o =>
      rw [found] at h
      cases h
      exact leads_askTargets { g with state := g.state.propose o.id player } _
  case target.target.isFalse.isTrue => rfl
  case pay.pay.isFalse => exact leads_receive _ _ _ rfl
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

/-- When the player with priority and then each of those to follow pass, and nothing else happens, every one of those passes is performed, and then what follows when all have passed. In between nothing changes but what a check forgets. -/
private theorem run_passes_proceed {g : Position} {holder : Nat} {rest : List Nat}
    (w : g.waiting = .priority holder rest) (going : g.state.over = false)
    (settled : g.state.Settled) :
    ∃ g' : Position, g.run ((holder :: rest).map .pass) = .ok g'.proceed ∧
      (g'.turn = g.turn ∧ g'.phase = g.phase ∧ g'.skips = g.skips) ∧
        g'.state.stack.map Object.id = g.state.stack.map Object.id := by
  induction rest generalizing g holder with
  | nil => exact ⟨g, by simp [run, step, w, after], ⟨rfl, rfl, rfl⟩, rfl⟩
  | cons player rest ih =>
    obtain ⟨g', ran, ⟨turn, phase, skips⟩, stack⟩ := ih (holder := player) (g := { g with
      state := g.state.checked, waiting := .priority player rest }) rfl
      ((over_checked _).trans going) settled.checked
    refine ⟨g', ?_, ⟨turn, phase, skips.trans ?_⟩, stack.trans ?_⟩
    · have first : g.step (.pass holder) = .ok (g.receive (player :: rest) []) := by
        simp [step, w]
      rw [List.map_cons, run, first, receive_settled going settled]
      simp only [ran, after, List.nil_append]
    · simp [Position.skips, State.checked]
    · simp only [State.stack, State.checked, List.filter_map, List.map_map]; rfl

/-- When all players pass in succession with the stack empty, the phase or step ends: what begins is the one that is next. By `advance_everyone`, `resolve_everyone` and `cast_everyone` those who pass are all the players in the game. -/
@[cites "117.3d" "117.4" "500.2"]
theorem run_passes {g : Position} {holder : Nat} {rest : List Nat}
    (w : g.waiting = .priority holder rest) (going : g.state.over = false)
    (settled : g.state.Settled) (empty : g.state.stack = []) :
    ∃ did g', g.run ((holder :: rest).map .pass) = .ok (did, g') ∧ ∃ later,
      began did = ⟨g.turn, (g.phase.next g.skips).getD (.ending .cleanup)⟩ :: later := by
  obtain ⟨g', ran, ⟨turn, phase, skips⟩, stack⟩ := run_passes_proceed w going settled
  have empty' : g'.state.stack = [] := by simpa [empty] using stack
  have next : g'.proceed = g'.advance := by unfold proceed; rw [empty']
  refine ⟨_, _, next ▸ ran, ?_⟩
  rw [← turn, ← phase, ← skips]
  exact began_enter _ _

/-- When they do with a spell on the stack, the one on top resolves, and no phase or step ends or begins. -/
@[cites "117.3d" "117.4" "405.5" "608.1" "500.2"]
theorem run_passes_resolve {g : Position} {holder : Nat} {rest : List Nat}
    (w : g.waiting = .priority holder rest) (going : g.state.over = false)
    (settled : g.state.Settled) {spell : Object} {under : List Object}
    (top : g.state.stack = spell :: under) :
    ∃ did g', g.run ((holder :: rest).map .pass) = .ok (did, g') ∧
      (∃ came later, did = .resolved spell.id came :: later) ∧
        began did = [] ∧ g'.moment = g.moment := by
  obtain ⟨g', ran, ⟨turn, phase, _⟩, stack⟩ := run_passes_proceed w going settled
  have ⟨spell', under', top', same⟩ : ∃ spell' under', g'.state.stack = spell' :: under' ∧
      spell'.id = spell.id := by
    rw [top] at stack
    cases found : g'.state.stack with
    | nil => simp [found] at stack
    | cons spell' under' =>
      rw [found, List.map_cons, List.map_cons] at stack
      exact ⟨spell', under', rfl, (List.cons.inj stack).1⟩
  have here : g'.moment = g.moment := by simp only [moment, turn, phase]
  have next : g'.proceed = g'.resolve spell' := by unfold proceed; rw [top']
  refine ⟨_, _, next ▸ ran, ?_⟩
  have quiet := began_receive { g' with state := (g'.state.resolve spell').2 }
    ((g'.state.resolve spell').2.turnOrder g'.active) []
  exact ⟨⟨_, _, by rw [← same]; rfl⟩, quiet.1, quiet.2.trans here⟩

/-! ## Who has priority after that -/

private theorem turnOrder_head {s : State} (seats : (s.players.map Player.id).Nodup) {player : Nat}
    (here : player ∈ s.playing.map Player.id) : ∃ rest, s.turnOrder player = player :: rest := by
  obtain ⟨p, hp, rfl⟩ := List.mem_map.mp here
  obtain ⟨hp, still⟩ := List.mem_filter.mp hp
  have drop : ∃ rest, s.players.dropWhile (fun q => decide (q.id ≠ p.id)) = p :: rest := by
    generalize s.players = players at *
    induction players with
    | nil => cases hp
    | cons q players ih =>
      simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and] at seats
      rcases List.mem_cons.mp hp with rfl | hp
      · exact ⟨players, by simp⟩
      · have other : q.id ≠ p.id := fun e => seats.1 p hp e.symm
        obtain ⟨rest, h⟩ := ih seats.2 hp
        exact ⟨rest, by simpa [other] using h⟩
  obtain ⟨rest, drop⟩ := drop
  unfold State.turnOrder
  rw [drop, List.cons_append, List.filter_cons, ite_eq_left_of_eq_true _ _ (by simpa using still)]
  exact ⟨_, rfl⟩

private theorem seats_settle {s : State} (c : Choices) {ids : List Nat}
    (h : s.players.map Player.id = ids) : match settle c s with
      | .ok out => out.2.players.map Player.id = ids
      | .error p => p.state.players.map Player.id = ids ∧ p.question ∈ questions c p.state :=
  settle_invariant (P := fun s => s.players.map Player.id = ids)
    (fun s acts h => by
      simp only [State.perform, State.place, State.checked, List.map_map]; exact h)
    (fun s h => by simp only [State.checked, List.map_map]; exact h) h

/-- The player it is given to is the one who receives priority, if they are in the game and the check before it has not made them lose. -/
private theorem receive_first {g : Position} {player holder : Nat} {rest : List Nat}
    (seats : (g.state.players.map Player.id).Nodup) (here : player ∈ g.state.playing.map Player.id)
    (w : (g.receive (g.state.turnOrder player) []).2.waiting = .priority holder rest)
    (still : player ∈ (g.receive (g.state.turnOrder player) []).2.state.playing.map Player.id) :
    holder = player := by
  have seats' := seats_settle (s := g.state) ⟨[]⟩ rfl
  obtain ⟨later, order⟩ := turnOrder_head seats here
  unfold receive at w still
  cases settled : settle ⟨[]⟩ g.state with
  | error p => simp [settled] at w
  | ok out =>
    simp only [settled] at w still seats'
    obtain ⟨later', order'⟩ := turnOrder_head (seats' ▸ seats) still
    unfold requeue at w
    rw [order] at w
    split at w
    · cases w
    · split at w <;> rename_i same <;> split at same <;> cases w
      · exact (List.cons.inj same).1.symm
      · rw [List.headD_cons, order'] at same; exact (List.cons.inj same).1.symm

/-- After a spell has resolved, or has not, a player has priority only when no state-based action applies. They and those to follow are all the players in the game, and the first of them is the active player, if they are still in it. -/
@[cites "117.3b" "117.5" "704.3"]
theorem resolve_everyone {g : Position} (posed : g.WellPosed) (going : g.state.over = false)
    (spell : Object) {holder : Nat} {rest : List Nat}
    (w : (g.resolve spell).2.waiting = .priority holder rest) :
    (g.resolve spell).2.state.Settled ∧
      (holder :: rest).Perm ((g.resolve spell).2.state.playing.map Player.id) ∧
        ((g.state.players.map Player.id).Nodup → g.active ∈ g.state.playing.map Player.id →
          g.active ∈ (g.resolve spell).2.state.playing.map Player.id → holder = g.active) := by
  have begun := (resolve_begun posed.ready going posed.rests posed.once spell).priority holder rest w
  refine ⟨begun.1, begun.2, fun seats here still => ?_⟩
  have same : State.Closed fun s => s.players.map Player.id = g.state.players.map Player.id ∧
      s.playing.map Player.id = g.state.playing.map Player.id := by
    refine ⟨fun _ h => h, fun {s f} kept h => ⟨?_, ?_⟩⟩
    · simp only [List.map_map, Function.comp_def, fun p => (kept p).2]; exact h.1
    · simp only [State.playing, List.filter_map, List.map_map, Function.comp_def,
        fun p => (kept p).1, fun p => (kept p).2]; exact h.2
  have same := same.resolve spell ⟨rfl, rfl⟩
  exact receive_first (g := { g with state := (g.state.resolve spell).2 }) (same.1 ▸ seats)
    (same.2 ▸ here) w still

/-- The same is so when a spell has been cast, and then the first is the player who cast it. -/
@[cites "117.3c" "601.2i" "117.5" "704.3"]
theorem cast_everyone {g : Position} (posed : g.WellPosed) {casting : Casting}
    (pays : g.waiting = .pay casting) {holder : Nat} {rest : List Nat}
    (w : (g.cast casting).2.waiting = .priority holder rest) :
    (g.cast casting).2.state.Settled ∧
      (holder :: rest).Perm ((g.cast casting).2.state.playing.map Player.id) ∧
        ((g.state.players.map Player.id).Nodup →
          casting.player ∈ (g.cast casting).2.state.playing.map Player.id →
            holder = casting.player) := by
  have waits := posed.waits
  simp only [pays] at waits
  have begun := (receive_from posed.ready waits.1 posed.rests posed.once casting.player).priority
    holder rest w
  exact ⟨begun.1, begun.2, fun seats still => receive_first seats waits.2.here w still⟩

end Position

end Magic.Game
