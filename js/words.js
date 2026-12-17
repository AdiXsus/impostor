// Baza haseł. Format wiersza: hasło|skojarzenie 1|skojarzenie 2
// Skojarzenia trafiają do impostora, jeśli pokój ma włączone podpowiedzi,
// więc mają naprowadzać, ale nie zdradzać.

import { EN } from './words.en.js?v=17';

const RAW = {
  latwe: ['Na rozgrzewkę', '🟢', `
słońce|lato|okulary
księżyc|noc|rogal
woda|szklanka|przezroczyste
ogień|ciepło|zapałka
dom|dach|klucz
samochód|korek|koła
rower|ścieżka|dzwonek
książka|kartki|zakładka
telefon|bateria|ekran
łóżko|noc|lenistwo
krzesło|nogi|stół
drzwi|pukanie|klamka
okno|szyba|widok
drzewo|liście|cień
kwiat|wazon|przeprosiny
jabłko|robak|lekarz
chleb|piekarnia|kromka
mleko|płatki|biały
piłka|boisko|okrągła
buty|para|sznurówki
deszcz|kałuża|parasol
śnieg|bałwan|cicho
pociąg|tory|przedział
pieniądze|portfel|szczęście
dziecko|płacz|zabawka
ryba|akwarium|milczenie`],

  trendy: ['Na czasie', '🔥', `
matcha|zielone|pianka
pistacjowa czekolada|Dubaj|kolejka
Labubu|zęby|breloczek
Stanley|kubek|słomka
pickleball|rakietka|siatka
morsowanie|lód|chwalenie się
sauna fińska|para|gałązki
kawa speciality|filtr|kwaśna
padel|szyba|rakieta
running club|rano|kawa
Vinted|paczka|szafa
ChatGPT|pytanie|praca domowa
deepfake|twarz|fałszywka
chiński elektryk|cicho|ładowarka
praca z Bali|laptop|palma
zetki|pokolenie|telefon
quiet luxury|beż|metka
slow life|wieś|spokój
glow up|przed i po|zmiana
red flag|ostrzeżenie|randka
delulu|marzenia|przesada
situationship|niejasne|wiadomości
rizz|podryw|urok
main character|wiatr we włosach|film
detoks cyfrowy|szuflada|cisza
airfryer|kosz|bez oleju`],

  przyroda: ['Przyroda i pogoda', '🌿', `
burza|huk|liczenie sekund
tęcza|garnek|siedem
wulkan|wybuch|góra
wodospad|hałas|ślub
huragan|imię|oko
mgła|latarnia|poranek
lawina|cisza|góry
trzęsienie ziemi|skala|talerze
jaskinia|echo|ciemno
las|grzyby|cisza
jezioro|kajak|pomost
grzyb|kapelusz|październik
muchomor|kropki|bajka
kaktus|parapet|podlewanie
słonecznik|obrót|pestki
róża|kolce|czerwień
pokrzywa|łydka|zupa
mech|północ|miękki
dąb|żołądź|stary
brzoza|biała|sok
choinka|igły|stojak
jesienny liść|zbieranie|kolory
mrówka|rząd|cukier
pająk|kąt|osiem
motyl|brzuch|siatka
biedronka na dłoni|kropki|lot
zorza polarna|zielone|północ
zaćmienie|okulary|minuta`],

  swieta: ['Święta', '🎄', `
bombka|stłuczona|lustro
opłatek|życzenia|łamanie
karp|wanna|ości
barszcz z uszkami|czerwony|Wigilia
kolęda|śpiew|ksiądz
pierwsza gwiazdka|okno|głód
Mikołajki|but|grudzień
renifer|nos|zaprzęg
list do Mikołaja|grzeczny|lista
kalendarz adwentowy|okienko|codziennie
jarmark świąteczny|grzaniec|światełka
pisanka|skorupka|farba
święconka|koszyk|sobota
zajączek wielkanocny|uszy|ogród
baranek z cukru|chorągiewka|stół
palma wielkanocna|niedziela|kolory
walentynka|anonim|serce
tłusty czwartek|kolejka|kalorie
Halloween|dynia|cukierek
andrzejki|wosk|wróżba
Dzień Matki|laurka|maj
Dzień Kobiet|tulipan|marzec
majówka|grill|wolne
prima aprilis|żart|kwiecień
fajerwerki|pies|północ
postanowienie noworoczne|siłownia|luty`],

  gwiazdy: ['Celebryci', '⭐', `
Robert Lewandowski|dziewiątka|bramka
Iga Świątek|czapka|kort
Adam Małysz|bułka z bananem|wąsy
Kamil Stoch|belka|Zakopane
Mariusz Pudzianowski|siła|ciężarówka
Dawid Podsiadło|włosy|Dąbrowa Górnicza
Maryla Rodowicz|małgośka|kreacje
Doda|królowa|blond
Magda Gessler|loki|rewolucje
Kuba Wojewódzki|kanapa|prowokacja
Krzysztof Ibisz|młodość|prowadzący
Robert Makłowicz|koszula|podróż
Cezary Pazura|śmiech|kabaret
Taylor Swift|bransoletki|byli
Beyoncé|królowa|pszczoły
Elvis Presley|biodra|peleryna
Michael Jackson|rękawiczka|księżyc
Freddie Mercury|wąsy|stadion
Madonna|lata 80.|stożki
Leonardo DiCaprio|Oscar|statek
Brad Pitt|klub|przystojny
Johnny Depp|pirat|kapelusz
Elon Musk|rakieta|post
Cristiano Ronaldo|okrzyk|siódemka
Leo Messi|niski|dziesiątka
Gordon Ramsay|krzyk|kuchnia
Jackie Chan|kaskader|komedia
Eminem|rap|kaptur`],

  spicy: ['Pikantne 18+', '🌶️', `
prezerwatywa|portfel|w razie czego
striptiz|rura|muzyka
kajdanki|klucz|futerko
bielizna|koronka|szuflada
malinka|szyja|golf
sexting|zdjęcie|dyskrecja
friends with benefits|bez zobowiązań|układ
numerek|szybko|winda
francuski pocałunek|język|randka
klub nocny dla dorosłych|rura|napiwek
seks na plaży|piasek|drink
trójkąt|geometria|tłok
wibrator|baterie|szuflada nocna
afrodyzjak|ostrygi|nastrój
masaż erotyczny|olejek|dłonie
toples|plaża|opalenizna
nudyści|plaża|bez kieszeni
romans w pracy|biurko|plotki
zdrada|telefon|szminka
była dziewczyna|wiadomość|noc
jednorazowa przygoda|poranek|imię
gra wstępna|cierpliwość|rozgrzewka
lateks|obcisłe|połysk
Kamasutra|książka|gimnastyka
viagra|niebieska|serce
OnlyFans|subskrypcja|zdjęcia`],

  randki: ['Randki i miłość', '💕', `
Tinder|przesuwanie|zdjęcie
randka w ciemno|stolik|niespodzianka
pierwszy pocałunek|stres|drzwi
zaręczyny|kolano|pytanie
pierścionek zaręczynowy|rozmiar|szampan
rocznica|data|kwiaty
miesiąc miodowy|plaża|spanie
zazdrość|telefon|pytania
rozstanie|lody|piosenki
były|przypadkowe polubienie|imię
teściowa|obiad|rady
kolacja przy świecach|wosk|cisza
spacer za rękę|park|spocona dłoń
bukiet róż|celofan|nieparzyście
ghosting|cisza|odczytane
motyle w brzuchu|nerwy|początek
miłość na odległość|pociąg|kamerka
wspólne mieszkanie|skarpetki|szafa
trzymanie drzwi|maniery|przodem
list miłosny|perfumy|papier
kłódka na moście|kluczyk|rzeka
przytulanie|ciepło|ręka drętwieje
komplement|rumieniec|włosy
friendzone|szkoda|kolega
walentynkowa kolacja|rezerwacja|luty`],

  retro: ['Retro', '📼', `
kaseta magnetofonowa|ołówek|strona B
walkman|pasek|słuchawki
dyskietka|zapisz|mało miejsca
Nokia 3310|niezniszczalna|wąż
budka telefoniczna|karta|deszcz
telegazeta|strona|czekanie
Gadu-Gadu|słoneczko|opis
Nasza Klasa|śledzik|szkoła
Pegaz|dywan|kartridż
Tamagotchi|głód|pikanie
Furby|oczy|szafa
karteczki do segregatora|wymiana|zapach
Polaroid|machanie|biała ramka
gramofon|igła|trzask
wideo VHS|przewijanie|wypożyczalnia
telewizor kineskopowy|ciężki|antena
syrenka|samochód|dym
kolejka po mięso|PRL|kartki
saturator|szklanka|łańcuszek
meblościanka|kryształy|duży pokój
trzepak|fikołek|podwórko
guma Turbo|obrazek|samochody
oranżada w proszku|palec|język
pager|pikanie|pasek
kalkulator na słońce|okienko|szkoła
encyklopedia|półka|tomy`],

  emocje: ['Emocje i stany', '💭', `
wstyd|rumieniec|ziemia
strach|ciemność|zimny pot
radość|skakanie|łzy
gniew|pięść|czerwony
nuda|sufit|deszcz
tęsknota|zdjęcie|peron
ulga|wydech|wynik
duma|pierś|medal
zazdrość o sukces|uśmiech|sąsiad
stres|paznokcie|termin
trema|scena|kolana
nostalgia|album|kiedyś
obrzydzenie|włos|mina
zaskoczenie|oczy|urodziny
rozczarowanie|sweter|udawanie
samotność|jeden talerz|cisza
spokój|jezioro|oddech
euforia|gol|krzyk
poczucie winy|ciastko|noc
ciekawość|dziurka od klucza|kot
zakochanie|chmury|głupio
panika|klucze|kieszenie
lenistwo|kanapa|jutro
niecierpliwość|paczka|stukanie
wyrzuty sumienia|dobranoc|głos
déjà vu|znowu|matrix`],

  fantastyka: ['Fantastyka', '🐉', `
smok|złoto|rycerz
czarodziej|broda|różdżka
wampir|lustro|czosnek
wilkołak|pełnia|futro
zombie|wolno|mózg
duch|prześcieradło|łańcuch
jednorożec|róg|tęcza
syrena|ogon|śpiew
elf|uszy|łuk
krasnolud|topór|broda
ogr|bagno|duży
wróżka|pył|ząb
wiedźma|miotła|kocioł
troll|most|zagadka
feniks|popiół|od nowa
cyklop|jedno|jaskinia
meduza|węże|spojrzenie
kosmita|spodek|zielony
robot|bunt|śrubki
wehikuł czasu|przeszłość|paradoks
miecz świetlny|brzęczenie|kolor
kryształowa kula|przyszłość|mgła
zamek|fosa|wieża
eliksir|butelka|dym
peleryna niewidka|podglądanie|nikt
portal|przejście|inny świat
golem|glina|słowo
klątwa|mumia|pech`],

  kosmos: ['Kosmos i nauka', '🚀', `
rakieta|odliczanie|ogień
Mars|czerwony|kolonia
Saturn|pierścienie|daleko
czarna dziura|pochłanianie|światło
kometa|ogon|życzenie
teleskop|daleko|kopuła
stacja kosmiczna|unoszenie|śruby
grawitacja|jabłko|spadanie
satelita|sygnał|orbita
Droga Mleczna|noc|smuga
łazik|koła|pył
skafander|hełm|pieluchy
atom|małe|bomba
DNA|spirala|rodzina
mikroskop|szkiełko|bakterie
magnes|bieguny|lodówka
prąd|gniazdko|kopnięcie
probówka|dym|fartuch
układ okresowy|tabela|ściana
szkielet|szafa|kości
dinozaur|meteoryt|muzeum
laser|kropka|kot
wahadło|tam i z powrotem|zegar
piorunochron|dach|burza
teoria spiskowa|folia|płasko
klon|owca|taki sam`],

  muzyka: ['Muzyka', '🎸', `
gitara|ognisko|struny
pianino|czarno-białe|stołek
perkusja|sąsiedzi|pałeczki
skrzypce|smyczek|piski
saksofon|złoty|jazz
trąbka|policzki|wojsko
akordeon|wesele|rozciąganie
harmonijka|kieszeń|western
flet prosty|podstawówka|palce
bębenek|dziecko|rytm
mikrofon|raz, dwa, trzy|kabel
koncert|pod sceną|bilet
festiwal|błoto|opaska
bis|oklaski|jeszcze
autograf|długopis|kolejka
chór|szaty|razem
dyrygent|pałeczka|plecy
opera|gruba pani|lornetka
rap|rymy|bluza
techno|basy|rano
heavy metal|włosy|rogi z palców
jazz|improwizacja|klub
Eurowizja|punkty|maj
didżejka|płyty|słuchawka
playlista|losowo|podróż
refren|powtarza się|wszyscy śpiewają
dzwonek w telefonie|wstyd|spotkanie
kołysanka|noc|ziewanie`],

  gry: ['Gry i zabawy', '🎮', `
Minecraft|kwadratowe|kopanie
Fortnite|autobus|taniec
Counter-Strike|bomba|rosyjski
GTA|kradzież|gwiazdki
The Sims|basen bez drabinki|diament
FIFA|pad|kłótnia
Tetris|klocki|linia
Pac-Man|duchy|kropki
Among Us|zadania|głosowanie
League of Legends|toksyczny|drużyna
Roblox|dzieci|klocki
Pokémon|złapać|kula
Monopoly|hotel|kłótnia rodzinna
Scrabble|litery|słownik
Uno|plus cztery|kolor
poker|kamienna twarz|żetony
warcaby|bicie|szkoła
domino|kropki|przewracanie
chińczyk|pionek|szóstka
puzzle|brakujący|róg
kostka Rubika|obracanie|naklejki
chowany|liczenie|szafa
berek|bieganie|gonisz
kalambury|gesty|drużyny
statki|kratki|trafiony
escape room|godzina|kłódki
bingo|kulki|emeryci
jenga|wieża|drżąca ręka`],

  moto: ['Samochody i transport', '🚗', `
prawo jazdy|egzamin|zdjęcie
rondo|wyjazd|dookoła
korek uliczny|klakson|piątek
fotoradar|uśmiech|list
mandat|portfel|policja
hak holowniczy|przyczepa|kula
koło zapasowe|bagażnik|pobocze
poduszka powietrzna|huk|kierownica
pasy bezpieczeństwa|klik|z tyłu
klimatyzacja|nawiew|kłótnia
myjnia|szczotki|piana
parkowanie równoległe|lusterko|stres
tuning|spojler|basy
tramwaj|szyny|kasownik
metro|ucisk|ruchome schody
helikopter|śmigło|hałas
samolot|turbulencje|pasek
statek|kołysanie|kapitan
prom|samochody|Szwecja
motocykl|kask|wiosna
skuter|Włochy|dwa koła
TIR|parking|kabina
karetka|sygnał|z drogi
traktor|wieś|wolno
autostop|kciuk|karton
Passat|tata|diesel
Tesla|cicho|ekran
bilet kontrolowany|stres|kieszeń`],

  wakacje: ['Wakacje', '🏖️', `
all inclusive|opaska|bufet
leżak|ręcznik|rezerwacja
krem z filtrem|plecy|biały nos
poparzenie słoneczne|czerwony|jogurt
zamek z piasku|wiadro|fala
paszport|zdjęcie|ważność
zgubiony bagaż|taśma|te same majtki
pocztówka|znaczek|pozdrowienia
pamiątka z wakacji|magnes|kurz
przewodnik wycieczki|parasolka|grupa
hotel|karta|ręczniki
schronisko|buty|szarlotka
namiot na polu|śledzie|deszcz
materac dmuchany|pompowanie|basen
kajak|wiosło|mokro
nurkowanie|butla|rybki
jet lag|środek nocy|zegarek
strefa wolnocłowa|perfumy|lotnisko
autokar wycieczkowy|toaleta|film
kolonie|zielona noc|wychowawca
domek letniskowy|komary|klucz
gotowana kukurydza|plaża|masło
lody włoskie|maszyna|kręcone
meduza na plaży|galareta|pieczenie
mapa|składanie|zgubić się
waluta|kantor|drobne`],

  dziecinstwo: ['Dzieciństwo', '🧸', `
pluszowy miś|przytulanie|oczko
klocki Lego|stopa|instrukcja
lalka Barbie|róż|włosy
huśtawka|wysoko|łańcuch
piaskownica|łopatka|kot
zjeżdżalnia|gorąca|plac zabaw
mleczny ząb|poduszka|moneta
bajka na dobranoc|łóżko|jeszcze jedna
Reksio|buda|łapa
Bolek i Lolek|bracia|przygody
Wilk i Zając|gonitwa|no, pogadi
Teletubisie|słońce|brzuch
Pszczółka Maja|łąka|Gucio
Scooby-Doo|furgonetka|maska
kredki|ściana|temperówka
plastelina|dywan|kulki
bańki mydlane|dmuchanie|pękają
skakanka|rytm|podwórko
gra w klasy|kreda|jedna noga
przedszkole|leżakowanie|kapcie
tornister|pierwsza klasa|odblask
rower z bocznymi kółkami|tata|chodnik
guma do żucia|balon|włosy
latawiec|wiatr|sznurek
kolorowanka|linie|kredka
niewidzialny przyjaciel|rozmowa|krzesło
bycie grzecznym|rózga|obietnica
domek na drzewie|drabinka|hasło`],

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

  polska: ['Polska', '🥟', `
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

const build = (raw) => Object.entries(raw).map(([id, [name, icon, txt]]) => ({
  id, name, icon,
  words: txt.trim().split('\n').map((l) => {
    const [w, ...h] = l.split('|');
    return { w: w.trim(), h: h.map((x) => x.trim()) };
  }),
}));

/** Te same kategorie w obu językach, w tej samej kolejności. */
export const WORDS = { pl: build(RAW), en: build(Object.fromEntries(Object.keys(RAW).map((id) => [id, EN[id]]))) };
export const CATS = WORDS.pl;
export const CUSTOM = { id: 'wlasne', icon: '✍️', name: { pl: 'Własne hasła', en: 'Your own words' } };

export const catOf = (id, lang) => (WORDS[lang] || WORDS.pl).find((c) => c.id === id);
export const catName = (id, lang) => (id === CUSTOM.id ? CUSTOM.name[lang] || CUSTOM.name.pl : catOf(id, lang)?.name ?? id);

/** "hasło" albo "hasło | skojarzenie | skojarzenie", po jednym w wierszu. */
export function parseCustom(text) {
  const seen = new Set();
  return String(text || '').split('\n').map((l) => {
    const [w, ...h] = l.split('|').map((x) => x.trim());
    return { w: (w || '').slice(0, 40), h: h.filter(Boolean).slice(0, 2).map((x) => x.slice(0, 40)) };
  }).filter((x) => x.w && !seen.has(x.w.toLowerCase()) && seen.add(x.w.toLowerCase())).slice(0, 200);
}
