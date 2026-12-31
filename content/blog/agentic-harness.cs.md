---
date: 2026-12-30T00:00:00+01:00
title: "Harness specializovaný na blockchain indexery"
description: "Dobré návyky pro kódovacího agenta"
imageFront: "images/blog/agentic-harness/robot-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/agentic-harness/robot-header.png"
---

Blockchainy se [indexují](../bruteforce-chain-catch-up/), aby veřejnost dostala [odpovědi, které jí samotné nody dát neumí](../blockchain-api/). Full nody sledují své chainy, indexery převádějí bloky na něco, na co se mohou ptát peněženky, explorery a další, a většinu práce kolem nich by mohl dělat kódovací agent: psát kód, kontrolovat ho, měřit jeho výkon a zjišťovat, co se v noci pokazilo.

Agent s holým shellem improvizuje, a improvizovat vedle terabajtového indexu, jehož nové sestavení trvá dny, je způsob, jak o něj přijít. Specializovaný harness je jako CI/CD pipeline, která je inteligentní a má několik míst, kde je potřeba lidská nebo umělá inteligence.

Tento článek ukazuje, jak by takový harness mohl vypadat. Jak by se daly agent, nody a indexery držet dál od cizích souborů a klíčů, je samostatný příběh: [Autonomní indexování blockchain nodů bez předání klíčů](../agentic-harness-sandboxing/).

## Jedna příkazová řádka pro všechny

Harness by mohl být jediný program v Rustu, `harness`. Agent, CI i vy byste používali stejné příkazy:

| Otázka | Příkazy |
|---|---|
| Běží všechno? | `status`, `metrics` |
| Je index správně? | `sample`, `check-recent`, `check-txs`, `token-check` |
| Zpomalilo se to? | `bench`, `regress`, `compare` |
| Chová se API, jak má? | `api-e2e`, `blockbook-e2e`, `blockbook-parity` |
| Co je právě teď špatně? | `findings`, `triage` |
| Vydat to | `build`, `deploy`, `db-index-fetch` |

Nejčastěji byste psali `harness status`. Zkráceně by vypadal takto:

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

Příkazy by bylo bezpečné svěřit agentovi díky dvěma návykům:

- **Příkaz zná své předpoklady.** `deploy` by odmítl checkout s necommitnutými změnami, zavřený PR nebo index, který se ještě kopíruje. Benchmark by se nespustil, dokud běží historická synchronizace.
- **Příkaz ví, kam patří.** Ptát byste se mohli z libovolného stroje. Běžel by vedle nodu, indexu nebo nálezů, které potřebuje.

## O tom, zda, rozhoduje kód, o tom, proč, agent

Na tomto pravidle by stálo všechno ostatní. Jestli se dva zůstatky liší nebo jestli se benchmark zpomalil, je aritmetika. Nepotřebuje jazykový model a měla by každou noc dát stejnou odpověď. Proč se liší, je otázka pro někoho, kdo umí číst kód, historii a otevřené issues.

Kontroly by tedy byly obyčejný kód, který zapisuje **nálezy** do malé databáze. Stejný problém spatřený dvakrát by byl jeden nález, ne dva. Agent by si nálezy přečetl později, všechny najednou.

## Pipeline

Každý obdélník níže by mohl být workflow, které volá harness nebo malý skript. Šestiúhelníky by byly jediná místa, kde běží agent. Buď `Claude code`, `Codex`, nebo lokální model, pokud je potřeba soukromí.

```mermaid
flowchart TB
  subgraph Triggers["Spouštěče"]
    TAG[release tag]
    MASTER[push do masteru]
    PR[pull request]
    CLOCK[<b>ci-clock</b><br/>rozvrh]
  end
  subgraph You["Co čtete a o čem rozhodujete"]
    PROD[<b>production</b><br/>nasazuje se ručně]
    ONPR[<b>the PR</b><br/>je dobrý k mergi?]
    ISSUES[<b>issues</b><br/>příčiny, akceptace, backlog]
    DIGEST[<b>Pipeline digest</b><br/>souhrn dne]
    CLEANUP[<b>úklidový PR</b><br/>drobné opravy z triage]
  end
  subgraph Workflows
    RELEASE[<b>release.yml</b><br/>nasadí na staging a otestuje]
    DEPS[<b>deps.yml</b><br/>aktualizuje crates]
    ACCEPTING[<b>accepting.yml</b><br/>označí hotová issues]
    CI[<b>ci.yml</b><br/>kontroluje kód]
    REVIEW{{"<b>review.yml</b><br/>agent dělá review PR"}}
    INSTALL[<b>install.yml</b><br/>instaluje harness do produkce]
    BENCH[<b>bench.yml</b><br/>měří výkon]
    WATCH[<b>watch.yml</b><br/>kontroluje živé indexery]
    TRIAGE{{"<b>triage.yml</b><br/>agent hledá příčiny"}}
  end
  subgraph State["Stav"]
    RESULTS[(<b>výsledky benchmarků</b><br/>rychlost každého commitu)]
    FINDINGS[(<b>nálezy</b><br/>co kontroly našly)]
    EVIDENCE[(<b>metriky, vzorky</b><br/>jak si indexery vedly)]
  end
  TAG --> RELEASE
  MASTER --> ACCEPTING
  MASTER --> CI
  PR --> CI
  CLOCK -- "01:00" --> CI
  CLOCK -- "indexery nečinné" --> BENCH
  CLOCK -- "02:00" --> WATCH
  CLOCK -- "pondělí 04:00" --> DEPS
  DEPS -- "jeden PR" --> PR
  RELEASE --> PROD
  CI -- "PR prošel" --> REVIEW
  CI -- "push do masteru prošel" --> INSTALL
  CI -- "prošlo" --> BENCH
  WATCH -- "potom" --> TRIAGE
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

## Triage: příčiny, ne poplachy

Rychlý vývoj produkuje nálezy ve velkém a jeden špatný návrh se může projevit desítkami z nich. Opravovat je jeden po druhém je králičí nora. Triage agent by je musel nejdřív seskupit podle předpokládané příčiny, pak možné příčiny seřadit podle toho, kolik nálezů každá vysvětluje, a navrhnout nejlevnější test, který by je od sebe odlišil. Pokud je příčinou rozhodnutí v návrhu, zastavil by se a zeptal se vás.

Také by se měl držet zpátky, a to díky kódu, nejen díky promptu:

- nejvýše jedno nové issue a jeden nový úklidový PR denně; otevřené issue by místo toho dostalo komentář
- služba, která neběží, by se nikdy nestala issue, jen řádkem v denním přehledu
- změna konfigurace CI, kde jsou i limity samotného agenta, by se nikdy nepushla; dostali byste diff
- běžel by nejvýše čtyřikrát denně, s časovým limitem

Mergovat a restartovat by vůbec nebyla jeho práce a jeho prompt by to měl říkat.

Výsledkem by mohlo být jedno připnuté issue denně, **Pipeline digest**: co je nového, co čeká na vaše rozhodnutí, co byl šum a proč. Odpovídali byste v komentářích a další běh by odpověď provedl.

## Co harness není

Byla by to **sada dobrých návyků, ne továrna na software**. Automatizoval by opakované úkoly, jejichž výsledky musí vyhodnotit inteligence. Nezastavil by agenta, kterého někdo oklamal, ani node, do kterého se někdo naboural. Na to jsou potřeba oddělení uživatelé a kernel, a to je [druhá polovina příběhu](../agentic-harness-sandboxing/).
