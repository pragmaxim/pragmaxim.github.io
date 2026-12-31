---
date: 2026-12-31T00:00:00+01:00
title: "Autonomní indexování blockchain nodů bez předání klíčů"
description: "Sedm účtů a jedna chybějící šipka"
imageFront: "images/blog/agentic-harness-sandboxing/keyholes-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/agentic-harness-sandboxing/keyholes-header.png"
---

Jedním z důvodů, proč se blockchainy [indexují](../bruteforce-chain-catch-up/), je dát veřejnosti [odpovědi, které jí samotné nody dát neumí](../blockchain-api/).

**Dnes existuje jeden šikovný způsob, jak vyvíjet velmi bezpečný, veřejně otevřený software jen s high-level specifikací a dohledem:**
 - začnete s jedním uživatelským účtem „agent“ a teprve těsně před otevřením veřejnosti vytvoříte víc linuxových uživatelů pro komponenty, které jsou vystavené světu, protože od té chvíle by už AI vývoj nebyl možný. Agenti je ale i tak dokážou autonomně spravovat.

Prototyp by se proto dal vyvíjet a provozovat pod jedním linuxovým uživatelem: agentovým. Tento článek je o tom, jak by se dal před otevřením veřejnosti rozdělit, které cesty cestou lákají a co by vás mohlo kousnout.

## Obsazení

| Část | Co dělá | Kdo s ní mluví |
|---|---|---|
| **Nody** | Sledují chainy, drží terabajty dat | Cizí lidé: náhodné peery z internetu, celý den |
| **Indexery** | Čtou bloky z nodů, poskytují API | Veřejnost, přes hlavní vchod |
| **Hlavní vchod** | Tunel do Cloudflare a malá proxy, která vybírá, který stroj odpoví | Veřejnost, dřív než cokoli jiného |
| **Harness** | Jedno CLI pro build, deploy, kontroly, benchmarky a triage | Agent, CI a vy |
| **Agent** | Kódovací agent jako Claude Code, nebo lokální model, pokud je potřeba soukromí | Vy, plus jakýkoli text, který čte |

Harness si zaslouží pár slov. Agent s holým shellem improvizuje a improvizace v produkci je způsob, jak přijít o databázi. Pravidlem by tedy mohlo být, že do produkce nasazuje člověk a rutinní práce je schovaná za podpříkazy, které znají své předpoklady. Jak by to mohlo fungovat, od pull requestu po noční kontroly, je na samostatný článek: [Harness specializovaný na blockchain indexery](../agentic-harness/).

Díky harnessu by byl agent *efektivní*. Nebyl by díky němu ale *izolovaný*, on ani nic jiného. Harness je sada dobrých návyků. Izolace musí přijít z kernelu a o tom je tento článek.

## Kapitola 1: Uvědomění

Node parsuje data od kohokoli, kdo se připojí. Když někdo v tom parseru najde chybu, může spouštět kód jako uživatel, pod kterým node běží. V takovém prototypu by agentovu uživateli patřily také:

- SSH klíče k ostatním strojům
- přihlášení ke GitHubu a k LLM
- checkouty zdrojových kódů, a tedy všechno, co byste nasadili příště

Obvyklá obava z agentů zní „co když se agent zblázní?“ Zajímavější je ta opačná: **co když se zblázní něco, co agent spouští, a stane se agentem?**

## Kapitola 2: Sedm účtů

Minimum jsou tři. Čím víc druhů veřejně vystavených služeb máte, tím víc servisních účtů chcete. Začít byste mohli se čtyřmi; pátý by přibyl, jakmile byste chtěli prodávat API klíče a potřebovali místo pro účty zákazníků. Poslední dva jsou hlavní vchod, který se snadno přehlédne.

