---
date: 2026-12-31T00:00:00+01:00
title: "Indexing blockchain nodes autonomously without handing over the keys"
description: "Sandbox the exposed to isolate the privileged"
imageFront: "images/blog/agentic-harness-sandboxing/keyholes-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/agentic-harness-sandboxing/keyholes-header.png"
---

One of the reasons why blockchains are being [indexed](../bruteforce-chain-catch-up/) is to serve the public [answers the nodes are unable to serve](../blockchain-api/).

**Nowadays there is one crafty way to develop very secure, publicly open software with only high level specs and supervision :** 
 - you start with one user account "agent" and only when you are about to open it to public : you create multiple linux user accounts for the components facing the world since that is the point where AI development would not be possible anymore. However agents are still able to autonomously manage it.

That's why a prototype could be developed and run under one Linux user: the agent's. This post is about how it could be split up before going public, which roads look tempting on the way, and what could bite you.

## The cast

| Part | What it does | Who talks to it |
|---|---|---|
| **Nodes** | Follow the chains, hold terabytes of data | Strangers: random peers on the internet, all day |
| **Indexers** | Read blocks from the nodes, serve an API | The public, through the front door |
| **Front door** | A tunnel to Cloudflare, and a small proxy that picks the machine to answer | The public, before anything else does |
| **Harness** | One CLI to build, deploy, check, benchmark and triage | The agent, CI, and you |
| **Agent** | A coding agent such as Claude Code, or a local model if it requires privacy | You, plus whatever text it reads |

The harness deserves a word. An agent with a bare shell improvises, and improvisation on production is how you lose a database. So the rule could be that a human deploys to production, and the routine work sits behind subcommands that know their preconditions. How that could work, from a pull request to the nightly checks, is a post of its own: [Harness, specialized for blockchain indexers](../agentic-harness/).

The harness would make the agent *effective*. It wouldn't make it, or anything else, *contained*. A harness is a set of good habits. Containment has to come from the kernel, and that is what this post is about.

## Chapter 1: The realisation

A node parses data from anyone who connects. If somebody finds a bug in that parser, they get to run code as the user running the node. In a prototype like this, that agent user would also own:

- SSH keys to the other machines
- GitHub and LLM logins
- the source checkouts, and so everything you would deploy next

The usual worry about agents is "what if the agent goes wrong?" The more interesting one is the reverse: **what if something the agent runs goes wrong, and becomes the agent?**

## Chapter 2: The seven accounts

The minimum is three. The more kinds of publicly exposed service you have, the more service accounts you want. You could start with four; a fifth would come once you want to sell API keys and need a place for the customers' accounts. The last two are the front door, which is easy to overlook.

| Account | Is allowed to | Is not allowed to |
|---|---|---|
| **sudoer** (a human) | Write units, secrets and policy; create users | Be used by the agent, ever |
| **agent** | Build, install releases, start/stop/restart named services, read logs | Use sudo, change a unit, write service data as itself |
| **indexer** (service) | Write its index and its metrics, serve the API | See the agent's keys, logins or code; log in |
| **nodes** (service) | Write chain data, talk to peers | See any home or the indexers; log in |
| **billing** (service) | Write the customers' accounts and API keys; tell the indexers whether a key is valid | See any home, the index or the chain data; move money; log in |
| **tunnel** (service) | Connect to Cloudflare, and to loopback | Reach the local network; see any home or data; log in |
| **proxy** (service) | Connect to loopback and to the indexers' machines | Reach anything else; change its own routes; see any home or data; log in |

The one-line version, worth repeating in every ownership document:

> **The agent decides what runs. Only the service user touches the data.**

Each account would draw a different line:

- **sudoer / agent** keeps a confused or prompt-injected agent from rewriting the rules that contain it. It can still do harm within them; more on that at the end.
- **agent / service** limits what a compromised service can steal.
- **service / service** stops the part facing strangers from reaching the part facing users.

Billing would be the account with the customers' data, so it should get the least: no other service could read its files, and it would hold nothing that could move money. Whoever breaks into it would find records, not funds.

