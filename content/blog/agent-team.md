---
date: 2026-12-30T12:00:00+01:00
title: "AI team: architect, manager, reviewer and engineers"
description: "How to tame complexity in the long term"
imageFront: "images/blog/agent-team/team-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/agent-team/team-header.png"
---

Using only one agent as most people started with in past years is doable for small projects. Complex projects require a team of agents. You can think of developing a complex project like a tree that branches out, much like an organizational hierarchy. With Claude, you can achieve this by supervising agents in layers. After [many attempts](../../presentations/project-development-ai-guide/) to find something that suits me, I found a sweet spot in just 4 kinds:

| Who | Started by | Does | Hands over |
|---|---|---|---|
| **Architect** | you, with `/architect` in plan mode | finds the surprises before anybody writes code | a spec with steps, as an umbrella issue or a plan |
| **Manager** | you, with `/manager` and that spec, or a list of small issues | orders the steps, briefs, tests, merges | merged PRs, and a table of decisions and sacrifices |
| **Engineers** | the manager, one for each step | write the code, answer the review | a clean PR |
| **CI reviewer** | CI, one session for each PR | reads the whole PR once, then what each push changed | findings, important or not |

You talk to the first two. For work you'd rather do together, `/engineer` starts a single engineer with you.

Each of them follows a skill, a markdown file the agent loads when it needs it.

## The architect finds the surprises first

```mermaid
flowchart LR
  ASK(["<b>You</b>, in plan mode<br/>/architect + what you want"]) --> DRAFT["scout, then <b>draft</b><br/>spec, steps, open risks"]
  DRAFT --> OK{"<b>You</b><br/>approve?"}
  OK -- "no" --> DRAFT
  OK -- "yes" --> SPIKE["<b>spike</b> each risk<br/>throwaway worktree"]
  SPIKE --> ATTACK["<b>review</b> the plan<br/>what would we revert?"]
  ATTACK -- "new risk" --> SPIKE
  ATTACK -- "none left" --> PLAN[("<b>umbrella issue</b><br/>or <b>plan with spec</b>")]
  classDef you fill:#fde68a,stroke:#b45309,color:#1f2937
  class ASK,OK you
```

Architect does exactly what architect does, it knows roadmap, it plans a multi-step spec and it hands it over to manager for implementation with engineers.

## The manager keeps the engineers in order

```mermaid
flowchart LR
  ASK(["<b>You</b><br/>/manager + umbrella<br/>issue, plan or<br/>small issues"]) --> PICK["<b>pick</b> the steps whose<br/>dependencies are met"]
  PICK -- "sequential:<br/>on the last PR" --> ENG["<b>engineers</b><br/>a subagent and a<br/>worktree each<br/>solution → PR"]
  PICK -- "parallel:<br/>from master" --> ENG
  ENG -- "each push" --> REV["<b>CI reviewer</b><br/>one session a PR:<br/>all of it once, then<br/>what changed"]
  REV -- "important<br/>findings" --> ENG
  REV -- "clean" --> TEST{"<b>manager</b><br/>tests it"}
  TEST -- "fails" --> ENG
  TEST -- "passes" --> MERGE["<b>merge</b><br/>or leave to you"]
  MERGE -- "steps left" --> PICK
  MERGE -- "all done" --> TABLE(["<b>You</b> read the table<br/>of decisions and<br/>sacrifices"])
  classDef you fill:#fde68a,stroke:#b45309,color:#1f2937
  classDef ci fill:#bfdbfe,stroke:#1d4ed8,color:#1f2937
  class ASK,TABLE you
  class REV ci
```

- **Sequential** steps are stacked PRs. The next engineer starts on top of a clean PR while the manager still tests it.
- **Parallel** steps branch from master, and only if the plan says so: two steps that touch the same file are never parallel.
- A step that needs two parallel ones waits until both are merged, as a PR has one base.

Each engineer and its reviewer go back and forth until the PR is clean, without the manager. Both keep their context: the
engineer remembers why the code is as it is, and the reviewer what it has already read and said.

Then the manager tests the PR against its spec by running it, which a review can't do. What fails goes back to the same engineer and to the same reviewer since there is a review session per PR.
