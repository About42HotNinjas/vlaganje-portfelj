# Vlaganje · osebni portfelj

Spletna aplikacija (brez strežnika, brez prijave), ki:

1. **Profil** – iz bruto plače izračuna približno neto plačo po slovenskih pravilih za 2026 (prispevki 22,1 % + 1 % dolgotrajna oskrba, OZP, splošna olajšava, mesečna lestvica akontacije).
2. **Proračun** – iz tvojih stroškov izračuna mesečni presežek, cilj rezervnega sklada in načrt: koliko na rezervo, koliko za kratkoročne cilje, koliko investirati.
3. **Predlog portfelja** – glede na starost, odnos do tveganja in horizont predlaga razdelitev med UCITS ETF-je (delnice sveta, obveznice, denarni trg, po želji majhen delež bitcoina), projekcijo vrednosti in slovenske davčne posebnosti (INR, Doh-KDVP, DAV-TUJ).
4. **Sledenje v živo** – vneseš svoje naložbe, aplikacija osvežuje cene (Yahoo Finance prek javnega CORS posrednika, CoinGecko za kripto, ECB tečaji prek Frankfurter), pokaže vrednost, dnevno spremembo, dobiček in kam z naslednjim vplačilom, da ostaneš pri ciljnih deležih.

Privzeti profil: 27 let, Slovenija, 2.400 € bruto, živi sam, brez najemnine.

Vsi podatki ostanejo v tvojem brskalniku (`localStorage`). Izvoz/uvoz JSON omogoča prenos med napravami.

## Zagon

Odpri objavljeno stran na GitHub Pages: https://about42hotninjas.github.io/vlaganje-portfelj/

Lokalno: `npx http-server .` in odpri `http://localhost:8080`.

## Opombe

- Cene so lahko zakasnjene do ~15 minut. Če javni CORS posrednik ne deluje, v nastavitvah sledenja vpiši drugega ali uporabi "ročno ceno".
- Davčni parametri so urejljivi v zavihku Profil → Parametri izračuna.

> **Ni finančni nasvet.** Aplikacija je izobraževalno orodje in računa približke. Pred odločitvami preveri podatke pri posredniku, FURS in po potrebi pri licenciranem svetovalcu.
