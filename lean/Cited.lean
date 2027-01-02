import Magic.Audit

/-!
# `cited`: how much of the rules is formalised here

By section, how many of the edition's rules a `cites` names, and which. It is the list `citations_exist` is proved of, and not a search of the source. A rule that is cited has a definition that says something the rule says, and not always all of it.
-/

open Magic

def main : IO Unit := do
  let cited := citations.map (·.2)
  let sections := pinned.sections.map fun s =>
    let rules := s.entries.map fun e => RuleNumber.mk s.number e.rule e.sub
    (s.number, rules.length, rules.filter cited.contains)
  let total := (sections.map (·.2.1)).sum
  let count := (sections.map (·.2.2.length)).sum
  IO.println s!"{count} of the {total} rules effective {pinned.effective}"
  for (number, all, here) in sections do
    unless here.isEmpty do
      IO.println s!"{number}: {here.length} of {all}: {" ".intercalate (here.map toString)}"
