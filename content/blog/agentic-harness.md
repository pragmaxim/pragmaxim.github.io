---
date: 2026-12-30T00:00:00+01:00
title: "Harness, specialized for blockchain indexers"
description: "A pipeline, forged out of good habits"
imageFront: "images/blog/agentic-harness/robot-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/agentic-harness/robot-header.png"
---

Blockchains are being [indexed](../bruteforce-chain-catch-up/) to serve the public [answers the nodes are unable to serve](../blockchain-api/). Full nodes follow their chains, indexers turn the blocks into something a wallet/explorers and other subjects can query, and a coding agent could do most of the work around them: write the code, check it, benchmark it, and look into whatever went wrong overnight.

An agent with a bare shell improvises, and improvisation next to a terabyte index that takes days to rebuild is how you lose it. A specialized harness is like a CI/CD pipeline which is intelligent and has a few places where human or artificial intelligence is needed.

This post shows what the harness could look like. How the agent, the nodes and the indexers could be kept away from each other's files and keys is a separate story: [Indexing blockchain nodes autonomously without handing over the keys](../agentic-harness-sandboxing/).

## One command line for everybody

The harness could be a single Rust program, `harness`. The agent, CI and you would all use the same commands:

| Question | Commands |
|---|---|
| Is everything up? | `status`, `metrics` |
| Is the index right? | `sample`, `check-recent`, `check-txs`, `token-check` |
| Did it get slower? | `bench`, `regress`, `compare` |
| Does the API behave? | `api-e2e`, `blockbook-e2e`, `blockbook-parity` |
| What is wrong right now? | `findings`, `triage` |
| Ship it | `build`, `deploy`, `db-index-fetch` |

`harness status` is the one you would type most. Shortened, it would look like this:

```
== nodes
unit                 host     state  progress
bitcoind             prod     OK     981979/981979 100.0%
reth                 prod     OK     26727866
== indexers
indexer-btc-rocksdb  prod     TIP    981979/981979 100.0%      909.2 GB
indexer-eth-rocksdb  prod     TIP    26727866/26727866 100.0%  1333.0 GB
indexer-eth-rocksdb  staging  TIP    26727866/26727866 100.0%  1333.0 GB
== ci
bench                prod     RUN    ~74s left
review               prod     QUEUED next in ~76s
```

Two habits would make the commands safe to hand to an agent:

- **A command knows its preconditions.** `deploy` would refuse a dirty checkout, a closed PR, or an index that is still being copied. A benchmark wouldn't start while a historical sync runs.
- **A command knows where it belongs.** You could ask from any machine. It would run next to the node, the index or the findings it needs.

## Code decides whether, an agent decides why

This is the rule the rest would hang on. Whether two balances differ, or a benchmark got slower, is arithmetic. It needs no language model, and it should give the same answer every night. Why they differ is a question for somebody who can read the code, the history and the open issues.

So the checks would be plain code that writes **findings** into a small database. The same problem seen twice would be one finding, not two. An agent would read the findings later, all of them together.

## The pipeline

Every box below could be a workflow that calls the harness or a small script. Hexagons would be the only places where an agent runs. Either `Claude code`, `Codex` or a local model if it requires privacy.

```mermaid
flowchart TB
  subgraph Triggers
    TAG[release tag]
    MASTER[push to master]
    PR[pull request]
    CLOCK[<b>ci-clock</b><br/>the schedule]
  end
  subgraph You["What you read and decide"]
    PROD[<b>production</b><br/>deployed by hand]
    ONPR[<b>the PR</b><br/>is it good to merge?]
    ISSUES[<b>issues</b><br/>causes, acceptance, backlog]
    DIGEST[<b>Pipeline digest</b><br/>summary of the day]
    CLEANUP[<b>cleanup PR</b><br/>small fixes of triage]
  end
  subgraph Workflows
    RELEASE[<b>release.yml</b><br/>deploys to staging, tests it]
    DEPS[<b>deps.yml</b><br/>updates the crates]
    ACCEPTING[<b>accepting.yml</b><br/>labels implemented issues]
    CI[<b>ci.yml</b><br/>checks the code]
    REVIEW{{"<b>review.yml</b><br/>an agent reviews the PR"}}
    INSTALL[<b>install.yml</b><br/>installs harness on production]
    BENCH[<b>bench.yml</b><br/>measures performance]
    WATCH[<b>watch.yml</b><br/>checks the live indexers]
    TRIAGE{{"<b>triage.yml</b><br/>an agent finds root causes"}}
  end
  subgraph State
    RESULTS[(<b>bench results</b><br/>speed of each commit)]
    FINDINGS[(<b>findings</b><br/>what the checks found)]
    EVIDENCE[(<b>metrics, samples</b><br/>how the indexers did)]
  end
  TAG --> RELEASE
  MASTER --> ACCEPTING
  MASTER --> CI
  PR --> CI
  CLOCK -- "01:00" --> CI
  CLOCK -- "indexers idle" --> BENCH
  CLOCK -- "02:00" --> WATCH
  CLOCK -- "Mondays 04:00" --> DEPS
  DEPS -- "one PR" --> PR
  RELEASE --> PROD
  CI -- "PR passed" --> REVIEW
  CI -- "push to master passed" --> INSTALL
  CI -- "passed" --> BENCH
  WATCH -- "then" --> TRIAGE
  CI --> ONPR
  REVIEW --> ONPR
  BENCH --> ONPR
  ACCEPTING --> ISSUES
  ISSUES <--> TRIAGE
  DIGEST <--> TRIAGE
  TRIAGE --> CLEANUP
  BENCH <--> RESULTS
  CI --> FINDINGS
  BENCH --> FINDINGS
  WATCH --> FINDINGS
  FINDINGS <--> TRIAGE
  WATCH <--> EVIDENCE
  EVIDENCE --> TRIAGE
```

## Triage: root causes, not alarms

Fast development produces findings in bulk, and one bad design can show up as dozens of them. Fixing those one by one is a rabbit hole. The triage agent would have to group them by suspected cause first, then rank the possible causes by how many findings each explains, and name the cheapest test that would tell them apart. If the cause is a design decision, it would stop there and ask you.

It should also be kept quiet, by code and not only by its prompt:

- at most one new issue and one new cleanup PR a day; an open issue would get a comment instead
- a service that is down would never become an issue, only a line in the daily digest
- a change to the CI configuration, where the agent's own limits are, would never be pushed; you would get the diff
- it would run at most four times a day, with a time limit

Merging and restarting would not be its job at all, and its prompt should say so.

The result could be one pinned issue a day, the **Pipeline digest**: what is new, what waits for your decision, what was noise and why. You would answer in its comments, and the next run would carry the answer out.

## What the harness is not

It would be a **set of good habits, not a software factory**. It would automate repetitive tasks which produce outcomes which require intelligence to evaluate. It wouldn't stop an agent that has been tricked, or a node that has been broken into. That takes separate users and the kernel, and it is [the other half of the story](../agentic-harness-sandboxing/).
