---
date: 2026-01-03T00:00:00+01:00
title: "Blockchain API"
description: "Explorery, peněženky, na co si vzpomenete"
imageFront: "images/blog/blockchain-api/blockchain-logo.png"
imageFrontHeight: "180"
imageHeader: "images/blog/blockchain-api/blockchain-header.png"
---

Když navrhujete nový blockchain explorer, komerční API nebo backend peněženky, začněte dvěma otázkami: **na co umí odpovědět samotný node** přes své standardní API a **na co ne**? Všechno, co nakonec postavíte, tedy index, leží v mezeře mezi nimi.

## Na co umí odpovědět samotný node

Odpověď se výrazně liší podle rodiny chainů a často i podle toho, jak je node nastavený.

#### UTXO chainy (typu Bitcoin)
- Bloky podle hashe nebo výšky.
- Transakce podle txid, ve výchozím nastavení ale jen z mempoolu. Pro potvrzenou transakci potřebujete `txindex=1`, nebo hash jejího bloku.
- Obsah mempoolu a to, zda je výstup (txid + vout) neutracený (`gettxout`). Pro utracený výstup node nevrátí nic. Která potvrzená transakce ho utratila, umí říct jen Bitcoin Core 31+ s volitelným `txospenderindex`.
- Odhady poplatků a stav chainu.

#### EVM chainy (typu Ethereum)
- Stav účtu: zůstatek, nonce, storage a kód kontraktu. Full node ho má jen pro nedávné bloky, starší stav vyžaduje archivní node.
- Zůstatek **jednoho známého tokenu** voláním `balanceOf` na kontraktu přes `eth_call`.
- Transakce a receipty podle hashe transakce. Geth takto ve výchozím nastavení dohledá posledních 2 350 000 bloků, tedy zhruba rok.
- Bloky podle čísla nebo hashe, na požádání s celými transakcemi.
- Logy podle kontraktu a topiců v rozsahu bloků. Patří sem i převody tokenů jedné adresy, protože `from` a `to` jsou indexované topicy, poskytovatelé ale rozsah obvykle omezují.

#### Chainy s bohatým API (Solana, XRP Ledger, Stellar)
Stejně jako EVM chainy jsou založené na účtech, jejich API ale navíc odpovídá i na otázky o adrese:

- **Aktuální zůstatek**: Solana `getBalance`, XRP Ledger `account_info`, Stellar Horizon `/accounts/{id}`.
- **Adresa → historie**: Solana `getSignaturesForAddress` (stránkování podle podpisu), XRP Ledger `account_tx`, Stellar Horizon `/accounts/{id}/transactions`.
- **Adresa → držené tokeny**: Solana `getTokenAccountsByOwner` (jedno volání na každý token program nebo mint), XRP Ledger `account_lines` (trust lines), Stellar Horizon `balances` (XLM i trust lines v jednom volání).

Má to ale svá omezení:

- **Historie sahá jen tak hluboko, jak ji server uchovává.** RPC nody Solany svůj ledger promazávají a pro starší část potřebují externí archiv. Server XRP Ledgeru má všechno, jen když je nastavený jako server s plnou historií.
- **Historie na Solaně patří účtu, ne vlastníkovi.** Tokeny leží na samostatných token účtech a příchozí převod obvykle zmiňuje jen token účet, ne peněženku. Kvůli úplné historii peněženky se musíte zeptat i na každý její token účet, a ty zrušené `getTokenAccountsByOwner` nevrací.
- **Horizon není node.** Je to samostatná služba, která si data ze Stellar Core ukládá do vlastní databáze, takže je to index, který už někdo napsal za vás. Podle dokumentace Stellaru se blíží konec jeho života a nahradit ho má Stellar RPC, které ve výchozím nastavení uchovává zhruba 7 dní historie.
- **Jedno volání nevrátí všechna aktiva.** Na XRP Ledgeru jsou NFT v `account_nfts` a multi-purpose tokeny v `account_objects`. `balances` v Horizonu neobsahují tokeny, které existují jen v chytrém kontraktu.

## Na co node odpovědět neumí

Tohle jsou otázky na úrovni adres, na které běžný node neodpoví, aniž by prošel velké množství dat.

#### UTXO chainy
- Všechny transakce dané adresy nebo xpubu bez procházení bloků.
- Aktuální zůstatek libovolné adresy bez procházení celé UTXO množiny. Bitcoin Core ji projít umí (`scantxoutset`), což stačí na jednorázovou kontrolu, ne na API.
- Historie adresy, její stránkování nebo vývoj zůstatku v čase.

