import Magic.Game.Check
import Magic.Game.Spells

/-!
# What is proved of spells

What putting a card on the stack changes, and what resolving a spell does: that the newest spell is the one on top, that nothing else on the stack moves, and that a spell whose targets are all illegal changes nothing but where it is.
-/

namespace Magic.Game

/-! ## What changes the stack -/

/-- Something that stays true of a state whatever happens to its objects, so long as nothing is put on the stack, and whatever happens to its players, so long as they are the same ones and nobody loses. -/
structure State.Closed (P : State → Prop) : Prop where
  place : ∀ {s : State} {fate : Object → Fate}, (∀ o, fate o ≠ .moves .stack) → P s → P (s.place fate)
  players : ∀ {s : State} {f : Player → Player}, (∀ p, (f p).lost = p.lost ∧ (f p).id = p.id) →
    P s → P { s with players := s.players.map f }

/-- Of the objects of some kind those that stay are left, in order, if nothing else becomes one of them. -/
theorem place_kept {kind keep : Object → Bool} (fate : Object → Fate) (next : Nat)
    (objects : List Object)
    (h : ∀ o ∈ objects, match fate o with
      | .gone => kind o = true → keep o = false
      | .stays change => change = id ∧ (kind o = true → keep o = true)
      | .moves zone => (kind o = true → keep o = false) ∧ ∀ id, kind (o.moved id zone) = false) :
    (place fate next objects).1.filter kind = (objects.filter kind).filter keep := by
  induction objects generalizing next with
  | nil => simp [place]
  | cons o rest ih =>
    have here := h o List.mem_cons_self
    have rest := fun next => ih next fun q hq => h q (List.mem_cons_of_mem _ hq)
    rw [place]
    split <;> rename_i same <;> simp only [same] at here <;> by_cases k : kind o = true <;>
      simp_all

/-- Where nothing is put on the stack, what is there after an event was there before, and in the same order. -/
@[cites "405.2"]
theorem State.place_stack (s : State) {fate : Object → Fate} (away : ∀ o, fate o ≠ .moves .stack) :
    ((s.place fate).stack.map Object.id).Sublist (s.stack.map Object.id) := by
  have all (next : Nat) (objects : List Object) :
      (((Game.place fate next objects).1.filter fun o => o.zone = .stack).map Object.id).Sublist
        ((objects.filter fun o => o.zone = .stack).map Object.id) := by
    induction objects generalizing next with
    | nil => simp [Game.place]
    | cons o rest ih =>
      have := away o
      rw [Game.place]
      by_cases zone : o.zone = .stack <;> split <;>
        simp_all [Object.moved]
      all_goals first
        | exact ih _
        | exact (ih _).cons _
        | (split <;> simp_all)
  exact all s.next s.objects

namespace State

/-! ## Putting one object somewhere else -/

theorem Sound.put {s : State} (h : s.Sound) (object : Nat) (zone : Zone)
    (change : Object → Object) : (s.put object zone change).Sound :=
  (h.place _).place _

private theorem Closed.put {P : State → Prop} (closed : Closed P) {s : State} (object : Nat)
    {zone : Zone} (away : zone ≠ .stack) (change : Object → Object) (h : P s) :
    P (s.put object zone change) := by
  refine closed.place (fun _ => by simp) (closed.place (fun o => ?_) h)
  split <;> simp [away]

/-! ## Onto the stack -/

private theorem first {s : State} (sound : s.Sound) {o : Object} (ho : o ∈ s.objects) :
    s.objects.filter (fun q => decide (q.id = o.id)) = [o] := by
  have only : ∀ q ∈ s.objects, q.id = o.id → q = o := fun q hq => sound.same hq ho
  have distinct := sound.distinct
  generalize s.objects = objects at *
  induction objects with
  | nil => cases ho
  | cons p rest ih =>
    simp only [List.map_cons, List.nodup_cons, List.mem_map, not_exists, not_and] at distinct
    rcases List.mem_cons.mp ho with rfl | ho
    · have none : rest.filter (fun q => decide (q.id = o.id)) = [] := by
        simpa using distinct.1
      simp [none]
    · have other : p.id ≠ o.id := fun e => distinct.1 o ho e.symm
      simp [other, ih ho (fun q hq => only q (List.mem_cons_of_mem _ hq)) distinct.2]

private theorem reordered {s : State} (h : s.Sound) (first : Object → Bool) :
    State.Sound { s with objects := s.objects.filter first ++ s.objects.filter (!first ·) } where
  distinct := ((List.filter_append_perm first s.objects).map _).nodup_iff.mpr h.distinct
  fresh o ho := h.fresh o ((List.filter_append_perm first s.objects).mem_iff.mp ho)

