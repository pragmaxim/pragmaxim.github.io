---
date: 2026-01-03T00:00:00+01:00
title: "Blockchain API"
description: "Explorers, wallets, you name it"
imageFront: "images/blog/blockchain-api/blockchain-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/blockchain-api/blockchain-header.png"
---

When you design a new blockchain explorer, commercial API, or wallet backend, start with two questions: **what can the node answer on its own** over its standard API, and **what can't it**? Everything you end up building — the index — lives in the gap between the two.

## What the node can answer on its own

The answer differs sharply by chain family, and often by how the node is configured.

#### UTXO chains (Bitcoin-like)
- Blocks by hash or height.
- Transactions by txid, but only from the mempool by default. A confirmed one needs `txindex=1`, or the hash of its block.
- Mempool contents, and whether an output (txid + vout) is unspent (`gettxout`). For a spent output the node returns nothing. Which transaction spent it is a question only Bitcoin Core 31+ answers for confirmed transactions, with the optional `txospenderindex`.
- Fee estimates and chain state.

#### EVM chains (Ethereum-like)
- Account state: balance, nonce, contract storage, code. A full node has it for recent blocks only, older state needs an archive node.
- The balance of **one known token**, by calling the contract's `balanceOf` through `eth_call`.
- Transactions and receipts by tx hash. By default, geth keeps this lookup for the last 2,350,000 blocks, about a year.
- Blocks by number or hash, with full transactions if requested.
- Logs by contract and topics over a block range. That includes token transfers of one address, because `from` and `to` are indexed topics, but providers usually limit the range.

#### Rich-API chains (Solana, XRP Ledger, Stellar)
These are account-based like the EVM chains, but their APIs also answer questions about an address:

- **Current balance**: Solana `getBalance`, XRP Ledger `account_info`, Stellar Horizon `/accounts/{id}`.
- **Address → history**: Solana `getSignaturesForAddress` (paginated by signature), XRP Ledger `account_tx`, Stellar Horizon `/accounts/{id}/transactions`.
- **Address → token holdings**: Solana `getTokenAccountsByOwner` (one call per token program or mint), XRP Ledger `account_lines` (trust lines), Stellar Horizon `balances` (XLM and trust lines in one call).

They come with fine print:

- **History is only as deep as the server keeps it.** Solana RPC nodes prune their ledger and need an external archive for the older part. An XRP Ledger server has everything only when it is set up as a full-history one.
- **Solana history is per account, not per owner.** Tokens are held in separate token accounts, and an incoming transfer usually mentions only the token account, not the wallet. The full history of a wallet means asking for each of its token accounts too, and `getTokenAccountsByOwner` doesn't return the closed ones.
- **Horizon is not the node.** It is a separate service that ingests data from Stellar Core into its own database, so it is an index somebody already wrote for you. Stellar's docs say it is nearing end-of-life in favor of Stellar RPC, which keeps about 7 days of history by default.
- **Not every asset is in one call.** On the XRP Ledger, NFTs are in `account_nfts` and multi-purpose tokens in `account_objects`. Horizon `balances` don't include tokens that exist only in a smart contract.

## What the node cannot answer

These are the address-level questions a plain node won't serve without scanning a lot of data.

#### UTXO chains
- All transactions for a given address or xpub without scanning the blocks.
- Current balance of an arbitrary address without scanning the whole UTXO set. Bitcoin Core can do that scan (`scantxoutset`), which is fine for a one-off check, not for an API.
- Address-level history, paging, or balance history over time.

#### EVM chains
- Address-indexed transaction history, which is not in the standard JSON-RPC. Erigon is an exception with its non-standard `ots_searchTransactionsBefore`.
- The list of tokens an address holds without scanning logs. You can ask for a balance only if you already know the contract.
- Internal transactions for an address without tracing. Some clients offer the non-standard `trace_filter`, which filters traces by address over a block range.
- Address-level history paging or balance history over time.

#### Rich-API chains
- History older than what the server keeps.
- Balance history over time.
- **Enrichment**: fiat pricing, human-readable labels, decoded instructions of custom programs, and cross-account analytics.

## The index you have to build

So you design an indexing scheme with the bare minimum to serve address-balance and tx-history queries efficiently — the relations the node won't give you, one set per chain family.

#### UTXO chains — missing relations
- **Address → Transactions**  
  Map any address to the set of txs that touch it, with ordering for paging.
- **Address → Current Balance**  
  Sum of the unspent outputs per address.
- **UTXO Set (txid:vout → address, amount, spent by)**  
  An input names only the output it spends, not its address or amount, so you need this to index any spend at all.
- **Address → UTXOs**  
  What a wallet needs to build a transaction.
- **Address → History (time/height deltas)**  
  For balance history charts, first/last activity, and pagination.
- **xpub → Derived Addresses** (wallet layer)  
  Addresses are derived per request until a run of unused ones (the gap limit), then read like any others.

#### EVM chains — missing relations
- **Address → Transactions**  
  Map address to txs it sent/received, with paging. ETH also arrives without any transaction, as validator withdrawals and, before the Merge, block rewards.
- **Address → Token Transfers**  
  Map (address, token) to all token transfer events, with ordering.
- **Address → Token Balances**  
  Maintain current ERC-20/721/1155 balances without rescanning logs. Summed transfer events don't always match the contract: rebasing tokens change balances without a `Transfer`, and some contracts mint without one. Check against `balanceOf`.
- **Contract → Holders / Holder Counts** (optional)  
  Useful for analytics and token pages.
- **Internal Transfers → Addresses**  
  ETH moved by contracts emits no event, so this requires traces.
- **Address → Activity Summary**  
  First/last activity, counts, volumes, etc., for fast UI queries.

#### Rich-API chains — much less to index

Here the assumption flips: **the address index already exists**, in the node or, on Stellar, in Horizon.

- **Current state**  
  Balances and token holdings can be read directly, no secondary index required.
- **Recent history**  
  Also available directly. On Solana you merge the wallet with its token accounts.
- **Full history**  
  Needs a full-history server, an archive, a provider, or your own index.
- **What's left for the backend**  
  If you don't need more than that, the wallet backend shrinks to an **enrichment + caching layer**: fiat rates, labels, decoded data, fan-out / rate-limit smoothing, and pagination ergonomics.

## In short

Nodes give you **point-lookups** — by hash, height, or account at a block — but on UTXO and EVM chains not **address-indexed history or token relationships**. Those are the core relations an explorer or wallet backend must build. A UTXO node can't even tell you the balance of an arbitrary address without scanning the whole UTXO set.

The exception is the rich-API chains (Solana, XRP Ledger, Stellar), which serve balances, token holdings and at least recent history by address. There a wallet backend can shrink to an enrichment and caching layer, and an index of your own pays off only when you need the complete history or analytics. For UTXO and EVM chains, it's mandatory.