The front door is the easiest part to forget, because it is plumbing rather than something you wrote. The tunnel's connector would typically run as root, if that is how its own installer sets it up. The proxy would easily end up running as the human with sudo, because that is who started it. So the two programs every stranger's request goes through could have the most rights of all. They hold almost nothing worth stealing, which makes them cheap to lock up:

| | Tunnel | Proxy |
|---|---|---|
| Job | the connection to Cloudflare | chooses the machine that answers |
| Secret | the tunnel's token | none, but it sees visitors' requests and API keys |
| May connect to | Cloudflare and loopback, not the local network | loopback and the indexers' machines, nothing else |

They should be two accounts and not one, so that the proxy can't read the token, and the tunnel can't touch the proxy. The agent would have no rights over either: what is public, and through which door, would stay with the human.

```mermaid
flowchart LR
    human([Human]) --> sudoer
    peers([Internet peers]) --> nodes
    users([API users]) --> cloudflare([Cloudflare]) --> tunnel

    subgraph host [One Linux host]
        sudoer["<b>sudoer</b><br/>units, secrets, policy"]
        agent["<b>agent</b> + harness<br/>code, releases, keys"]
        systemd{{"systemd + polkit"}}
        indexer["<b>indexer</b><br/>owns the index"]
        nodes["<b>nodes</b><br/>owns the chain data"]
        billing["<b>billing</b><br/>owns customer accounts, API keys"]
        tunnel["<b>tunnel</b><br/>holds the tunnel's token"]
        proxy["<b>proxy</b><br/>owns nothing"]
    end

    sudoer -->|writes units and rules| systemd
    agent -->|start, stop, restart by exact name| systemd
    systemd -->|runs| indexer
    systemd -->|runs| nodes
    systemd -->|runs| billing
    systemd -->|runs| tunnel
    systemd -->|runs| proxy
    tunnel --> proxy
    proxy --> indexer
    proxy -->|account page| billing
    indexer -->|"is this API key valid?"| billing
    indexer -->|RPC with a login| nodes
    agent -->|RPC with a login| nodes
```

There is no arrow from any of the services back to `agent`: none of them could start anything as the agent or open its files. That missing arrow is the whole point. What would come back is data the agent asks for, such as logs, metrics and RPC answers, and it would have to be read with suspicion.

## Chapter 3: The roads not to take

### Shared groups and ACLs

The first idea would be the classic one: a service user, a shared group, and the agent as a member so it could read and fix files. Then Bitcoin Core would get in the way. It creates its files with umask `077`, and the option that used to relax this is gone.

Here is what that leaves you with. The first column is the mode the program asks for when it creates a file:

| Created with | Shared group + setgid | Default ACL granting `rwX` |
|---|---|---|
| `0666` | no access | read, write |
| `0644` | no access | **read only** |
| `0600` | no access | **no access** |
| moved in with `mv` | keeps its old mode | **no ACL at all** |

The group simply loses. The ACL is more treacherous, because it *half* works. The kernel skips the umask when a default ACL exists, but the group bits of the requested mode become the ACL's mask. So access depends on how each library inside each node happens to open its files. It would work on the day you test it, and a year later one file in half a million would be unreadable.

| ACLs / shared group | |
|---|---|
| 👍 | No new tooling; the agent can use ordinary shell commands on the data |
| 👍 | Fine for data your own code writes |
| 👎 | Rights depend on the internals of software you don't control |
| 👎 | Fails file by file, silently |
| 👎 | Someone will eventually "repair" it with `chown -R` |
| 👎 | Write access for the agent also means a wrong path can hit live data |

The better question is: *why would the agent need the files at all?* To ask a node something, there's RPC. For logs, there's the journal. For the rare case of real surgery, see chapter 5.

### Rootless Podman

The second idea would be containers. You might expect performance to be the problem, but a measurement on one machine says otherwise:

| | Native | Rootless Podman |
|---|---|---|
| Random reads, host network | 105–128k IOPS | 118–119k IOPS |
| Local round trip, user-mode network | 18 µs | 92 µs |

