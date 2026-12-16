// Baza haseł. Format wiersza: hasło|skojarzenie 1|skojarzenie 2
// Skojarzenia trafiają do impostora, jeśli pokój ma włączone podpowiedzi,
// więc mają naprowadzać, ale nie zdradzać.

const RAW = {
  jedzenie: ['Jedzenie', '🍕', `
pizza|okrągłe|piątek
pierogi|babcia|farsz
kebab|noc|sos
sushi|pałeczki|surowe
rosół|niedziela|makaron
żurek|biała|chleb
bigos|garnek|kapusta
schabowy|obiad|tłuczek
frytki|ziemniak|sól
naleśniki|patelnia|zwijać
jajecznica|śniadanie|masło
lody|lato|rożek
pączek|czwartek|lukier
sernik|rodzynki|święta
szarlotka|jabłka|ciepłe
czekolada|tabliczka|nagroda
popcorn|kino|wybuch
hot dog|stacja|bułka
tost|chrupiące|ser
gofry|morze|bita śmietana
oscypek|góry|dym
kiszony ogórek|słoik|kac
zapiekanka|dworzec|pieczarki
spaghetti|widelec|długie
hamburger|warstwy|grill
owsianka|rano|zdrowe
arbuz|pestki|lato
ananas|korona|kontrowersja
awokado|pestka|tost
chipsy|paczka|film
miód|słoik|złoty
musztarda|ostre|parówka`],

  zwierzeta: ['Zwierzęta', '🦊', `
pies|spacer|wierność
kot|pudełko|niezależny
żyrafa|wysoko|plamy
słoń|pamięć|duży
pingwin|lód|frak
kangur|torba|skok
jeż|jesień|kłuje
wiewiórka|park|zapasy
bocian|wiosna|gniazdo
dzik|las|miasto
żubr|puszcza|puszka
krokodyl|łzy|torebka
papuga|powtarzanie|kolory
delfin|inteligencja|skok
rekin|płetwa|strach
ośmiornica|osiem|atrament
nietoperz|noc|do góry nogami
żółw|wolno|dom
kameleon|zmiana|oko
leniwiec|gałąź|poniedziałek
panda|bambus|dwa kolory
lew|król|grzywa
wilk|księżyc|stado
lis|spryt|ogon
krowa|łąka|łaty
świnia|błoto|skarbonka
kogut|poranek|grzebień
koń|galop|siodło
pszczoła|praca|paski
komar|lato|swędzenie
gołąb|rynek|okruchy
chomik|kółko|policzki`],

  miejsca: ['Miejsca', '📍', `
szkoła|dzwonek|tablica
szpital|cisza|korytarz
lotnisko|kolejka|walizka
siłownia|styczeń|lustro
kino|ciemno|rząd
plaża|koc|parawan
basen|czepek|chlor
biblioteka|cicho|karta
kościół|niedziela|dzwon
cmentarz|listopad|znicz
stacja benzynowa|trasa|kawa
galeria handlowa|schody|weekend
kasyno|światła|ryzyko
dyskoteka|kula|kolejka
zoo|bilet|klatki
więzienie|kraty|spacerniak
fryzjer|lustro|rozmowa
dentysta|fotel|strach
urząd|numerek|pieczątka
kuchnia|zapach|noże
piwnica|ciemno|słoiki
balkon|widok|pranie
winda|przycisk|niezręcznie
akademik|współlokator|impreza
wesele|orkiestra|koperta
muzeum|nie dotykać|przewodnik
stadion|krzyk|trybuna
park rozrywki|kolejka|krzyk
kemping|śledzie|komary
sauna|gorąco|ręcznik
bankomat|kod|ekran
pustynia|pragnienie|wydmy`],

  dom: ['Rzeczy w domu', '🛋️', `
pralka|wirowanie|skarpetki
lodówka|zimno|magnes
odkurzacz|hałas|kable
pilot|kanapa|baterie
lustro|odbicie|pech
budzik|rano|drzemka
szczoteczka do zębów|dwa razy dziennie|kubek
parasol|złamany|wiatr
żelazko|para|zagniecenia
czajnik|gwizd|herbata
kołdra|zimno|walka
poduszka|głowa|pióra
zasłony|okno|ciemno
suszarka|włosy|hałas
nożyczki|ostre|papier
młotek|palec|gwóźdź
drabina|przesąd|szczebel
kosz na śmieci|zapach|kto wyniesie
świeczka|urodziny|prąd
klucze|kieszeń|szukanie
dywan|trzepak|rozlane wino
mikrofala|obraca się|piknięcie
zmywarka|układanie|tabletka
wałek do ciasta|mąka|toczyć
korkociąg|butelka|brak
prześcieradło|gumka|składanie
doniczka|ziemia|parapet
wanna|piana|relaks
deska do krojenia|nóż|drewno
zegar|ściana|tykanie
wieszak|szafa|płaszcz
toster|skok|okruchy`],

  zawody: ['Zawody', '👷', `
strażak|syrena|zjazd
policjant|mandat|mundur
lekarz|recepta|kolejka
nauczyciel|czerwony długopis|wakacje
pilot samolotu|wysoko|czapka
kucharz|biała czapka|nerwy
listonosz|torba|pies
taksówkarz|licznik|rozmowa
hydraulik|rura|niedziela
elektryk|kable|iskra
krawiec|igła|miara
kierowca autobusu|przystanek|drzwi
programista|noc|kawa
aktor|maska|czerwony dywan
ogrodnik|łopata|konewka
sędzia|młotek|gwizdek
rolnik|świt|traktor
górnik|ciemno|grudzień
rybak|cierpliwość|sieć
magik|królik|rękaw
detektyw|lupa|podsłuch
astronauta|cisza|hełm
kelner|taca|napiwek
barman|shaker|zwierzenia
DJ|słuchawki|weselny
influencer|telefon|współpraca
weterynarz|łapa|strach
grabarz|łopata|cisza
ochroniarz|stanie|wejście
piekarz|noc|mąka
architekt|linie|makieta
ratownik|wieża|gwizdek`],

  sport: ['Sport', '⚽', `
piłka nożna|bramka|kibice
siatkówka|skok|sześciu
koszykówka|wysoki|parkiet
tenis|korty|cisza
boks|rękawice|narożnik
skoki narciarskie|wiatr|zima
żużel|zapach|bez hamulców
pływanie|tor|czepek
maraton|ściana|numer
szachy|zegar|cisza
bilard|kreda|zielone
rzutki|tarcza|pub
kręgle|buty|rząd
jazda na rowerze|łańcuch|kask
łyżwy|lód|upadek
narciarstwo|stok|kije
snowboard|deska|bokiem
surfing|fala|deska
wspinaczka|lina|chwyt
joga|mata|oddech
golf|dołek|trawa
hokej|zęby|krążek
formuła 1|opony|hałas
podnoszenie ciężarów|pas|krzyk
gimnastyka|szpagat|ocena
karate|pas|deska
judo|mata|rzut
wędkarstwo|cisza|przechwałki
skok o tyczce|poprzeczka|kij
badminton|lotka|wiatr
ping-pong|stół|odbijać
paintball|siniak|farba`],

  filmy: ['Filmy i seriale', '🎬', `
Titanic|zimno|orkiestra
Shrek|bagno|cebula
Harry Potter|blizna|peron
Gwiezdne wojny|ojciec|miecz
Władca Pierścieni|wędrówka|skarb
Król Lew|klif|wujek
Kevin sam w domu|święta|pułapki
Matrix|pigułka|płaszcz
Avatar|niebieski|planeta
Spider-Man|sąsiedztwo|ściana
Batman|noc|bogacz
Joker|schody|uśmiech
Szczęki|plaża|muzyka
Jurassic Park|wyspa|klonowanie
Forrest Gump|ławka|bieg
Gra o tron|zima|korona
Stranger Things|rowery|światełka
Breaking Bad|kamper|chemia
Squid Game|dresy|dzieciństwo
Dom z papieru|kombinezon|rezerwy
Przyjaciele|kanapa|kawa
Wiedźmin|dwa miecze|moneta
Ranczo|ławeczka|wójt
Kiepscy|fotel|korytarz
Miś|absurd|parówka
Seksmisja|przyszłość|hibernacja
Psy|dym|policja
Kogel-mogel|wieś|swaty
Znachor|pamięć|wioska
Minionki|banan|żółte
Kraina lodu|siostry|piosenka
Piraci z Karaibów|rum|kompas`],

  postacie: ['Znane postacie', '🎭', `
Święty Mikołaj|worek|komin
Sherlock Holmes|fajka|przyjaciel
Robin Hood|łuk|bogaci
Kopciuszek|północ|but
Czerwony Kapturek|koszyk|las
Pinokio|drewno|nos
Kubuś Puchatek|miód|przyjaciele
Dracula|noc|szyja
Frankenstein|śruba|błyskawica
Zeus|góra|piorun
Herkules|siła|dwanaście
Kleopatra|nos|wąż
Napoleon|niski|wyspa
Juliusz Cezar|sałatka|zdrada
Mikołaj Kopernik|środek|Toruń
Maria Skłodowska-Curie|nagroda|promienie
Fryderyk Chopin|palce|wierzba
Albert Einstein|włosy|język
Leonardo da Vinci|uśmiech|maszyny
William Shakespeare|czaszka|dramat
Krzysztof Kolumb|pomyłka|trzy statki
James Bond|wstrząśnięte|numer
Tarzan|liana|krzyk
Zorro|znak|maska
Super Mario|hydraulik|grzyb
Pikachu|żółty|prąd
Sknerus McKwacz|basen|skąpy
Baba Jaga|chatka|dzieci
Smok Wawelski|owca|jaskinia
Piotruś Pan|latanie|dzieciństwo
Aladyn|dywan|życzenia
Koziołek Matołek|Pacanów|kuźnia`],

  swiat: ['Państwa i miasta', '🌍', `
Paryż|wieża|miłość
Londyn|zegar|deszcz
Nowy Jork|taksówka|wysokie
Egipt|trójkąt|piasek
Japonia|ryba|szybki pociąg
Australia|daleko|pająki
Włochy|but|gesty
Hiszpania|sjesta|byk
Grecja|bogowie|białe domy
Niemcy|autostrada|piwo
Szwajcaria|zegarek|bank
Islandia|gejzer|wiatr
Norwegia|fiordy|drogo
Brazylia|karnawał|piłka
Meksyk|kapelusz|ostre
Kanada|liść|syrop
Chiny|mur|smok
Indie|przyprawy|tłum
Turcja|herbata|all inclusive
Chorwacja|skały|wakacje
Czechy|ser|śmieszne
Rzym|arena|skuter
Wenecja|łódka|maska
Barcelona|mozaika|bazylika
Las Vegas|ślub|neon
Dubaj|złoto|najwyższy
Watykan|mały|dym
Holandia|rower|poniżej
Antarktyda|biało|nikt
Hawaje|naszyjnik|wulkan
Madagaskar|film|wyspa
Praga|most|weekend`],

  polska: ['Polska', '🇵🇱', `
Giewont|krzyż|śpiący
Morskie Oko|konie|tłum
Pałac Kultury|prezent|taras
Wawel|dzwon|król
Krupówki|futro|sklepy
Mazury|żagle|szanty
Hel|ogon|foki
Sopot|molo|drogo
Bałtyk|zimny|parawan
Wieliczka|lizać|schody
Malbork|cegła|zakon
Żabka|co krok|zielone
Biedronka|kropki|promocja
PKP|opóźnienie|peron
Wigilia|puste miejsce|sianko
Śmigus-dyngus|mokro|poniedziałek
Dzień Wszystkich Świętych|korki|chryzantemy
disco polo|remiza|keyboard
poprawiny|drugi dzień|resztki
działka|grill|altanka
grill majówkowy|karkówka|długi weekend
maluch|ciasno|silnik z tyłu
paczkomat|kod|skrytka
sanatorium|wieczorek|zabiegi
bar mleczny|taca|tanio
Solidarność|stocznia|napis
hejnał mariacki|urwany|trąbka
krasnal ogrodowy|czapka|trawnik
Krzywy Las|drzewa|zagadka
Wisła|rzeka|bulwary
Łazienki Królewskie|paw|koncert
Bieszczady|rzucić wszystko|połonina`],

  internet: ['Internet i technologia', '📱', `
mem|śmieszne|udostępnić
selfie|ręka|filtr
TikTok|taniec|krótko
YouTube|subskrypcja|reklama
Netflix|odcinek|współdzielenie
Wi-Fi|hasło|zasięg
hasło do konta|zapomniane|gwiazdki
spam|folder|książę
powerbank|procent|kabel
ładowarka|gniazdko|pożyczyć
słuchawki bezprzewodowe|zgubiona jedna|etui
dron|śmigła|widok
drukarka|zacięcie|tusz
laptop|kolana|klapka
klawiatura|okruchy|stukanie
myszka|podkładka|klik
smartwatch|kroki|nadgarstek
GPS|zawróć|głos
grupka na Messengerze|wyciszone|cisza
stories|24 godziny|podgląd
hulajnoga elektryczna|chodnik|aplikacja
sztuczna inteligencja|pytania|robot
wirus komputerowy|załącznik|skan
zrzut ekranu|dowód|przyciski
kod QR|kwadrat|menu
aktualizacja|nie teraz|restart
konsola do gier|pad|kanapa
kamerka internetowa|taśma|spotkanie
emotka|serduszko|żółte
podcast|głos|spacer
zakupy online|zwrot|kurier
tryb samolotowy|cisza|ikona`],

  szkola: ['Szkoła i praca', '🎒', `
plecak|ciężki|kieszenie
sprawdzian|stres|kartka
ściąga|rękaw|drobne pismo
wagary|park|usprawiedliwienie
matura|maj|garnitur
wywiadówka|rodzice|strach
przerwa|korytarz|dziesięć minut
dziennik|oceny|numer
wycieczka szkolna|autokar|tylne miejsca
stołówka|kompot|kolejka
wuef|strój|zwolnienie
praca domowa|pies|wieczór
tablica|kreda|wywołanie
linijka|prosto|złamana
studniówka|polonez|podwiązka
sesja|kawa|noc
dyplom|rama|czapka
szef|drzwi|podwyżka
delegacja|hotel|faktura
rozmowa kwalifikacyjna|uścisk|kłamstwo
urlop|odliczanie|wniosek
wypłata|dziesiąty|krótko
nadgodziny|późno|sam
praca zdalna|piżama|kot
ekspres do kawy|kuchnia|plotki
spinacz|papier|łańcuch
zebranie|mogło być mailem|salka
karteczki samoprzylepne|żółte|monitor
impreza firmowa|wstyd|poniedziałek
zwolnienie lekarskie|łóżko|gorączka
stażysta|kawa|nowy
wypowiedzenie|koperta|ulga`],

  impreza: ['Impreza', '🎉', `
karaoke|fałsz|mikrofon
kac|woda|obietnica
shot|kolejka|raz
piwo|piana|mecz
wódka|zamrażarka|ogórek
wino|korek|odcień
szampan|północ|wystrzał
konfetti|sprzątanie|kolory
balon|powietrze|pęka
tort|świeczki|krojenie
sylwester|odliczanie|postanowienia
wieczór kawalerski|ostatni|tajemnica
wieczór panieński|szarfa|limuzyna
domówka|sąsiedzi|kuchnia
kamień, papier, nożyce|dłoń|trzy
butelka|kręcić|pocałunek
prawda czy wyzwanie|wybór|wstyd
beer pong|kubek|celność
oczepiny|północ|krawat
pierwszy taniec|układ|parkiet
zdjęcie grupowe|uśmiech|jeszcze jedno
taksówka|powrót|noc
after|świt|niedobitki
ognisko|kiełbasa|gitara
prezent|papier|udawana radość
przebranie|maska|październik
kula dyskotekowa|światło|sufit
klub nocny|bramka|bas
tequila|sól|cytryna
grill|węgiel|sąsiad
pierwsza randka|stres|restauracja
toast|kieliszek|przemowa`],

  rzeczy: ['Ubrania i gadżety', '🧢', `
trampki|sznurówki|brudne
szpilki|ból|stukot
skarpetki|para|sandały
kapelusz|głowa|ukłon
krawat|szyja|węzeł
garnitur|ślub|prasowanie
dres|wygoda|paski
jeansy|niebieskie|dziury
bikini|lato|sznurek
kożuch|ciepło|babcia
rękawiczki|jedna|śnieg
szalik|kibic|owijać
okulary przeciwsłoneczne|słońce|fajny
pierścionek|palec|pytanie
zegarek|czas|komunia
torebka|bez dna|ramię
portfel|chudy|kieszeń
plecak turystyczny|szlak|stelaż
czapka z daszkiem|tył na przód|słońce
kalosze|kałuża|gumowe
piżama|noc|guziki
szlafrok|poranek|pasek
fartuch|plamy|wiązanie
mundur|guziki|szacunek
suknia ślubna|raz|biel
pasek|dziurki|spodnie
bluza z kapturem|sznurek|pożyczona
klapki|basen|odgłos
kolczyki|para|dziurka
perfumy|chmura|prezent
namiot|śledzie|deszcz
latarka|bateria|ciemno`],
};

export const CATS = Object.entries(RAW).map(([id, [name, icon, txt]]) => ({
  id, name, icon,
  words: txt.trim().split('\n').map((l) => {
    const [w, ...h] = l.split('|');
    return { w: w.trim(), h: h.map((x) => x.trim()) };
  }),
}));

export const catById = Object.fromEntries(CATS.map((c) => [c.id, c]));
export const CUSTOM = { id: 'wlasne', name: 'Własne hasła', icon: '✍️' };

/** "hasło" albo "hasło | skojarzenie | skojarzenie", po jednym w wierszu. */
export function parseCustom(text) {
  const seen = new Set();
  return String(text || '').split('\n').map((l) => {
    const [w, ...h] = l.split('|').map((x) => x.trim());
    return { w: (w || '').slice(0, 40), h: h.filter(Boolean).slice(0, 2).map((x) => x.slice(0, 40)) };
  }).filter((x) => x.w && !seen.has(x.w.toLowerCase()) && seen.add(x.w.toLowerCase())).slice(0, 200);
}
