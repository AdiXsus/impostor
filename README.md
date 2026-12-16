# Kto ściemnia?

Gra w impostora po polsku, w przeglądarce. Wszyscy znają hasło, poza jedną osobą.

**Graj: https://adixsus.github.io/kto-sciemnia/**

## Co jest w środku

- **Prywatne pokoje** na 3 do 20 osób: kod, link albo kod QR. Publicznych nie ma.
- **Pokój się nie kończy.** Po odświeżeniu, zgubieniu zasięgu albo zmianie telefonu (ten sam nick) wracasz na swoje miejsce, z punktami. Ten sam link działa też następnego dnia.
- **Sposoby gry:** obok siebie, na odległość (kolejka, czat, reakcje), rysowanie na wspólnej kartce, jeden telefon podawany z ręki do ręki (działa bez internetu).
- **14 kategorii, 448 haseł** i własna lista haseł.
- Liczba impostorów, podpowiedzi dla impostora, limity czasu, „niespodzianki” (czasem nikt nie ściemnia, czasem wszyscy), ostatnia szansa na zgadnięcie hasła, punktacja.
- Bez konta i bez reklam.

## Jak to działa

Strona to same statyczne pliki na GitHub Pages, bez frameworka i bez budowania. Przeglądarka jednego z graczy prowadzi pokój, a wiadomości przechodzą równolegle przez trzy publiczne brokery MQTT. Dwie inne przeglądarki trzymają zaszyfrowaną kopię stanu, więc gdy prowadzący zniknie, jedna z nich przejmuje grę po kilku sekundach.

Wiadomości są szyfrowane kluczem wyprowadzonym z kodu pokoju, a karty dodatkowo kluczem konkretnego gracza. To zabezpieczenie na miarę gry towarzyskiej: ktoś, kto zna się na narzędziach deweloperskich i prowadzi pokój, może podejrzeć hasło.

Publiczne brokery są darmowe i nie dają gwarancji działania. Żeby podpiąć własny (np. darmowy klaster HiveMQ Cloud albo EMQX), zmień `DEFAULT_BROKERS` w `js/net.js`.

## Zmiany

- Hasła i kategorie: `js/words.js`, jeden wiersz to `hasło|skojarzenie|skojarzenie`.
- Kolory: początek `css/style.css`.
- Testy zasad gry: `npm test` (Node 22 lub nowszy).
- Uruchomienie u siebie: dowolny serwer plików, np. `npx serve`.

Po większej zmianie plików podbij numer `CACHE` w `sw.js`.

## Cudze rzeczy

Krój pisma [Gabarito](https://github.com/naipefoundry/gabarito) (SIL OFL 1.1, `fonts/OFL.txt`), kody QR: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
