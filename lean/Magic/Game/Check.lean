import Magic.Game.Actions

/-!
# Checking for state-based actions

A check finds every state-based action that applies, and all of them are done as one event. Then there is another check, until one finds nothing. `settle` is that as a program, and `Settles` is the rule as a statement. They agree, the statement allows one outcome and no more for the same state and choices, and `settle` always ends: `State.size` is a number every round makes smaller.
-/

namespace Magic.Game

/-- A state-based action that a check performs, and the rule it follows. -/
structure Performed where
  rule : RuleNumber
  action : Action
  deriving DecidableEq, Repr

/-- `p` is a state-based action to perform now. There is none once the game is over. -/
@[cites "704.3" "104.1"]
def Applies (c : Choices) (s : State) (p : Performed) : Prop :=
  s.over = false ∧ ∃ r ∈ stateBased, p.rule = r.cite.rule ∧ r.Applies c s p.action

def applicable (c : Choices) (s : State) : List Performed :=
  if s.over then [] else
    stateBased.flatMap fun r => (r.find c s).map (⟨r.cite.rule, ·⟩)

theorem mem_applicable {c : Choices} {s : State} {p : Performed} :
    p ∈ applicable c s ↔ Applies c s p := by
  obtain ⟨rule, action⟩ := p
  unfold applicable Applies
  split <;> rename_i over
  · simp [over]
  · simp only [List.mem_flatMap, List.mem_map, StateBased.mem_find, Performed.mk.injEq]
    constructor
    · rintro ⟨r, hr, a, ha, rfl, rfl⟩
      exact ⟨by simpa using over, r, hr, rfl, ha⟩
    · rintro ⟨_, r, hr, rfl, ha⟩
      exact ⟨r, hr, action, ha, rfl, rfl⟩

/-! ## The choices a check needs -/

/-- What a check stops to ask: which of these legendary permanents does their controller keep? -/
@[cites "704.5j"]
structure Question where
  player : Nat
  name : String
  among : List Nat
  deriving DecidableEq, Repr

/-- Whether the choices keep exactly one of `o` and its namesakes. -/
def State.oneKept (c : Choices) (s : State) (o : Object) : Bool :=
  ((s.namesakes o).filter fun q => q.id ∈ c.keep).length = 1

/-- Every choice this check needs has been made. -/
@[cites "704.5j"]
def Answered (c : Choices) (s : State) : Prop :=
  s.over = true ∨ ∀ o ∈ s.objects, s.Rivalled o → s.oneKept c o

/-- The choices this check needs and has not been given. Each is there once for every permanent it is about. -/
def questions (c : Choices) (s : State) : List Question :=
  if s.over then [] else
    (s.objects.filter fun o => s.Rivalled o && !s.oneKept c o).map fun o =>
      ⟨o.controller, o.name, (s.namesakes o).map Object.id⟩

theorem questions_eq_nil {c : Choices} {s : State} : questions c s = [] ↔ Answered c s := by
  unfold questions Answered
  split <;> simp_all

/-! ## One event -/

def Player.checked (p : Player) : Player := { p with drewFromEmpty := false }
def Object.checked (o : Object) : Object := { o with deathtouched := false }

/-- The state once it has been checked: what was noted for this check is forgotten. -/
@[cites "704.5b" "704.5h"]
def State.checked (s : State) : State :=
  { s with players := s.players.map Player.checked, objects := s.objects.map Object.checked }

/-- What becomes of an object when all of `acts` are performed together. One that is to cease to exist does so, one that is to go to the graveyard goes, and what else would be done to it is lost with it. -/
@[cites "704.3" "704.5" "701.8a" "701.3d" "122.3"]
def fate (acts : List Action) (o : Object) : Fate :=
  if .cease o.id ∈ acts then .gone
  else if .bury o.id ∈ acts ∨ .destroy o.id ∈ acts then .moves .graveyard
  else .stays fun o =>
    let n := if .cancel o.id ∈ acts then min o.plusOne o.minusOne else 0
    { o with
      attached := if .unattach o.id ∈ acts then none else o.attached
      plusOne := o.plusOne - n
      minusOne := o.minusOne - n }

/-- What becomes of an object when the players who lose leave the game: what they own leaves with them, and what else they control is exiled, or ceases to exist if it is a copy on the stack. -/
@[cites "104.5" "800.4a"]
def departure (acts : List Action) (o : Object) : Fate :=
  if .lose o.owner ∈ acts then .gone
  else if .lose o.controller ∈ acts then
    match o.zone with
    | .battlefield => .moves .exile
    | .stack => if o.kind = .card then .moves .exile else .gone
    | _ => .stays id
  else .stays id