theorem Sound.propose {s : State} (h : s.Sound) (card player : Nat) : (s.propose card player).Sound :=
  (reordered h _).put _ _ _

/-- The card is the first of the objects, as the spell it has become, and the others are what they were. -/
theorem propose_objects {s : State} (sound : s.Sound) {o : Object} (ho : o ∈ s.objects)
    (player : Nat) : (s.propose o.id player).objects =
      { o.moved s.next .stack with controller := player } ::
        s.objects.filter fun q => q.id ≠ o.id := by
  unfold propose
  simp only
  rw [put_objects (reordered sound _), first sound ho]
  simp only [List.cons_append, List.nil_append, List.map_cons, ite_true]
  refine congrArg (List.cons _) ?_
  rw [List.map_congr_left (g := id) fun q hq => ?_, List.map_id]
  · simp
  · have : q.id ≠ o.id := by simpa using (List.mem_filter.mp hq).2
    simp [this]

/-- What is put on the stack is put on top of all that is there. -/
@[cites "405.2" "601.2a"]
theorem propose_stack {s : State} (sound : s.Sound) {o : Object} (ho : o ∈ s.objects)
    (elsewhere : o.zone ≠ .stack) (player : Nat) : (s.propose o.id player).stack =
      { o.moved s.next .stack with controller := player } :: s.stack := by
  simp only [stack, propose_objects sound ho]
  rw [List.filter_cons, ite_eq_left_of_eq_true _ _ (by simp [Object.moved]), List.filter_filter]
  refine congrArg _ (List.filter_congr fun q hq => ?_)
  by_cases same : q.id = o.id
  · simp [sound.same hq ho same, elsewhere]
  · simp [same]

/-- It leaves the permanents as they were, and so what can be targeted. -/
theorem propose_permanents {s : State} (sound : s.Sound) {o : Object} (ho : o ∈ s.objects)
    (elsewhere : o.zone ≠ .battlefield) (player : Nat) :
    (s.propose o.id player).permanents = s.permanents := by
  simp only [permanents, propose_objects sound ho]
  rw [List.filter_cons, ite_eq_right_of_eq_false _ _ (by simp [Object.moved]), List.filter_filter]
  refine List.filter_congr fun q hq => ?_
  by_cases same : q.id = o.id
  · simp [sound.same hq ho same, elsewhere]
  · simp [same]

theorem propose_players (s : State) (card player : Nat) :
    (s.propose card player).players = s.players := rfl