| Účet | Smí | Nesmí |
|---|---|---|
| **sudoer** (člověk) | Psát units, tajemství a pravidla; vytvářet uživatele | Být kdy použit agentem |
| **agent** | Buildovat, instalovat releasy, spouštět/zastavovat/restartovat vyjmenované služby, číst logy | Používat sudo, měnit unit, zapisovat data služeb sám za sebe |
| **indexer** (služba) | Zapisovat svůj index a metriky, poskytovat API | Vidět klíče, přihlášení nebo kód agenta; přihlásit se |
| **nodes** (služba) | Zapisovat data chainů, mluvit s peery | Vidět jakýkoli home nebo indexery; přihlásit se |
| **billing** (služba) | Zapisovat účty zákazníků a API klíče; říkat indexerům, zda je klíč platný | Vidět jakýkoli home, index nebo data chainů; hýbat penězi; přihlásit se |
| **tunnel** (služba) | Připojit se ke Cloudflare a na loopback | Dosáhnout na lokální síť; vidět jakýkoli home nebo data; přihlásit se |
| **proxy** (služba) | Připojit se na loopback a ke strojům s indexery | Dosáhnout na cokoli jiného; měnit vlastní routy; vidět jakýkoli home nebo data; přihlásit se |

Jednořádková verze, kterou stojí za to zopakovat v každém dokumentu o vlastnictví:

> **Agent rozhoduje, co běží. Dat se dotýká jen servisní uživatel.**

Každý účet by vedl jinou hranici:

- **sudoer / agent** brání zmatenému nebo prompt injection napadenému agentovi přepsat pravidla, která ho omezují. V jejich mezích může pořád napáchat škodu; víc o tom na konci.
- **agent / služba** omezuje, co může napadená služba ukrást.
- **služba / služba** brání části vystavené cizím lidem dostat se k části, která obsluhuje uživatele.

Billing by byl účet s daty zákazníků, a proto by měl dostat nejméně: žádná jiná služba by nemohla číst jeho soubory a nedržel by nic, čím by se dalo hýbat penězi. Kdo by se do něj naboural, našel by záznamy, ne peníze.

Na hlavní vchod se zapomíná nejsnáz, protože je to potrubí, ne něco, co jste napsali. Konektor tunelu by typicky běžel jako root, pokud ho tak nastaví jeho vlastní instalátor. Proxy by snadno skončila pod člověkem se sudo, protože ten ji spustil. Dva programy, kterými projde požadavek každého cizího člověka, by tak mohly mít ze všech nejvíc práv. Nedrží skoro nic, co by stálo za krádež, takže je levné je zamknout:

| | Tunel | Proxy |
|---|---|---|
| Práce | spojení s Cloudflare | vybírá stroj, který odpoví |
| Tajemství | token tunelu | žádné, ale vidí požadavky návštěvníků a API klíče |
| Smí se připojit | ke Cloudflare a na loopback, ne do lokální sítě | na loopback a ke strojům s indexery, nikam jinam |

Měly by to být dva účty, ne jeden, aby proxy nemohla číst token a tunel nemohl sáhnout na proxy. Agent by neměl práva ani k jednomu: co je veřejné a kterými dveřmi, by zůstalo na člověku.

```mermaid
flowchart LR
    human([Člověk]) --> sudoer
    peers([Peery z internetu]) --> nodes
    users([Uživatelé API]) --> cloudflare([Cloudflare]) --> tunnel

    subgraph host ["Jeden linuxový stroj"]
        sudoer["<b>sudoer</b><br/>units, tajemství, pravidla"]
        agent["<b>agent</b> + harness<br/>kód, releasy, klíče"]
        systemd{{"systemd + polkit"}}
        indexer["<b>indexer</b><br/>vlastní index"]
        nodes["<b>nodes</b><br/>vlastní data chainů"]
        billing["<b>billing</b><br/>vlastní účty zákazníků, API klíče"]
        tunnel["<b>tunnel</b><br/>drží token tunelu"]
        proxy["<b>proxy</b><br/>nevlastní nic"]
    end

    sudoer -->|píše units a pravidla| systemd
    agent -->|start, stop, restart podle přesného jména| systemd
    systemd -->|spouští| indexer
    systemd -->|spouští| nodes
    systemd -->|spouští| billing
    systemd -->|spouští| tunnel
    systemd -->|spouští| proxy
    tunnel --> proxy
    proxy --> indexer
    proxy -->|stránka účtu| billing
    indexer -->|"je tento API klíč platný?"| billing
    indexer -->|RPC s přihlášením| nodes
    agent -->|RPC s přihlášením| nodes
```