#### EVM chainy
- Historie transakcí podle adresy, která ve standardním JSON-RPC není. Výjimkou je Erigon s nestandardním `ots_searchTransactionsBefore`.
- Seznam tokenů, které adresa drží, bez procházení logů. Na zůstatek se můžete zeptat, jen když už kontrakt znáte.
- Interní transakce adresy bez trasování. Někteří klienti nabízejí nestandardní `trace_filter`, který filtruje trace podle adresy v rozsahu bloků.
- Stránkování historie adresy nebo vývoj zůstatku v čase.

#### Chainy s bohatým API
- Historie starší než ta, kterou server uchovává.
- Vývoj zůstatku v čase.
- **Obohacení dat**: ceny ve fiat měnách, čitelné popisky, dekódované instrukce vlastních programů a analytika napříč účty.

## Index, který musíte postavit

Navrhnete tedy indexovací schéma s nezbytným minimem, které efektivně obslouží dotazy na zůstatky adres a historii transakcí. Jsou to relace, které vám node nedá, pro každou rodinu chainů jiné.

#### UTXO chainy: chybějící relace
- **Adresa → Transakce**  
  Mapuje každou adresu na množinu transakcí, které se jí týkají, seřazenou kvůli stránkování.
- **Adresa → Aktuální zůstatek**  
  Součet neutracených výstupů adresy.
- **UTXO množina (txid:vout → adresa, částka, kým utraceno)**  
  Vstup uvádí jen výstup, který utrácí, ne jeho adresu ani částku, takže bez této relace žádnou útratu nezaindexujete.
- **Adresa → UTXO**  
  To, co peněženka potřebuje k sestavení transakce.
- **Adresa → Historie (změny podle času/výšky)**  
  Pro grafy vývoje zůstatku, první/poslední aktivitu a stránkování.
- **xpub → Odvozené adresy** (vrstva peněženky)  
  Adresy se odvozují při každém dotazu, dokud nenarazíte na řadu nepoužitých (gap limit), a pak se čtou jako kterékoli jiné.

#### EVM chainy: chybějící relace
- **Adresa → Transakce**  
  Mapuje adresu na transakce, které odeslala nebo přijala, se stránkováním. ETH přichází i bez transakce, jako výběry validátorů a před Mergem i jako odměny za blok.
- **Adresa → Převody tokenů**  
  Mapuje dvojici (adresa, token) na všechny události převodu tokenu, seřazené.
- **Adresa → Zůstatky tokenů**  
  Udržuje aktuální zůstatky ERC-20/721/1155 bez opakovaného procházení logů. Součet událostí ne vždy odpovídá kontraktu: rebasing tokeny mění zůstatky bez události `Transfer` a některé kontrakty bez ní i razí nové tokeny. Kontrolujte to proti `balanceOf`.
- **Kontrakt → Držitelé / počty držitelů** (volitelné)  
  Hodí se pro analytiku a stránky tokenů.
- **Interní převody → Adresy**  
  ETH, které přesouvají kontrakty, nevyvolá žádnou událost, takže potřebujete trace.
- **Adresa → Souhrn aktivity**  
  První/poslední aktivita, počty, objemy atd. pro rychlé dotazy z UI.

#### Chainy s bohatým API: mnohem méně indexování

Tady se předpoklad obrací: **index podle adres už existuje**, buď v nodu, nebo v případě Stellaru v Horizonu.

- **Aktuální stav**  
  Zůstatky a držené tokeny přečtete přímo, žádný další index není potřeba.
- **Nedávná historie**  
  Také dostupná přímo. Na Solaně spojíte historii peněženky s historií jejích token účtů.
- **Úplná historie**  
  Vyžaduje server s plnou historií, archiv, poskytovatele, nebo vlastní index.
- **Co zbývá na backend**  
  Pokud víc nepotřebujete, backend peněženky se zmenší na **vrstvu pro obohacení dat a cache**: kurzy fiat měn, popisky, dekódovaná data, rozdělování dotazů, vyhlazování rate limitů a pohodlné stránkování.

## Stručně

Nody vám dají **bodové dotazy** podle hashe, výšky nebo účtu v daném bloku, ale na UTXO a EVM chainech ne **historii podle adres ani vztahy mezi adresami a tokeny**. To jsou základní relace, které si explorer nebo backend peněženky musí postavit. UTXO node vám bez procházení celé UTXO množiny neřekne ani zůstatek libovolné adresy.

Výjimkou jsou chainy s bohatým API (Solana, XRP Ledger, Stellar), které podle adresy vrátí zůstatky, držené tokeny a alespoň nedávnou historii. Backend peněženky se tam může zmenšit na vrstvu pro obohacení dat a cache a vlastní index se vyplatí, jen když potřebujete úplnou historii nebo analytiku. Pro UTXO a EVM chainy je nutností.