/-- Whether a player has lost when all of `acts` are performed. -/
def outcome (acts : List Action) (p : Player) : Player :=
  { p with lost := p.lost || decide (.lose p.id ∈ acts) }

/-- The state after `acts` are performed as one event. Everything is read from the state before it. Players who lose leave at once, before there is another check. -/
@[cites "704.3" "104.5" "800.4a"]
def State.perform (s : State) (acts : List Action) : State :=
  let players := s.checked.players.map (outcome acts)
  (State.place { s.checked with players } (fate acts)).place (departure acts)

/-- Only which actions are performed matters, and not in what order they are listed or how often: one object can be put into the graveyard by two rules at once. -/
@[cites "704.3"]
theorem perform_congr {acts acts' : List Action} (same : ∀ a, a ∈ acts ↔ a ∈ acts') (s : State) :
    s.perform acts = s.perform acts' := by
  unfold State.perform
  have h1 : fate acts = fate acts' := by funext o; simp only [fate, same]
  have h2 : departure acts = departure acts' := by funext o; simp only [departure, same]
  have h3 : outcome acts = outcome acts' := by funext p; simp only [outcome, same]
  simp only [h1, h2, h3]

/-! ## Why it ends -/

/-- What there is of an object for state-based actions to take away. One that is not on the battlefield can only cease to exist. A permanent can also leave, be unattached, and lose pairs of counters. -/
def Object.weight (o : Object) : Nat :=
  if o.zone = .battlefield then
    2 + (if o.attached.isSome then 1 else 0) + min o.plusOne o.minusOne
  else 1

/-- A bound on the rounds left: every round makes it smaller. -/
def State.size (s : State) : Nat := s.playing.length + (s.objects.map Object.weight).sum

private theorem sum_le {α} {f g : α → Nat} (l : List α) (h : ∀ x ∈ l, f x ≤ g x) :
    (l.map f).sum ≤ (l.map g).sum := by
  induction l with
  | nil => simp
  | cons x l ih =>
    have := h x List.mem_cons_self
    have := ih fun y hy => h y (List.mem_cons_of_mem _ hy)
    simp only [List.map_cons, List.sum_cons]; omega

private theorem sum_lt {α} {f g : α → Nat} (l : List α) (h : ∀ x ∈ l, f x ≤ g x)
    (less : ∃ x ∈ l, f x < g x) : (l.map f).sum < (l.map g).sum := by
  induction l with
  | nil => simp at less
  | cons x l ih =>
    have here := h x List.mem_cons_self
    have rest := fun y hy => h y (List.mem_cons_of_mem _ hy)
    have := sum_le l rest
    simp only [List.map_cons, List.sum_cons]
    obtain ⟨y, hy, less⟩ := less
    rcases List.mem_cons.mp hy with rfl | hy
    · omega
    · have := ih rest ⟨y, hy, less⟩; omega

/-- The weight an object has after its fate. -/
private def after (fate : Object → Fate) (o : Object) : Nat :=
  match fate o with
  | .gone => 0
  | .stays change => { change o with id := o.id, zone := o.zone : Object }.weight
  | .moves zone => (o.moved 0 zone).weight

private theorem weight_place (fate : Object → Fate) (next : Nat) (objects : List Object) :
    ((place fate next objects).1.map Object.weight).sum = (objects.map (after fate)).sum := by
  induction objects generalizing next with
  | nil => simp [place]
  | cons o rest ih =>
    rw [place]
    split <;> simp_all [after, Object.weight, Object.moved]