Z žádné služby nevede šipka zpátky k `agent`: žádná z nich by nemohla nic spustit jako agent ani otevřít jeho soubory. O tu chybějící šipku tu celou dobu jde. Zpátky by se vracela jen data, o která si agent řekne, například logy, metriky a odpovědi RPC, a ta by se musela číst s podezřením.

## Kapitola 3: Cesty, kterými nejít

### Sdílené skupiny a ACL

První nápad by byl ten klasický: servisní uživatel, sdílená skupina a agent jako její člen, aby mohl soubory číst a opravovat. Pak by se do cesty postavil Bitcoin Core. Své soubory vytváří s umask `077` a volba, která to dřív uvolňovala, už neexistuje.

Tohle vám z toho zbyde. První sloupec je mód, o který si program řekne při vytvoření souboru:

| Vytvořeno s | Sdílená skupina + setgid | Výchozí ACL s `rwX` |
|---|---|---|
| `0666` | bez přístupu | čtení, zápis |
| `0644` | bez přístupu | **jen čtení** |
| `0600` | bez přístupu | **bez přístupu** |
| přesunuto pomocí `mv` | nechá si starý mód | **žádné ACL** |

Skupina prostě prohrává. ACL je zrádnější, protože funguje *napůl*. Když existuje výchozí ACL, kernel umask přeskočí, ale skupinové bity požadovaného módu se stanou maskou ACL. Přístup tak závisí na tom, jak která knihovna uvnitř kterého nodu zrovna otevírá soubory. V den, kdy to vyzkoušíte, by to fungovalo, a o rok později by jeden soubor z půl milionu nešel přečíst.

| ACL / sdílená skupina | |
|---|---|
| 👍 | Žádné nové nástroje; agent může na data používat běžné příkazy shellu |
| 👍 | Pro data, která zapisuje váš vlastní kód, to stačí |
| 👎 | Práva závisí na vnitřnostech softwaru, který nemáte pod kontrolou |
| 👎 | Selhává to soubor po souboru, potichu |
| 👎 | Někdo to jednou „opraví“ pomocí `chown -R` |
| 👎 | Když může agent zapisovat, může špatná cesta zasáhnout živá data |

Lepší otázka zní: *proč by agent ty soubory vůbec potřeboval?* Na dotazy nodu je tu RPC. Na logy je tu journal. A pro vzácné případy skutečné operace viz kapitola 5.

### Rootless Podman

Druhý nápad by byly kontejnery. Možná byste čekali, že problém bude výkon, ale měření na jednom stroji říká něco jiného:

| | Nativně | Rootless Podman |
|---|---|---|
| Náhodné čtení, síť hostitele | 105–128k IOPS | 118–119k IOPS |
| Lokální round trip, síť v uživatelském režimu | 18 µs | 92 µs |

Rychlost disku je stejná, v rámci šumu. Cena za síť zmizí se sítí hostitele, ale přijdete o síťovou izolaci. Výkon by tedy nebyl důvod říct ne. Tohle ano:

> V rootless kontejneru je „root“ uživatel, který ho spustil. Pokud kontejner spustí agent, únik z něj skončí **v účtu agenta**, tedy přesně tam, co jste se snažili chránit.

