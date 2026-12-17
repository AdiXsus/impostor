# Impostor

Gra w impostora w przeglądarce, po polsku i po angielsku. Wszyscy znają hasło. Prawie wszyscy.

**Graj: https://adixsus.github.io/impostor/**

## Co jest w środku

- **Prywatne pokoje** na 3 do 20 osób: kod, link albo kod QR. Publicznych nie ma.
- **Pokój się nie kończy.** Po odświeżeniu, zgubieniu zasięgu albo zmianie telefonu (ten sam nick) wracasz na swoje miejsce, z punktami. Ten sam link działa też następnego dnia.
- **Tryby:** obok siebie, na odległość (czat i reakcje), rysowanie na wspólnej kartce, jeden telefon podawany z ręki do ręki (działa bez internetu).
- **Głosowanie po każdej kolejce:** wskazujecie impostora albo gracie dalej.
- **30 kategorii**, 877 haseł po polsku i 871 po angielsku, do tego własna lista haseł.
- **Dwa języki:** interfejs każdy wybiera u siebie, język haseł ustawia gospodarz.
- **Specjalne przypadki:** losowa liczba impostorów, od zera do wszystkich.
- **Co widzi impostor:** kategoria, skojarzenia, pierwsza litera, liczba liter, pozostali impostorzy albo inne hasło, o którym nie wie.
- Bez konta i bez reklam.

## Jak to działa

Strona to same statyczne pliki na GitHub Pages, bez frameworka i bez budowania. Przeglądarka jednego z graczy prowadzi pokój, a wiadomości przechodzą równolegle przez trzy publiczne brokery MQTT (EMQX, HiveMQ, shiftr.io). Dwie inne przeglądarki trzymają kopię stanu, więc gdy prowadzący zniknie, jedna z nich przejmuje grę po kilku sekundach. Hasło i role są w tej kopii zaszyfrowane, a każdy zastępca ma tylko połowę klucza. Drugą połowę dostaje dopiero, gdy obaj widzą, że prowadzący zniknął.

Wiadomości są szyfrowane kluczem wyprowadzonym z kodu pokoju, a karty dodatkowo kluczem konkretnego gracza. Każda wiadomość jest podpisana, a id gracza to skrót jego klucza, więc nie da się działać w cudzym imieniu. Prowadzący trzyma hasło i role na dysku zaszyfrowane kluczem, którego przeglądarka nie ujawnia. To zabezpieczenie na miarę gry towarzyskiej: ktoś, kto zna się na narzędziach deweloperskich i prowadzi pokój, może podejrzeć hasło.

Publiczne brokery są darmowe i nie dają gwarancji działania. Żeby podpiąć własny (np. darmowy klaster HiveMQ Cloud albo EMQX), zmień `DEFAULT_BROKERS` w `js/net.js`.

## Discord Activity

Ta sama strona działa jako aktywność na kanale Discorda (`js/discord.js`). Pokój jest przypisany do kanału, a osoby spoza Discorda mogą dołączyć kodem ze strony. W [Developer Portal](https://discord.com/developers/applications) trzeba włączyć **Activities** i ustawić **URL Mappings**:

| Prefix | Target |
| --- | --- |
| `/` (root) | `adixsus.github.io/impostor` |
| `/b1` | `broker.emqx.io:8084` |
| `/b2` | `broker.hivemq.com:8884` |
| `/b3` | `public.cloud.shiftr.io` |
| `/stat` | `abacus.jasoncameron.dev` |

`/stat` to licznik uruchomień i rund (`js/stats.js`), bez żadnych danych graczy. Wyniki są na stronie `statystyki.html`. Bez tego wpisu gra działa normalnie, tylko nie liczy uruchomień na Discordzie.

Kategoria „Pikantne 18+” jest dostępna tylko na stronie. Pokój, do którego wejdzie ktoś z Discorda, traci ją na stałe (`safe` w `js/game.js`), bo zasady katalogu aplikacji nie pozwalają na treści 18+.

Nick z serwera i awatar gra bierze z konta Discord (OAuth2 z PKCE, zakresy `identify` i `guilds.members.read`). W zakładce **OAuth2** trzeba włączyć **Public Client** i dodać przekierowanie `https://127.0.0.1`. Serwer, bot ani Client Secret nie są potrzebne. Token zostaje w pamięci przeglądarki gracza.

## Zmiany

- Hasła i kategorie: `js/words.js` (polskie) i `js/words.en.js` (angielskie), jeden wiersz to `hasło|skojarzenie|skojarzenie`.
- Teksty interfejsu: `js/i18n.js`.
- Kolory: początek `css/style.css`. Tło i kula: `img/`.
- Testy zasad gry: `npm test` (Node 22 lub nowszy).
- Uruchomienie u siebie: dowolny serwer plików, np. `npx serve`.

**Przed każdą publikacją uruchom `node wersja.mjs`.** Podbija numer wersji w adresach plików. Bez tego Discord przez kilka godzin może podawać stare pliki razem z nowymi.

## Cudze rzeczy

Krój pisma [Rubik](https://github.com/googlefonts/rubik) (SIL OFL 1.1, `fonts/OFL.txt`), kody QR: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