Disk speed is the same within noise. The network cost disappears with host networking, at the price of network isolation. So performance would not be the reason to say no. This would:

> In a rootless container, "root" is the user who started it. If the agent starts the container, an escape lands you in **the agent's account**, which is exactly what you were trying to protect.

You could fix that by running Podman under a dedicated user. But then you would have the dedicated user anyway, plus subordinate UIDs, a second service manager, image builds and volume ownership mapping. The user would be doing the work. The container would be just packaging, and most nodes already ship as plain release binaries with published checksums.

### Side by side

| | Everything as `agent` | Group / ACL | Rootless Podman as `agent` | **Dedicated user + system units** |
|---|---|---|---|---|
| Compromised node reaches the agent's keys | yes, directly | after a kernel-level escape | after a container escape | **after a kernel-level escape** |
| Agent manages it without sudo | yes | partly | yes | **yes, through polkit** |
| Survives odd file modes | yes | **no** | mostly | **yes** |
| Extra moving parts | none | few, fragile | many | **few** |
| Runtime overhead | none | none | none to some | **none** |
| Main weakness | everything | silent drift | wrong account behind the wall | shares the host kernel |

Podman would still be a good choice if your software comes as images, needs conflicting dependencies, or has to run on hosts you don't control. None of those applies here.

## Chapter 4: What you could build

**A system unit with a small world.** The service user would have no home, no login and no extra groups. The unit would hide everything and then put back only what's needed:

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

For the nodes, `systemd-analyze security` could go from an exposure of 9.6 down to 1.4. The indexers and billing could need more and end up somewhere between 2.8 and 4.0. The score is only a hint, but the direction would be right.

**A short list of addresses.** For the front door, hiding files is only half of it: from there, the next step for an intruder is the network. systemd can hold a unit to a list of addresses, without a firewall rule or a network namespace:

```ini
IPAddressDeny=any
IPAddressAllow=localhost 192.0.2.10
```

Give the program addresses instead of names and it wouldn't need DNS either. For the tunnel the list would be the address ranges Cloudflare publishes. One more way out is easy to miss: a local daemon that fetches things for whoever asks, such as a package manager's or Docker's. Hide its socket, or the list means little.

**A narrow permission to manage it.** A polkit rule could let the agent do three useful things, plus clear a failed state, to units on a list:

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

Check the unit *and* the verb. If you allowed the action without the unit name, the agent could start anything, including a transient unit of its own making that runs as root.

**Secrets that nobody carries around.** Logins would sit in files only root can read. systemd would hand each one to the unit that needs it; with `LoadCredential=` the service gets a private copy, and the file itself stays root's. Where the software supports it, the file could hold a salted hash instead of a password.

**Releases the service can't change.** The agent would install releases into directories named by checksum or commit and flip a `current` link. The service would see them read-only. Upgrade and rollback would both be a link and a restart.

## Chapter 5: Edge cases

Two jobs wouldn't fit the rule neatly. In one, the agent would have to change data it may not touch. In the other, the work would need a key the service must never have.

### A node gets corrupted at 3 a.m.

This would be the best objection to the whole design. If the agent can't touch the data, would every broken database need a human with sudo?

No, because a repair needs nothing that only the agent has. The service user already has the node's software and its data. All it lacks is the instruction. So next to every node there could be a **repair unit**, which would run the agent's script *as the service user*:

```mermaid
sequenceDiagram
    actor A as agent
    participant S as systemd
    participant N as service user

    A->>A: write the repair script
    A->>S: start somenode-repair
    S->>N: stop the node
    S->>N: run the script in the node's sandbox
    N-->>A: result, in the journal
    A->>S: start somenode
```

So the agent could reindex, unwind or wipe a node on its own. It just couldn't do it *as itself*. The script would be explicit, logged, confined to one node's data, and couldn't run while the node is writing.

The escalation ladder would be short: restart, roll back the release, ask over RPC, then repair. The human would be needed only for changes to the units, the secrets, or the machine.