Napravit by se to dalo tak, že Podman poběží pod vyhrazeným uživatelem. Pak byste ale stejně měli vyhrazeného uživatele, a k němu podřízená UID, druhého správce služeb, buildy imagů a mapování vlastnictví volumes. Práci by dělal ten uživatel. Kontejner by byl jen obal a většina nodů už stejně vychází jako obyčejné binárky se zveřejněnými checksumy.

### Vedle sebe

| | Všechno jako `agent` | Skupina / ACL | Rootless Podman jako `agent` | **Vyhrazený uživatel + system units** |
|---|---|---|---|---|
| Napadený node se dostane ke klíčům agenta | ano, přímo | po úniku přes kernel | po úniku z kontejneru | **po úniku přes kernel** |
| Agent to spravuje bez sudo | ano | zčásti | ano | **ano, přes polkit** |
| Přežije zvláštní módy souborů | ano | **ne** | většinou | **ano** |
| Součásti navíc | žádné | málo, křehké | mnoho | **málo** |
| Režie za běhu | žádná | žádná | žádná až malá | **žádná** |
| Hlavní slabina | všechno | tiché rozjíždění práv | za zdí je špatný účet | sdílí kernel hostitele |

Podman by byl pořád dobrá volba, pokud váš software vychází jako image, potřebuje konfliktní závislosti nebo musí běžet na strojích, které nemáte pod kontrolou. Nic z toho tady neplatí.

## Kapitola 4: Co byste mohli postavit

**System unit s malým světem.** Servisní uživatel by neměl home, přihlášení ani žádné skupiny navíc. Unit by všechno schovala a pak vrátila jen to, co je potřeba:

```ini
[Service]
User=nodes
UMask=0077
NoNewPrivileges=yes
CapabilityBoundingSet=
SystemCallFilter=@system-service
PrivateUsers=yes
ProtectProc=invisible

ProtectSystem=strict
ProtectHome=tmpfs
TemporaryFileSystem=/mnt:ro /opt:ro
BindReadOnlyPaths=/opt/somenode
BindPaths=/mnt/data/somenode
```

U nodů by `systemd-analyze security` mohlo klesnout z expozice 9.6 na 1.4. Indexery a billing by mohly potřebovat víc a skončit někde mezi 2.8 a 4.0. Skóre je jen vodítko, ale směr by byl správný.

**Krátký seznam adres.** U hlavního vchodu je schování souborů jen polovina: dalším krokem útočníka je odtud síť. systemd umí unit omezit na seznam adres, bez pravidla ve firewallu a bez síťového namespace:

```ini
IPAddressDeny=any
IPAddressAllow=localhost 192.0.2.10
```

Dejte programu adresy místo jmen a nebude potřebovat ani DNS. Pro tunel by seznam tvořily rozsahy adres, které zveřejňuje Cloudflare. Ještě jedna cesta ven se snadno přehlédne: lokální démon, který stahuje věci pro kohokoli, kdo si řekne, například démon správce balíčků nebo Dockeru. Schovejte jeho socket, jinak seznam moc neznamená.

**Úzké oprávnění ke správě.** Pravidlo polkitu by mohlo agentovi dovolit tři užitečné věci, a navíc vyčistit chybový stav, u units na seznamu:

```js
polkit.addRule(function (action, subject) {
    var units = ["somenode.service", "somenode-repair.service"];
    var verbs = ["start", "stop", "restart", "reset-failed"];
    if (action.id == "org.freedesktop.systemd1.manage-units" &&
        subject.user == "agent" &&
        units.indexOf(action.lookup("unit")) >= 0 &&
        verbs.indexOf(action.lookup("verb")) >= 0) {
        return polkit.Result.YES;
    }
});
```

Kontrolujte unit *i* sloveso. Kdybyste povolili akci bez jména unit, mohl by agent spustit cokoli, včetně dočasné unit, kterou si sám vyrobí a která běží jako root.