/-- What can be targeted is read from the permanents and the players. -/
theorem targets_congr {s s' : State} (permanents : s'.permanents = s.permanents)
    (players : s'.players = s.players) (want : Want) : s'.targets want = s.targets want := by
  have playing : s'.playing = s.playing := by simp only [State.playing, players]
  simp only [targets, permanents, playing]
  refine List.filter_congr fun host _ => decide_eq_decide.mpr ?_
  cases want <;> cases host <;>
    simp only [Targetable, enchantable, permanents, playing]

/-! ## Resolving -/

private theorem Closed.change {P : State → Prop} (closed : Closed P) {s : State}
    (change : Object → Object) (h : P s) : P (s.change change) :=
  closed.place (fun _ => by simp) h

theorem Closed.draw {P : State → Prop} (closed : Closed P) {s : State} (player : Nat) (h : P s) :
    P (s.draw player) := by
  unfold State.draw
  split
  · exact closed.players (fun p => by split <;> exact ⟨rfl, rfl⟩) h
  · exact closed.place (fun o => by split <;> simp) h

theorem Closed.deal {P : State → Prop} (closed : Closed P) {s : State} (dealt : List Damage)
    (h : P s) : P (s.deal dealt) :=
  closed.change _ (closed.players (fun _ => ⟨rfl, rfl⟩) h)

private theorem Closed.draws {P : State → Prop} (closed : Closed P) {s : State} (player count : Nat)
    (h : P s) : P (s.draws player count).2 := by
  induction count generalizing s with
  | zero => exact h
  | succ count ih => exact ih (closed.draw player h)

private theorem Closed.live {P : State → Prop} (closed : Closed P) {s : State} (player : Nat)
    (change : Int) (h : P s) : P (s.live player change) :=
  closed.players (fun p => by split <;> exact ⟨rfl, rfl⟩) h

private theorem Closed.apply {P : State → Prop} (closed : Closed P) {s : State} (spell : Object)
    (effect : Effect) (target : Option Host) (h : P s) : P (s.apply spell effect target).2 := by
  unfold State.apply
  split
  · split
    · exact closed.deal _ h
    · exact h
  · split
    · exact closed.put _ (by simp) _ h
    · exact h
  · exact closed.draws _ _ h
  · exact closed.live _ _ h
  · exact closed.live _ _ h
  · exact h
  · exact h

private theorem Closed.follow {P : State → Prop} (closed : Closed P) {s : State} (spell : Object)
    (aimed : List (Effect × Option Host)) (h : P s) : P (s.follow spell aimed).2 := by
  induction aimed generalizing s with
  | nil => exact h
  | cons first later ih => exact ih (closed.apply spell first.1 first.2 h)

/-- Nothing that resolves puts anything on the stack or has a player lose. -/
theorem Closed.resolve {P : State → Prop} (closed : Closed P) {s : State} (spell : Object)
    (h : P s) : P (s.resolve spell).2 := by
  unfold State.resolve
  split
  · exact closed.put _ (by simp) _ h
  · split
    · exact closed.put _ (by simp) _ (closed.follow _ _ h)
    · exact closed.put _ (by simp) _ h

/-- A spell of which every target is illegal does nothing, and changes nothing but its own zone: no player, and no object but the card, which is a new one in its owner's graveyard. -/
@[cites "608.2b" "608.3b"]
theorem resolve_missed {s : State} (sound : s.Sound) {spell : Object} (missed : s.Missed spell) :
    (s.resolve spell).1 = .unresolved ∧ (s.resolve spell).2.players = s.players ∧
      (s.resolve spell).2.objects =
        s.objects.map fun o => if o.id = spell.id then o.moved s.next .graveyard else o := by
  unfold State.resolve
  rw [ite_eq_left missed]
  refine ⟨rfl, rfl, ?_⟩
  rw [put_objects sound]
  rfl

/-- Where one of several targets is illegal, the effect that has it does nothing. -/
@[cites "608.2b"]
theorem apply_illegal (s : State) (spell : Object) {effect : Effect} (wants : effect.want ≠ none) :
    s.apply spell effect none = ([], s) := by
  cases effect <;> first | rfl | simp [Effect.want] at wants

/-- A permanent spell that resolves is a permanent, new, of the spell's controller, and as a creature it cannot attack yet. Nothing else changes. -/
@[cites "608.3a" "608.3c" "302.6" "400.7"]
theorem resolve_permanent {s : State} (sound : s.Sound) {spell : Object}
    (legal : ¬ s.Missed spell) (permanent : spell.isInstruction = false) :
    (s.resolve spell).1 = .entered s.next ∧ (s.resolve spell).2.players = s.players ∧
      (s.resolve spell).2.objects = s.objects.map fun o =>
        if o.id = spell.id then { o.moved s.next .battlefield with
          controller := spell.controller, sick := true, attached := spell.targets.head? } else o := by
  unfold State.resolve
  rw [ite_eq_right legal, permanent]
  refine ⟨rfl, rfl, ?_⟩
  simp only [Bool.false_eq_true, ite_false]
  rw [put_objects sound]
  rfl

/-- Once it has resolved, or has not, a spell is no longer on the stack or anywhere else as the object it was. -/
@[cites "608.2n" "608.3a" "400.7"]
theorem resolve_gone {s : State} (sound : s.Sound) {spell : Object} (ho : spell ∈ s.objects) :
    ∀ o ∈ (s.resolve spell).2.objects, o.id ≠ spell.id := by
  have gone {s : State} (sound : s.Sound) (fresh : spell.id < s.next) (zone : Zone)
      (change : Object → Object) : ∀ o ∈ (s.put spell.id zone change).objects, o.id ≠ spell.id := by
    intro o h
    rw [put_objects sound] at h
    obtain ⟨q, _, rfl⟩ := List.mem_map.mp h
    split
    · simp only; omega
    · assumption
  have fresh := sound.fresh spell ho
  have closed : Closed fun s' => s'.Sound ∧ s.next ≤ s'.next :=
    ⟨fun _ h => ⟨h.1.place _, Nat.le_trans h.2 (place_origin _ _ _).1⟩,
      fun _ h => ⟨⟨h.1.distinct, h.1.fresh⟩, h.2⟩⟩
  unfold State.resolve
  split
  · exact gone sound fresh _ _
  · split
    · have := closed.follow spell (s.aimed spell.effects spell.targets) ⟨sound, Nat.le_refl _⟩
      exact gone this.1 (Nat.lt_of_lt_of_le fresh this.2) _ _
    · exact gone sound fresh _ _

end State

end Magic.Game