private theorem after_fate (acts : List Action) (o : Object) : after (fate acts) o ≤ o.weight := by
  by_cases gone : .cease o.id ∈ acts
  · simp [after, fate, gone]
  by_cases buried : .bury o.id ∈ acts ∨ .destroy o.id ∈ acts
  · simp only [after, fate, gone, buried, Object.weight, Object.moved]
    simp; split <;> omega
  simp only [after, fate, gone, buried, Object.weight, ite_false]
  by_cases h : .unattach o.id ∈ acts <;> by_cases h' : .cancel o.id ∈ acts <;>
    simp only [h, h', ite_true, ite_false] <;> split <;> simp <;> omega

private theorem after_departure (acts : List Action) (o : Object) :
    after (departure acts) o ≤ o.weight := by
  unfold after departure
  split <;> rename_i h <;> split at h <;> try split at h
  all_goals try split at h
  all_goals try split at h
  all_goals cases h
  all_goals simp_all [Object.weight, Object.moved]
  all_goals omega

/-- What an action needs in order to take something away: what every state-based action here finds before it acts. -/
private def Able (s : State) : Action → Prop
  | .lose p => ∃ q ∈ s.playing, q.id = p
  | .cease i => ∃ o ∈ s.objects, o.id = i
  | .bury i | .destroy i => ∃ o ∈ s.objects, o.id = i ∧ o.zone = .battlefield
  | .unattach i => ∃ o ∈ s.objects, o.id = i ∧ o.zone = .battlefield ∧ o.attached.isSome
  | .cancel i => ∃ o ∈ s.objects, o.id = i ∧ o.zone = .battlefield ∧ 0 < o.plusOne ∧ 0 < o.minusOne

private theorem able {c : Choices} {s : State} {r : StateBased} (hr : r ∈ stateBased) {a : Action}
    (h : r.Applies c s a) : Able s a := by
  simp only [stateBased, List.mem_cons, List.not_mem_nil, or_false] at hr
  rcases hr with rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl
  all_goals
    obtain ⟨x, hx, when_, rfl⟩ := h
    simp_all [Able]
  all_goals exact ⟨x, hx, by simp_all⟩

/-- An action that is able to take something from an object leaves less of it. -/
private theorem after_fate_lt {acts : List Action} {o : Object}
    (h : .cease o.id ∈ acts ∨ o.zone = .battlefield ∧
      (.bury o.id ∈ acts ∨ .destroy o.id ∈ acts ∨
        .unattach o.id ∈ acts ∧ o.attached.isSome ∨
        .cancel o.id ∈ acts ∧ 0 < o.plusOne ∧ 0 < o.minusOne)) :
    after (fate acts) o < o.weight := by
  by_cases gone : .cease o.id ∈ acts
  · simp only [after, fate, gone, ite_true, Object.weight]; split <;> omega
  by_cases buried : .bury o.id ∈ acts ∨ .destroy o.id ∈ acts
  · have field : o.zone = .battlefield := by simp_all
    simp [after, fate, gone, buried, Object.weight, Object.moved, field]; omega
  have field : o.zone = .battlefield := by simp_all
  simp only [not_or] at buried
  simp only [gone, buried, field, false_or, true_and] at h
  simp only [after, fate, gone, buried, Object.weight, field, ite_false, ite_true, or_false]
  by_cases h1 : .unattach o.id ∈ acts <;> by_cases h2 : .cancel o.id ∈ acts <;>
    simp only [h1, h2, ite_true, ite_false, true_and, false_and, or_false, false_or] at h ⊢ <;>
    simp <;> (try rcases h with h | h) <;> (try simp only [h, ite_true]) <;> omega

private theorem playing_le (acts : List Action) (players : List Player) :
    ((players.map (outcome acts)).filter fun p => !p.lost).length ≤ (players.filter fun p => !p.lost).length := by
  induction players with
  | nil => simp
  | cons p rest ih => 
    simp only [List.map_cons, List.filter_cons]
    split <;> split <;> simp_all [outcome] <;> omega

private theorem playing_lt {acts : List Action} {players : List Player}
    (h : ∃ p ∈ players, p.lost = false ∧ Action.lose p.id ∈ acts) :
    ((players.map (outcome acts)).filter fun p => !p.lost).length < (players.filter fun p => !p.lost).length := by
  induction players with
  | nil => simp at h
  | cons p rest ih =>
    have := playing_le acts rest
    obtain ⟨q, hq, still, loses⟩ := h
    simp only [List.map_cons, List.filter_cons]
    rcases List.mem_cons.mp hq with rfl | hq
    · simp [outcome, still, loses]; omega
    · have := ih ⟨q, hq, still, loses⟩
      split <;> split <;> simp_all [outcome] <;> omega

private theorem after_checked (acts : List Action) (o : Object) :
    after (fate acts) o.checked = after (fate acts) o := by
  have id : o.checked.id = o.id := rfl
  by_cases gone : .cease o.id ∈ acts
  · simp only [after, fate, id, gone, ite_true]
  by_cases buried : .bury o.id ∈ acts ∨ .destroy o.id ∈ acts <;>
    simp only [after, fate, id, gone, buried, ite_true, ite_false] <;> rfl

private theorem size_perform (s : State) (acts : List Action) :
    (s.perform acts).size ≤
      ((s.players.map (outcome acts)).filter fun p => !p.lost).length + (s.objects.map (after (fate acts))).sum := by
  have objects : ((s.perform acts).objects.map Object.weight).sum ≤
      (s.objects.map (after (fate acts))).sum := by
    simp only [State.perform, State.place, weight_place]
    refine Nat.le_trans (sum_le _ fun o _ => after_departure acts o) ?_
    rw [weight_place, State.checked, List.map_map]
    exact sum_le _ fun o _ => Nat.le_of_eq (after_checked acts o)
  have players : (s.perform acts).playing.length =
      ((s.players.map (outcome acts)).filter fun p => !p.lost).length := by
    simp only [State.perform, State.place, State.playing, State.checked, List.map_map,
      List.filter_map, List.length_map]
    rfl
  unfold State.size
  omega

/-- Every round makes the state smaller: whatever else is performed with it, one action that applies is enough. So no state has rounds for ever. -/
@[cites "704.3"]
theorem size_perform_lt {c : Choices} {s : State} {p : Performed} {acts : List Action}
    (h : Applies c s p) (performed : p.action ∈ acts) : (s.perform acts).size < s.size := by
  refine Nat.lt_of_le_of_lt (size_perform s acts) ?_
  obtain ⟨_, r, hr, _, h⟩ := h
  have less := able hr h
  have players := playing_le acts s.players
  have objects := sum_le s.objects fun o _ => after_fate acts o
  have object : ∀ o ∈ s.objects, after (fate acts) o < o.weight →
      (s.objects.map (after (fate acts))).sum < (s.objects.map Object.weight).sum :=
    fun o ho hlt => sum_lt s.objects (fun o _ => after_fate acts o) ⟨o, ho, hlt⟩
  unfold State.size State.playing
  generalize p.action = a at performed less
  cases a with
  | lose p =>
    obtain ⟨q, hq, rfl⟩ := less
    have hq := List.mem_filter.mp hq
    have := playing_lt ⟨q, hq.1, by simpa using hq.2, performed⟩
    omega
  | cease i =>
    obtain ⟨o, ho, rfl⟩ := less
    have := object o ho (after_fate_lt (.inl performed)); omega
  | bury i =>
    obtain ⟨o, ho, rfl, field⟩ := less
    have := object o ho (after_fate_lt (.inr ⟨field, .inl performed⟩)); omega
  | destroy i =>
    obtain ⟨o, ho, rfl, field⟩ := less
    have := object o ho (after_fate_lt (.inr ⟨field, .inr (.inl performed)⟩)); omega
  | unattach i =>
    obtain ⟨o, ho, rfl, field, some⟩ := less
    have := object o ho (after_fate_lt (.inr ⟨field, .inr (.inr (.inl ⟨performed, some⟩))⟩)); omega
  | cancel i =>
    obtain ⟨o, ho, rfl, field, both⟩ := less
    have := object o ho (after_fate_lt (.inr ⟨field, .inr (.inr (.inr ⟨performed, both⟩))⟩)); omega

/-! ## The loop, as a program -/

/-- The rounds of a check that is repeated until it finds nothing: what each performed, and the state at the end. -/
abbrev Outcome := List (List Performed) × State

/-- Where a check stops for a choice it was not given: the rounds before that, the state they led to, and what it asks. -/
structure Pending where
  rounds : List (List Performed)
  state : State
  question : Question

private theorem size_round_lt {c : Choices} {s : State} (some : applicable c s ≠ []) :
    (s.perform ((applicable c s).map (·.action))).size < s.size := by
  obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ some
  exact size_perform_lt (mem_applicable.mp hp) (List.mem_map_of_mem hp)

/-- `settle`, with a bound on its rounds and the proof that the bound is enough: where it is 0, nothing is left that could apply. -/
def settleWithin (c : Choices) :
    (bound : Nat) → (s : State) → s.size ≤ bound → Except Pending Outcome
  | 0, s, _ =>
    match questions c s with
    | question :: _ => .error ⟨[], s, question⟩
    | [] => .ok ([], s.checked)
  | bound + 1, s, enough =>
    match questions c s with
    | question :: _ => .error ⟨[], s, question⟩
    | [] =>
      if stop : applicable c s = [] then .ok ([], s.checked)
      else
        match settleWithin c bound (s.perform ((applicable c s).map (·.action)))
          (by have := size_round_lt stop; omega) with
        | .error p => .error { p with rounds := applicable c s :: p.rounds }
        | .ok (later, last) => .ok (applicable c s :: later, last)

/-- Checks for state-based actions and performs them, until a check finds none. It answers with the rounds and the state they end in, or stops before the first round that needs a choice it was not given. -/
@[cites "704.3"]
def settle (c : Choices) (s : State) : Except Pending Outcome :=
  settleWithin c s.size s (Nat.le_refl _)

/-! ## The loop, as the rule states it -/

/-- `Settles c s rounds s'`: checking `s` again and again, with the choices `c`, performs `rounds` and ends in `s'`. A round is exactly the actions that apply, in whatever order they are listed. -/
@[cites "704.3"]
inductive Settles (c : Choices) : State → List (List Performed) → State → Prop where
  | done {s} (answered : Answered c s) (nothing : ∀ p, ¬ Applies c s p) :
    Settles c s [] s.checked
  | again {s acts rounds s'} (answered : Answered c s) (some : acts ≠ [])
    (all : ∀ p, p ∈ acts ↔ Applies c s p)
    (rest : Settles c (s.perform (acts.map (·.action))) rounds s') :
    Settles c s (acts :: rounds) s'

private theorem settles_done {c : Choices} {s : State} (answered : questions c s = [])
    (stop : applicable c s = []) : Settles c s [] s.checked :=
  .done (questions_eq_nil.mp answered) fun p hp => by simpa [stop] using mem_applicable.mpr hp

/-- `settleWithin` answers with an outcome the rule allows, or else the rule has no outcome: it waits for a choice. -/
private theorem settleWithin_spec (c : Choices) (bound : Nat) (s : State) (enough : s.size ≤ bound) :
    match settleWithin c bound s enough with
    | .ok out => Settles c s out.1 out.2
    | .error _ => ∀ rounds s', ¬ Settles c s rounds s' := by
  have asks {s question rest} (asked : questions c s = question :: rest) (rounds s') :
      ¬ Settles c s rounds s' := by
    intro h
    cases h with
    | done answered | again answered => simp [questions_eq_nil.mpr answered] at asked
  induction bound generalizing s with
  | zero =>
    unfold settleWithin
    cases asked : questions c s with
    | cons question rest => exact asks asked
    | nil =>
      refine settles_done asked (Classical.byContradiction fun some => ?_)
      have := size_round_lt some; omega
  | succ bound ih =>
    unfold settleWithin
    cases asked : questions c s with
    | cons question rest => exact asks asked
    | nil =>
      by_cases stop : applicable c s = []
      · simpa [stop] using settles_done asked stop
      · have next := ih (s.perform ((applicable c s).map (·.action)))
          (by have := size_round_lt stop; omega)
        simp only [stop, dite_false]
        split at next <;> rename_i same <;> simp only [same]
        · exact .again (questions_eq_nil.mp asked) stop (fun _ => mem_applicable) next
        · intro rounds s' h
          cases h with
          | done _ nothing =>
            obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ stop
            exact nothing p (mem_applicable.mp hp)
          | again _ _ all rest =>
            refine next _ _ (perform_congr (fun a => ?_) _ ▸ rest)
            simp only [List.mem_map, all, mem_applicable]

/-- What `settle` answers is what the rule says. -/
theorem settle_sound {c : Choices} {s : State} {out : Outcome} (h : settle c s = .ok out) :
    Settles c s out.1 out.2 := by
  have := settleWithin_spec c s.size s (Nat.le_refl _)
  rwa [← settle, h] at this

/-- The state and the choices determine where it ends: not the order the actions of a round are listed in, nor anything else. -/
theorem settles_unique {c : Choices} {s s₁ s₂ : State} {r₁ r₂ : List (List Performed)}
    (h₁ : Settles c s r₁ s₁) (h₂ : Settles c s r₂ s₂) : s₁ = s₂ := by
  induction h₁ generalizing r₂ with
  | done _ nothing =>
    cases h₂ with
    | done => rfl
    | again _ some all =>
      obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ some
      exact absurd ((all p).mp hp) (nothing p)
  | again _ some all _ ih =>
    cases h₂ with
    | done _ nothing =>
      obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ some
      exact absurd ((all p).mp hp) (nothing p)
    | again _ _ all' rest =>
      refine ih (perform_congr (fun a => ?_) _ ▸ rest)
      simp only [List.mem_map, all, all']

/-- Whenever the rule says it ends in a state, `settle` answers with that state, in rounds of its own order. -/
theorem settle_complete {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (h : Settles c s rounds s') : ∃ rounds', settle c s = .ok (rounds', s') := by
  cases settled : settle c s with
  | ok out => exact ⟨out.1, by rw [← settles_unique (settle_sound settled) h]⟩
  | error question =>
    have := settleWithin_spec c s.size s (Nat.le_refl _)
    rw [← settle, settled] at this
    exact absurd h (this _ _)

/-- What a check leaves as it was is so wherever it stops: at the end, or at a choice it was not given, which is then one that state needs. -/
theorem settle_invariant {P : State → Prop} {c : Choices}
    (perform : ∀ s acts, P s → P (s.perform acts)) (checked : ∀ s, P s → P s.checked)
    {s : State} (h : P s) :
    match settle c s with
    | .ok out => P out.2
    | .error p => P p.state ∧ p.question ∈ questions c p.state := by
  suffices ∀ bound s enough, P s → match settleWithin c bound s enough with
      | .ok out => P out.2
      | .error p => P p.state ∧ p.question ∈ questions c p.state from this _ s _ h
  clear h s
  intro bound
  induction bound with
  | zero =>
    intro s _ h
    unfold settleWithin
    cases asked : questions c s with
    | cons question rest => exact ⟨h, by simp [asked]⟩
    | nil => exact checked s h
  | succ bound ih =>
    intro s _ h
    unfold settleWithin
    cases asked : questions c s with
    | cons question rest => exact ⟨h, by simp [asked]⟩
    | nil =>
      by_cases stop : applicable c s = []
      · simpa [stop] using checked s h
      · have next := ih (s.perform ((applicable c s).map (·.action)))
          (by have := size_round_lt stop; omega) (perform s _ h)
        simp only [stop, dite_false]
        split at next <;> rename_i same <;> simp only [same] <;> exact next

/-- There are no more rounds than the state's size. -/
@[cites "704.3"]
theorem settles_length {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (h : Settles c s rounds s') : rounds.length ≤ s.size := by
  induction h with
  | done => exact Nat.zero_le _
  | @again s acts _ _ _ some all _ ih =>
    obtain ⟨p, hp⟩ := List.exists_mem_of_ne_nil _ some
    have : (s.perform (acts.map (·.action))).size < s.size :=
      size_perform_lt ((all p).mp hp) (List.mem_map_of_mem hp)
    simp only [List.length_cons]; omega

/-! ## Where it stops -/

private theorem permanents_checked (s : State) :
    s.checked.permanents = s.permanents.map Object.checked := by
  simp only [State.permanents, State.checked, List.filter_map]; rfl

private theorem toughness_checked (s : State) (o : Object) :
    s.checked.toughness o.checked = s.toughness o := by
  simp only [State.toughness, State.boost, permanents_checked, List.flatMap_map]; rfl

private theorem namesakes_checked (s : State) (o : Object) :
    s.checked.namesakes o.checked = (s.namesakes o).map Object.checked := by
  simp only [State.namesakes, permanents_checked, List.filter_map]; rfl

theorem playing_checked (s : State) :
    s.checked.playing = s.playing.map Player.checked := by
  simp only [State.playing, State.checked, List.filter_map]; rfl

private theorem canEnchant_checked (s : State) (o : Object) :
    s.checked.canEnchant o.checked = s.canEnchant o := by
  funext host
  cases host <;>
    simp only [State.canEnchant, State.enchantable, permanents_checked, playing_checked,
      List.any_map] <;> rfl

private theorem canEquip_checked (s : State) (o : Object) :
    s.checked.canEquip o.checked = s.canEquip o := by
  funext host
  cases host <;> simp only [State.canEquip, permanents_checked, List.any_map]; rfl

theorem over_checked (s : State) : s.checked.over = s.over := by
  simp only [State.over, playing_checked, List.length_map]
  simp only [State.checked, List.any_map]; rfl

private theorem applies_checked {c : Choices} {s : State} {p : Performed}
    (h : Applies c s.checked p) : Applies c s p := by
  obtain ⟨over, r, hr, rule, h⟩ := h
  refine ⟨over_checked s ▸ over, r, hr, rule, ?_⟩
  clear over rule
  have players {When : Player → Prop} {a : Action} (same : ∀ p, When p.checked → When p) :
      (∃ p ∈ s.checked.playing, When p ∧ a = .lose p.id) →
        ∃ p ∈ s.playing, When p ∧ a = .lose p.id := by
    rintro ⟨q, hq, when_, rfl⟩
    rw [playing_checked] at hq
    obtain ⟨p, hp, rfl⟩ := List.mem_map.mp hq
    exact ⟨p, hp, same p when_, rfl⟩
  have objects {When When' : Object → Prop} {act : Nat → Action} {a : Action}
      (same : ∀ o, When' o.checked → When o) :
      (∃ o ∈ s.checked.objects, When' o ∧ a = act o.id) →
        ∃ o ∈ s.objects, When o ∧ a = act o.id := by
    rintro ⟨q, hq, when_, rfl⟩
    obtain ⟨o, ho, rfl⟩ := List.mem_map.mp hq
    exact ⟨o, ho, same o when_, rfl⟩
  simp only [stateBased, List.mem_cons, List.not_mem_nil, or_false] at hr
  rcases hr with rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl
  · exact players (fun _ => id) h
  · exact players (fun p h => by simp [Player.checked] at h) h
  · exact players (fun _ => id) h
  · exact objects (fun _ => id) h
  · exact objects (fun _ => id) h
  · exact objects (fun o => by simp only [toughness_checked]; exact id) h
  · exact objects (fun o => by simp only [toughness_checked]; exact id) h
  · exact objects (fun o h => by simp [Object.checked] at h) h
  · exact objects (fun _ => id) h
  · exact objects (fun o => by
      simp only [State.Rivalled, namesakes_checked, List.length_map]; exact id) h
  · exact objects (fun o => by simp only [canEnchant_checked]; exact id) h
  · exact objects (fun o => by simp only [canEquip_checked]; exact id) h
  · exact objects (fun _ => id) h
  · exact objects (fun _ => id) h

/-- When it stops, no state-based action applies to what is left. -/
@[cites "704.3"]
theorem settles_stable {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (h : Settles c s rounds s') (p : Performed) : ¬ Applies c s' p := by
  induction h with
  | done _ nothing => exact fun h => nothing p (applies_checked h)
  | again _ _ _ _ ih => exact ih

private theorem not_rivalled {c : Choices} {s : State} (answered : Answered c s)
    (nothing : ∀ p, ¬ Applies c s p) (going : s.over = false) (o : Object) (ho : o ∈ s.objects) :
    ¬ s.Rivalled o := by
  intro rivalled
  have kept := (answered.resolve_left (by simp [going])) o ho rivalled
  obtain ⟨_, _, two⟩ := rivalled
  have ⟨q, hq, goes⟩ : ∃ q ∈ s.namesakes o, q.id ∉ c.keep := by
    refine Classical.byContradiction fun none => ?_
    have all : (s.namesakes o).filter (fun q => q.id ∈ c.keep) = s.namesakes o :=
      List.filter_eq_self.mpr fun q hq => by
        simpa using Classical.byContradiction fun goes => none ⟨q, hq, goes⟩
    simp only [State.oneKept, all, decide_eq_true_eq] at kept
    omega
  simp only [State.namesakes, State.permanents, List.mem_filter, decide_eq_true_eq] at hq
  obtain ⟨⟨hq, field⟩, legendary, controller, name, _⟩ := hq
  have same : s.namesakes q = s.namesakes o := by simp only [State.namesakes, controller, name]
  exact nothing ⟨legendRule.cite.rule, .bury q.id⟩ ⟨going, legendRule, by simp [stateBased], rfl,
    q, hq, ⟨field, ⟨field, legendary, same ▸ two⟩, goes⟩, rfl⟩

/-- When it stops and the game goes on, the legend rule has nothing left to ask either: no player controls two legendary permanents with one name. -/
@[cites "704.5j"]
theorem settles_legends {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (h : Settles c s rounds s') (going : s'.over = false) : ∀ o ∈ s'.objects, ¬ s'.Rivalled o := by
  induction h with
  | done answered nothing =>
    intro q hq rivalled
    obtain ⟨o, ho, rfl⟩ := List.mem_map.mp hq
    refine not_rivalled answered nothing (over_checked _ ▸ going) o ho ?_
    simp only [State.Rivalled, namesakes_checked, List.length_map] at rivalled
    exact rivalled
  | again _ _ _ _ ih => exact ih going

/-- When it stops, nothing applies whatever would be chosen, since nothing is left to choose. -/
@[cites "704.3"]
theorem settles_settled {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (h : Settles c s rounds s') (c' : Choices) (p : Performed) : ¬ Applies c' s' p := by
  intro ⟨going, r, hr, rule, applies⟩
  have legends := settles_legends h going
  refine settles_stable h p ⟨going, r, hr, rule, ?_⟩
  simp only [stateBased, List.mem_cons, List.not_mem_nil, or_false] at hr
  rcases hr with rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl
  case' inr.inr.inr.inr.inr.inr.inr.inr.inr.inl =>
    obtain ⟨o, ho, ⟨_, rivalled, _⟩, _⟩ := applies
    exact absurd rivalled (legends o ho)
  all_goals exact applies

/-! ## Who is who afterwards -/

private theorem perform_origin (s : State) (acts : List Action) :
    s.next ≤ (s.perform acts).next ∧ ∀ o' ∈ (s.perform acts).objects,
      (∃ o ∈ s.objects, o'.id = o.id ∧ o'.zone = o.zone) ∨ s.next ≤ o'.id := by
  have first := place_origin (fate acts) s.next s.checked.objects
  have second := place_origin (departure acts) (place (fate acts) s.next s.checked.objects).2
    (place (fate acts) s.next s.checked.objects).1
  refine ⟨Nat.le_trans first.1 second.1, fun o' h => ?_⟩
  rcases second.2 o' h with ⟨q, hq, id, zone⟩ | ⟨h, _⟩
  · rcases first.2 q hq with ⟨r, hr, id', zone'⟩ | ⟨h, _⟩
    · obtain ⟨o, ho, rfl⟩ := List.mem_map.mp hr
      exact .inl ⟨o, ho, id.trans id', zone.trans zone'⟩
    · exact .inr (id ▸ h)
  · exact .inr (Nat.le_trans first.1 h)

theorem perform_sound {s : State} (sound : s.Sound) (acts : List Action) :
    (s.perform acts).Sound := by
  refine State.Sound.place (State.Sound.place (s := { s.checked with players := _ }) ⟨?_, ?_⟩ _) _
  · simpa [State.checked, Function.comp_def, Object.checked] using sound.distinct
  · intro o h
    obtain ⟨o, ho, rfl⟩ := List.mem_map.mp h
    exact sound.fresh o ho

private theorem settles_origin {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (sound : s.Sound) (h : Settles c s rounds s') :
    s'.Sound ∧ ∀ o' ∈ s'.objects,
      (∃ o ∈ s.objects, o'.id = o.id ∧ o'.zone = o.zone) ∨ s.next ≤ o'.id := by
  induction h with
  | @done s =>
    refine ⟨⟨?_, ?_⟩, fun o' h => ?_⟩
    · simpa [State.checked, Function.comp_def, Object.checked] using sound.distinct
    · intro o h
      obtain ⟨o, ho, rfl⟩ := List.mem_map.mp h
      exact sound.fresh o ho
    · obtain ⟨o, ho, rfl⟩ := List.mem_map.mp h
      exact .inl ⟨o, ho, rfl, rfl⟩
  | @again s acts _ _ _ _ _ _ ih =>
    have ⟨later, new⟩ := ih (perform_sound sound _)
    have step := perform_origin s (acts.map (·.action))
    refine ⟨later, fun o' h => ?_⟩
    rcases new o' h with ⟨q, hq, id, zone⟩ | new
    · rcases step.2 q hq with ⟨o, ho, id', zone'⟩ | new
      · exact .inl ⟨o, ho, id.trans id', zone.trans zone'⟩
      · exact .inr (id ▸ new)
    · exact .inr (Nat.le_trans step.1 new)

/-- An object that is somewhere else afterwards is a new one: where the identities were sound, they still are, and every object is either one from before, in the same zone all along, or has an identity that no object had. -/
@[cites "400.7"]
theorem settles_identity {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (sound : s.Sound) (h : Settles c s rounds s') :
    s'.Sound ∧ ∀ o' ∈ s'.objects,
      (∃ o ∈ s.objects, o'.id = o.id ∧ o'.zone = o.zone) ∨ ∀ o ∈ s.objects, o'.id ≠ o.id := by
  have origin := settles_origin sound h
  refine ⟨origin.1, fun o' h => (origin.2 o' h).imp_right fun new o ho => ?_⟩
  have := sound.fresh o ho; omega

/-- What the first check finds to destroy is gone at the end, and nothing else has its identity. -/
@[cites "704.3" "701.8a" "400.7"]
theorem settles_destroyed {c : Choices} {s s' : State} {rounds : List (List Performed)}
    (sound : s.Sound) (h : Settles c s rounds s') {rule : RuleNumber} {o : Nat}
    (applies : Applies c s ⟨rule, .destroy o⟩) : ∀ o' ∈ s'.objects, o'.id ≠ o := by
  have known : o < s.next := by
    obtain ⟨_, r, hr, _, applies⟩ := applies
    simp only [stateBased, List.mem_cons, List.not_mem_nil, or_false] at hr
    rcases hr with rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl
    all_goals
      obtain ⟨q, hq, _, e⟩ := applies
      cases e
      try exact sound.fresh q hq
  cases h with
  | done _ nothing => exact absurd applies (nothing _)
  | @again _ acts _ _ _ _ all later =>
    have destroyed : .destroy o ∈ acts.map (·.action) := List.mem_map_of_mem ((all _).mpr applies)
    have step := perform_origin s (acts.map (·.action))
    intro o' h e
    rcases (settles_origin (perform_sound sound _) later).2 o' h with ⟨q, hq, id, _⟩ | new
    · rcases place_origin (departure _) _ _ |>.2 q hq with ⟨r, hr, id', _⟩ | ⟨new, _⟩
      · rcases place_stays (fate _) _ _ r hr with ⟨t, _, id'', _, stays⟩ | new
        · have : t.id = o := by omega
          subst this
          unfold fate at stays
          simp only [destroyed, or_true, ite_true] at stays
          split at stays <;> cases stays
        · have : s.next ≤ r.id := new
          omega
      · have first := (place_origin (fate (acts.map (·.action))) s.next s.checked.objects).1
        have : s.next ≤ q.id := Nat.le_trans first new
        omega
    · have := step.1
      omega

end Magic.Game