**Tajemství, která nikdo nenosí s sebou.** Přihlašovací údaje by ležely v souborech, které umí číst jen root. systemd by každý z nich předal té unit, která ho potřebuje; s `LoadCredential=` dostane služba soukromou kopii a samotný soubor zůstane rootovi. Kde to software podporuje, mohl by v souboru být místo hesla osolený hash.

**Releasy, které služba nemůže změnit.** Agent by instaloval releasy do adresářů pojmenovaných podle checksumu nebo commitu a přepínal odkaz `current`. Služba by je viděla jen pro čtení. Upgrade i rollback by znamenaly přepnout odkaz a restartovat.

## Kapitola 5: Okrajové případy

Dvě práce by do pravidla hezky nezapadly. V jedné by agent musel změnit data, na která nesmí sáhnout. Ve druhé by práce potřebovala klíč, který služba nikdy nesmí mít.

### Node se poškodí ve tři ráno

Tohle by byla nejlepší námitka proti celému návrhu. Když agent nemůže na data, potřebovala by každá rozbitá databáze člověka se sudo?

Ne, protože oprava nepotřebuje nic, co má jen agent. Servisní uživatel už software nodu i jeho data má. Chybí mu jen pokyn. Vedle každého nodu by tedy mohla být **opravná unit**, která by spustila agentův skript *jako servisní uživatel*:

```mermaid
sequenceDiagram
    actor A as agent
    participant S as systemd
    participant N as servisní uživatel

    A->>A: napíše opravný skript
    A->>S: start somenode-repair
    S->>N: zastaví node
    S->>N: spustí skript v sandboxu nodu
    N-->>A: výsledek, v journalu
    A->>S: start somenode
```

Agent by tak mohl node sám přeindexovat, odvinout zpět nebo smazat. Jen by to nemohl udělat *sám za sebe*. Skript by byl explicitní, zalogovaný, omezený na data jednoho nodu a nemohl by běžet, zatímco node zapisuje.

Eskalační žebřík by byl krátký: restart, návrat k předchozímu releasu, dotaz přes RPC, pak oprava. Člověk by byl potřeba jen na změny units, tajemství nebo stroje.

**Mohl by toho napadený node zneužít?** Řekněme, že někdo už node ovládá a chce se přes opravnou unit dostat dál:

- **Opravu by nemohl spustit.** polkit by odpovídal jen agentovi. Servisní uživatel nesmí spravovat žádnou unit.
- **Skript by nemohl změnit.** Skript by ležel ve složce releasu, která patří agentovi a node ji má připojenou jen pro čtení.
- **Nic by tím nezískal.** Skript by běžel pod stejným uživatelem a ve stejném sandboxu jako node, jen bez přihlašovacích údajů nodu. Nebylo by žádné oprávnění navíc, které by šlo ukrást.
- **Nemohl by zasahovat.** systemd by před spuštěním skriptu zastavil všechny procesy nodu, včetně těch, které nechal na pozadí.

Jeden kanál by zůstal otevřený: to, co node říká. Napadený node by mohl do journalu nebo do odpovědi RPC napsat cokoli a agent by četl obojí. Pro LLM je to možná prompt injection, takže jsou to důkazy k prozkoumání, nikdy pokyny k provedení. Kdyby na to agent přece naletěl, pořád by neměl sudo a nemohl by změnit žádnou unit.

### Práce potřebuje agentův klíč

Sestavit index od nuly trvá mnohem déle než zkopírovat hotový z jiného stroje. Kopie by ale běžela přes SSH a tentokrát by servisní uživatel práci udělat nemohl: nemá klíč k druhému stroji. A nikdy ho ani nesmí dostat, protože indexer obsluhuje veřejnost, a kdo by se do něj naboural, mohl by pokračovat na další stroj.

Tady by to tedy bylo obráceně. Kopírovat by musel sám agent, ten ale nesmí do indexu zapisovat. **Půjčovací unit** by z něj mohla udělat vlastníka souborů na dobu, po kterou kopie trvá:

