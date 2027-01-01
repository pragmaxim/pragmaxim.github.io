---
date: 2026-12-30T12:00:00+01:00
title: "Tým agentů: architekt, manažer, reviewer a inženýři"
description: "Čtyři druhy agentů, a vy mluvíte se dvěma"
imageFront: "images/blog/agent-team/team-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/agent-team/team-header.png"
---

Používat jen jednoho agenta, jak většina lidí v minulých letech začínala, se dá u malých projektů. Složité projekty potřebují tým agentů. Po [mnoha pokusech](../../presentations/project-development-ai-guide/) najít něco, co mi vyhovuje, jsem našel ideální řešení v pouhých 4 druzích:

| Kdo | Kdo ho spouští | Co dělá | Co předává |
|---|---|---|---|
| **Architekt** | vy, pomocí `/architect` v plan módu | najde překvapení dřív, než někdo začne psát kód | specifikaci s kroky, jako zastřešující issue nebo plán |
| **Manažer** | vy, pomocí `/manager` a té specifikace, nebo seznamu malých issues | řadí kroky, zadává, testuje, merguje | zmergované PR a tabulku rozhodnutí a obětí |
| **Inženýři** | manažer, jednoho na každý krok | píšou kód, odpovídají na review | čisté PR |
| **CI reviewer** | CI, jednu session na každé PR | přečte jednou celé PR, pak to, co změnil každý push | nálezy, důležité i nedůležité |

Vy mluvíte s prvními dvěma. Na práci, kterou chcete raději dělat společně, spustí `/engineer` jednoho inženýra, který pracuje s vámi.

Každý z nich se řídí skillem, markdown souborem, který si agent načte, když ho potřebuje.

## Architekt nejdřív najde překvapení

```mermaid
flowchart LR
  ASK(["<b>Vy</b>, v plan módu<br/>/architect + co chcete"]) --> DRAFT["průzkum, pak <b>návrh</b><br/>specifikace, kroky, rizika"]
  DRAFT --> OK{"<b>Vy</b><br/>schválíte?"}
  OK -- "ne" --> DRAFT
  OK -- "ano" --> SPIKE["<b>ověření</b> každého rizika<br/>worktree na zahození"]
  SPIKE --> ATTACK["<b>review</b> plánu<br/>co bychom vraceli?"]
  ATTACK -- "nové riziko" --> SPIKE
  ATTACK -- "žádné nezbývá" --> PLAN[("<b>zastřešující issue</b><br/>nebo <b>plán se specifikací</b>")]
  classDef you fill:#fde68a,stroke:#b45309,color:#1f2937
  class ASK,OK you
```

Architekt dělá přesně to, co dělá architekt: zná roadmapu, naplánuje specifikaci o více krocích a předá ji manažerovi, který ji s inženýry zrealizuje.

## Manažer udržuje mezi inženýry pořádek

```mermaid
flowchart LR
  ASK(["<b>Vy</b><br/>/manager + zastřešující<br/>issue, plán nebo<br/>malé issues"]) --> PICK["<b>výběr</b> kroků, které<br/>mají splněné závislosti"]
  PICK -- "sekvenčně:<br/>na posledním PR" --> ENG["<b>inženýři</b><br/>každý jako subagent<br/>s vlastním worktree<br/>řešení → PR"]
  PICK -- "paralelně:<br/>z masteru" --> ENG
  ENG -- "každý push" --> REV["<b>CI reviewer</b><br/>jedna session na PR:<br/>jednou celé, pak<br/>co se změnilo"]
  REV -- "důležité<br/>nálezy" --> ENG
  REV -- "čisté" --> TEST{"<b>manažer</b><br/>testuje"}
  TEST -- "neprojde" --> ENG
  TEST -- "projde" --> MERGE["<b>merge</b><br/>nebo ho nechá na vás"]
  MERGE -- "zbývají kroky" --> PICK
  MERGE -- "vše hotovo" --> TABLE(["<b>Vy</b> si přečtete tabulku<br/>rozhodnutí a obětí"])
  classDef you fill:#fde68a,stroke:#b45309,color:#1f2937
  classDef ci fill:#bfdbfe,stroke:#1d4ed8,color:#1f2937
  class ASK,TABLE you
  class REV ci
```

- **Sekvenční** kroky jsou PR naskládaná na sebe. Další inženýr začíná na čistém PR, zatímco ho manažer ještě testuje.
- **Paralelní** kroky se větví z masteru, a jen když to říká plán: dva kroky, které sahají na stejný soubor, nikdy neběží paralelně.
- Krok, který potřebuje dva paralelní, čeká, až budou oba zmergované, protože PR má jen jeden základ.

Každý inženýr a jeho reviewer si práci přehazují, dokud není PR čisté, bez manažera. Oba si drží kontext: inženýr si pamatuje, proč je kód takový, jaký je, a reviewer to, co už četl a řekl.

Manažer pak PR otestuje proti specifikaci tím, že ho spustí, což review neumí. Co neprojde, se vrací stejnému inženýrovi a stejnému reviewerovi, protože každé PR má svou review session.