**Could a compromised node abuse this?** Suppose somebody already controls the node and wants to use the repair unit to get further:

- **It couldn't start a repair.** polkit would answer only the agent. The service user may not manage any unit.
- **It couldn't change the script.** The script would lie in the release folder, which belongs to the agent and is mounted read-only for the node.
- **It wouldn't gain anything by it.** The script would run with the same user and the same sandbox as the node, minus the node's logins. There would be no extra privilege to steal.
- **It couldn't interfere.** systemd would stop every process of the node before the script starts, including any it left in the background.

One channel would stay open: what the node says. A compromised node could write whatever it likes into the journal or an RPC answer, and the agent would read both. For an LLM that is a possible prompt injection, so they are evidence to look at, never instructions to follow. If the agent did fall for it, it would still have no sudo and couldn't change a unit.

### The job needs the agent's key

Building an index from scratch takes far longer than copying a finished one from another machine. But the copy would run over SSH, and this time the service user couldn't do the work: it has no key to the other machine. It must never get one either, because the indexer serves the public, and whoever broke into it could then walk on to the next host.

So here it would be the other way round. The agent would have to do the copying itself, but it may not write to the index. A **lending unit** could make it the owner of the files for as long as the copy takes:

```mermaid
sequenceDiagram
    actor A as agent
    participant S as systemd
    participant D as index files

    A->>S: start someindex-lend
    S->>S: stop the indexer
    S->>D: owner: agent
    A->>D: copy the index in over SSH
    A->>S: start someindex
    S->>D: owner: service user
    S->>S: run the indexer
```

The unit would do nothing but change the owner, there and back. Starting the indexer would end the loan by itself, so the two would never write at the same time.

**Could a compromised indexer abuse the loan?** This one would need more care, because for a while the agent would work in folders a public-facing service used to write to:

- **It couldn't ask for a loan.** Again, polkit would answer only the agent.
- **It wouldn't be there during the loan.** systemd would stop all its processes first, so none would be left holding a file open.
- **It would never meet the key.** SSH would run in the agent's own process, and the indexer would see nothing of the agent's home but the links to its index and the folder for its metrics. When the indexer starts again, it would find files, not credentials.
- **It couldn't redirect the owner change.** That step would run as root, so it's the most tempting target. Its paths should be fixed in a unit only the human can edit. It should have no network, and of root's powers it should keep only changing owners and reading folders. It should follow no symlinks, and the kernel can stop the indexer from hard-linking files it doesn't own.
- **It shouldn't be able to leave a trap for the agent.** A symlink to, say, the agent's SSH config would be the obvious one. So a new copy should refuse index folders that are symlinks, open its lock files without following links, and delete the old contents before it starts.
- **An interrupted copy shouldn't leave a hole.** The files would be given back even if the unit fails halfway, and a partial copy would be marked, so the indexer refuses to open it.

What the loan couldn't promise is that the copied data is *right*. A copy is as trustworthy as the machine it came from, so you should still check the index against the node afterwards.

Repair would be the safer of the two, because the agent never touches the data at all. So it should be the default. Lending would be the exception, for the one job whose key can't go to the service.

## What this wouldn't solve

- **A hostile agent.** The agent would install the releases and write the repair scripts, so it could run code as any service user, and it could wipe a node's data that way. It would also hold SSH keys and logins of its own. The accounts would protect the agent from the services and the rules from the agent. They wouldn't protect the services from the agent. For that you would need reviews, a human in front of production, and an agent that doesn't trust what it reads.
- **One node against another.** All nodes would share a user. Their sandboxes would hide each other's data, but one could still stop another.
- **What passes through the door.** A compromised proxy couldn't reach much, but it would read the requests it forwards, API keys included. Those keys would buy queries, not money, and could be revoked.
- **The kernel.** Everything here would share one. An exploit there would go through all seven accounts at once, and only separate machines would help.

That could be a fair trade. The nodes talk to strangers all day, so that is the door to close first.