```mermaid
sequenceDiagram
    actor A as agent
    participant S as systemd
    participant D as soubory indexu

    A->>S: start someindex-lend
    S->>S: zastaví indexer
    S->>D: vlastník: agent
    A->>D: zkopíruje index přes SSH
    A->>S: start someindex
    S->>D: vlastník: servisní uživatel
    S->>S: spustí indexer
```

Unit by nedělala nic jiného, než že změní vlastníka, tam a zpátky. Spuštění indexeru by půjčku samo ukončilo, takže by ti dva nikdy nezapisovali současně.

**Mohl by napadený indexer půjčky zneužít?** Tady by bylo potřeba víc opatrnosti, protože agent by chvíli pracoval ve složkách, do kterých předtím zapisovala veřejně dostupná služba:

- **O půjčku by si nemohl říct.** polkit by opět odpovídal jen agentovi.
- **Během půjčky by tam nebyl.** systemd by nejdřív zastavil všechny jeho procesy, takže by žádný nedržel otevřený soubor.
- **S klíčem by se nikdy nepotkal.** SSH by běželo v procesu agenta a indexer by z agentova home viděl jen odkazy na svůj index a složku pro metriky. Až by se indexer znovu spustil, našel by soubory, ne přihlašovací údaje.
- **Změnu vlastníka by nemohl přesměrovat.** Ten krok by běžel jako root, takže je to nejlákavější cíl. Jeho cesty by měly být napevno v unit, kterou může upravit jen člověk. Neměl by mít síť a z rootovských práv by si měl nechat jen změnu vlastníka a čtení složek. Neměl by následovat symlinky a kernel umí indexeru zabránit v hard linkování souborů, které mu nepatří.
- **Neměl by být schopen nechat na agenta past.** Nabízel by se symlink třeba na agentovu konfiguraci SSH. Nová kopie by tedy měla odmítnout složky indexu, které jsou symlinky, otevírat své zámky bez následování odkazů a před začátkem smazat starý obsah.
- **Po přerušené kopii by neměla zůstat díra.** Soubory by se vrátily, i kdyby unit v půlce selhala, a částečná kopie by byla označená, takže by ji indexer odmítl otevřít.

Co by půjčka nemohla slíbit, je, že jsou zkopírovaná data *správně*. Kopie je tak důvěryhodná jako stroj, ze kterého přišla, takže byste měli index potom stejně zkontrolovat proti nodu.

Oprava by byla z obou bezpečnější, protože při ní se agent dat vůbec nedotkne. Měla by tedy být výchozí volbou. Půjčka by byla výjimka pro tu jedinou práci, jejíž klíč služba dostat nesmí.

## Co by to nevyřešilo

- **Nepřátelského agenta.** Agent by instaloval releasy a psal opravné skripty, takže by mohl spouštět kód jako kterýkoli servisní uživatel a mohl by tak smazat data nodu. Měl by také vlastní SSH klíče a přihlášení. Účty by chránily agenta před službami a pravidla před agentem. Nechránily by služby před agentem. Na to byste potřebovali review, člověka před produkcí a agenta, který nevěří tomu, co čte.
- **Jeden node proti druhému.** Všechny nody by sdílely uživatele. Jejich sandboxy by před sebou navzájem skryly data, ale jeden by pořád mohl zastavit druhý.
- **Co projde dveřmi.** Napadená proxy by toho moc nedosáhla, ale četla by požadavky, které předává, včetně API klíčů. Za ty klíče by se kupovaly dotazy, ne peníze, a daly by se zneplatnit.
- **Kernel.** Všechno by tu sdílelo jeden. Exploit v něm by prošel všemi sedmi účty najednou a pomohly by jen oddělené stroje.

Mohl by to být férový kompromis. Nody mluví celý den s cizími lidmi, takže tyhle dveře se vyplatí zavřít jako první.
