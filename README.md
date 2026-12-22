# S TUKE rozsvieťme mapu sveta

Živá zemeguľa pre Ples TUKE 2027. Z Košíc letia svetlá do miest, kde má Technická univerzita v Košiciach doloženú spoluprácu. Hostia plesu cez QR kód pridávajú miesta, kde boli, a tie sa v reálnom čase rozsvietia na LED stene.

| Adresa | Čo ukazuje |
|---|---|
| `/` | Stena: obrazovka pre LED stenu, vždy v režime kiosku (bez odkazov a tlačidiel, kurzor sa skryje, obrazovka nezhasne); lištu s odkazmi ukáže `?kiosk=0`. Na mobile namiesto QR panelu tlačidlo „Pridaj svoje svetlo" (aj počas čakacieho obrazu a otvorenia, keď QR panel na plátne ešte čaká). Predvolene sa strieda 2D mapa a 3D zemeguľa (pozri [Stena: striedanie 2D a 3D](#stena-striedanie-2d-a-3d)); `?view=2d` ukazuje len mapu, `?view=3d` len zemeguľu. Fotky hostí sa na nej ukazujú ako pohľadnice (pozri [Fotky hostí](#fotky-hostí)). Zvuk slávnostného otvorenia len s `?zvuk=1`. |
| `/stena` | Plátno v sále na plese: tá istá stena v režime kiosku, bez prihlásenia a so zvukom slávnostného otvorenia (bez zvuku `/stena?zvuk=0`); na plese ho otvára skript `tools/platno/Spustit-platno.cmd` (zvuk bez kliknutia, pozri nižšie). Pred dňom plesu ukazuje tmavú obrazovku (hviezda a „Pst… ešte je zhasnuté.", nič na klikanie), v deň plesu čakací obraz, potom otvorenie a večer (pozri [Slávnostné otvorenie](#slávnostné-otvorenie-s-hudbou-a-komentárom)). |
| `/onboarding` | Potvrdenie účasti: meno, e-mail, príslušnosť a voliteľne doprovod. Hosťovi potom príde potvrdenie e-mailom. Cieľ QR kódu na pozvánkach a na programoch na stoloch. Pred plesom jediná otvorená stránka, od dňa plesu presmeruje na `/zapoj-sa` (aj s `?k=`). |
| `/porovnanie` | 3D zemeguľa a 2D mapa vedľa seba v rozlíšení LED steny, spustené naraz. |
| `/mapa` | Interaktívna mapa: filtre podľa typu spolupráce, detail miesta so zdrojmi. |
| `/zapoj-sa` | Formulár pre hostí na plese (cieľ QR kódu na stene): miesta, kde boli, a fotka k svetlu alebo z plesu. |
| `/admin` | Administrácia: stav plesu, fotky hostí (schvaľovanie), potvrdená účasť (e-maily hostí, CSV), scéna steny, kód v QR, svetlá hostí (skryť, pred plesom aj zmazať všetky), pripomienky. Vždy dostupná, dá sa ovládať z telefónu. |
| `/o-projekte` | Zdroje dát a licencie. |

**Pred plesom, deň plesu, otvorenie, ples, po plese.** Stav plesu mení admin v `/admin` v karte Stav plesu, celú noc z telefónu. Karta ukáže len tlačidlá krokov, ktoré sa z aktuálneho stavu dajú urobiť (stavový automat `NIGHT` v `packages/shared/src/night.ts`), a API iný krok odmietne:

| Stav | Čo vidia návštevníci | Plátno v sále (`/stena`) | Tlačidlá v `/admin` |
|---|---|---|---|
| Pred plesom | len `/onboarding`; `srdcom.tuke.sk` naň presmeruje, ostatné stránky ukazujú teaser („Pst… ešte je zhasnuté.") s odkazom na potvrdenie účasti | tmavá obrazovka s hviezdou a nápisom | Začať deň plesu (→ Deň plesu) |
| Deň plesu | všetky stránky; `/onboarding` (QR z pozvánok a programov) vedie na `/zapoj-sa`, potvrdenia účasti sa už neprijímajú; svetlá a fotky hostia posielajú, na plátne sa ukážu až po otvorení (formulár im to tak aj napíše); `srdcom.tuke.sk` na mobile ukáže čakací obraz s tlačidlom „Pridaj svoje svetlo" | čakací obraz: tmavá mapa sveta, svietia len Košice, bez QR kódu | Spustiť slávnostné otvorenie (→ Slávnostné otvorenie), Vrátiť pred ples |
| Slávnostné otvorenie | ako v deň plesu | otvorenie s hudbou a komentárom (asi 6 minút), na jeho konci priletia svetlá hostí a ukáže sa QR kód | Vrátiť do dňa plesu; po 370 s sa stav sám prepne na Ples prebieha (`CEREMONY_SECONDS` v `night.ts`) |
| Ples prebieha | všetky stránky, svetlá a fotky cez QR | mapa a zemeguľa so svetlami a fotkami hostí | Ukončiť ples (→ Po plese), Vrátiť do dňa plesu |
| Po plese | všetky stránky len na pozeranie; svetlá, fotky ani potvrdenia sa už nepridávajú, `/onboarding` vedie na `/zapoj-sa` s oznamom o zatvorení | stena so svetlami, nové už nepribúdajú | Znova otvoriť ples (→ Ples prebieha, otvorenie sa už neprehrá), Vrátiť pred ples |

Stav Vypnuté (len teaser, tlačidlo Zapnúť → Pred plesom) ostal pre udalosť, ktorá bola vypnutá už predtým; žiadny krok do neho nevedie. Každé tlačidlo okrem Zapnúť sa v karte ešte raz opýta. Krok sa posiela so stavom, ktorý karta práve ukazuje: keď ho medzitým zmenil niekto iný (napríklad na druhom telefóne), API krok odmietne („Stav plesu sa medzitým zmenil…", 409) a karta načíta aktuálny stav. Karta, ktorá ešte ukazuje otvorenie, hoci sa stav medzitým sám prepol na Ples prebieha, krok pošle aj tak a API ho prijme. Po Začať deň plesu je Spustiť slávnostné otvorenie 20 s vypnuté (plátno sa na stav pozrie najneskôr o 10 s a potom načíta hudbu a vety), po Vrátiť do dňa plesu 6 s. Priame prepnutie stavu (`status` alebo `show` v PATCH) API pre ples odmietne (400), rovnako kroky karty `/admin` otvorenej ešte z predchádzajúcej verzie (400 alebo 409; po nasadení stačí `/admin` obnoviť). Vestibul má ďalej štyri tlačidlá stavu a slávnostné otvorenie nemá.

V karte Svetlá hostí je tlačidlo **Zmazať všetky svetlá** (napríklad po nočnom teste): zmaže všetky svetlá plesu aj s fotkami k nim; fotky „Práve na plese" ostanú, tie sa mažú v karte Fotky hostí. Dá sa použiť len v stave Pred plesom (alebo Vypnuté), keď hostia svetlá posielať nemôžu, a ešte raz sa opýta.

Otvorené stránky sa po prepnutí prispôsobia samé, bez obnovenia v prehliadači: každá sa na stav pozrie každých 10 s a hneď, keď sa k nej človek vráti (teaser sa zmení na stránku a naopak, plátno prejde z tmavej obrazovky na čakací obraz, otvorený onboarding v deň plesu na `/zapoj-sa`, formulár skryje alebo ukáže fotky; rozpísané polia ostanú). Prihlásený admin vidí to isté čo hostia, takže po prepnutí stavu hneď vidí, čo dostanú všetci. Všetky stránky (napr. mapu pred plesom) uvidí v **náhľade**: tlačidlo „Náhľad stránky" v `/admin` otvorí novú kartu s `/?kiosk=0&nahlad=1`. Náhľad platí len v tej karte, dole ho pripomína pás „Náhľad pre admina … Ukončiť náhľad" (na stene v režime kiosku nie). Plátno v sále prihlásenie ani náhľad nepotrebuje (pozri [Slávnostné otvorenie](#slávnostné-otvorenie-s-hudbou-a-komentárom)). Kto v deň plesu napíše `srdcom.tuke.sk` na mobile, uvidí tiež čakací obraz, do konca otvorenia bez tlačidla na pridanie svetla; QR kódy vedú rovno na `/zapoj-sa`. Admin ako jediný má na stránkach tlačidlo „Pripomienka". Mená, príslušnosť a mená doprovodu z onboardingu sú osobné údaje: vidia ich len organizátori v `/admin` (s počtom osôb, aj ako CSV) a po plese ich treba zmazať. Svetlá hostí sú naďalej anonymné a s menami nie sú prepojené.
| `/vestibul` | Stena vo vestibule s **vlastnou databázou**: rovnaké stránky pod `/vestibul` (`/vestibul/zapoj-sa`, `/vestibul/mapa`, `/vestibul/admin` …). Svetlá, udalosť, kód v QR aj pripomienky sú oddelené od plesu. Zapína a vypína sa v `/vestibul/admin` (Stav vestibulu); vypnutý ukazuje len teaser. |

Prevádzka: hosting TUKE (Plesk pre Windows, IIS) – web na https://srdcom.tuke.sk, API na https://api.srdcom.tuke.sk, databáza Microsoft SQL Server 2022 (pre ples a pre vestibul dve samostatné databázy, pozri [Vestibul](#vestibul-druhá-databáza)).

### Stena: striedanie 2D a 3D

Bez `?view` beží stena v slučke:

1. **2D mapa**: otvorenie, časová os 1952 → 2027 (asi 40 s); na konci priletia zlaté svetlá hostí.
2. Mapa ostane svietiť **30 minút** (`?hold=<minúty>`).
3. Svetlá zhasínajú odzadu, najnovšie spolupráce prvé, Košice ostanú svietiť (asi 20 s). Mapa sa potom prelinie do zemegule.
4. **3D zemeguľa**: to isté otvorenie, potom sa **3-krát otočí** (`?turns=<počet>`).
5. Svetlá zhasnú, zemeguľa sa natočí na Košice a prelinie sa do mapy, ktorá sa priblíži na Košice. Znova od bodu 1.

Plátno na plese: `https://srdcom.tuke.sk/stena` (kiosk je predvolený; s kódom pre svetlá `/stena?k=KÓD`), časy sa dajú upraviť priamo v adrese, napr. `/stena?hold=20&turns=2`. `?cycle=fast` slučku skráti na test (15 s, 0,3 otáčky). Okno prehliadača musí byť v popredí, inak prehliadač animácie brzdí. Klávesa R prehrá otvorenie znova.

### Fotky hostí

Hosť vo formulári `/zapoj-sa` (pod rozsvietením miest, karta „Pridaj fotku na stenu") pošle fotku k jednému zo svojich svetiel (seba v danej krajine) alebo „Práve na plese". Telefón fotku sám zmenší (1 280 px na dlhšej strane, JPEG asi 150–300 kB) a zahodí z nej údaje fotoaparátu aj GPS polohu; API fotku skontroluje a tieto údaje pre istotu zahodí znova. Pred odoslaním ju hosť ešte raz vidí ako pohľadnicu a potvrdí, že ľudia na nej súhlasia so zobrazením na stene. Do 15 minút ju môže zmazať („Zlá fotka? Zmazať ju"); zrušenie svetla zmaže aj jeho fotky. Fotka k svetlu musí byť k svetlu z toho istého telefónu, miesto si API vezme zo svetla.

Na stene fotka vyletí ako pohľadnica z hviezdy svojho miesta (fotka z plesu z Košíc), asi 9 s ostane a vráti sa do nej. Zemeguľa sa pri tom zastaví a natočí na dané miesto, pohľadnica je vedľa nej so zlatou čiarou k svetlu. Na 2D mape ide tam, kde zakryje najmenej svetiel, čo najbližšie k svojmu svetlu, nikdy cez titulok, počítadlá ani QR. Nové fotky idú hneď za sebou a karty miest medzitým počkajú; keď nové nie sú, raz za 40 s sa vráti niektorá staršia. `?photos=0` fotky na stene vypne.

V `/admin` je karta **Fotky hostí** (obnovuje sa sama každé 4 s, dá sa moderovať aj z mobilu):

| Režim | Čo sa deje |
|---|---|
| Vypnuté | hostia fotky neposielajú a stena žiadne neukazuje |
| Po schválení (predvolené) | fotka čaká v záložke „Čakajú", na stenu ide až po kliknutí na Schváliť |
| Hneď na stenu | fotka ide na stenu hneď; nevhodnú skryje tlačidlo Skryť, zo steny zmizne do pár sekúnd |

Fotky sú osobné údaje: sú len v databáze plesu (vestibul má vlastné), vidia ich hostia na stene a organizátori, po plese ich treba zmazať tlačidlom „Zmazať všetky fotky". Jedna fotka zaberie v databáze asi 150–300 kB (+ malý náhľad), na udalosť je limit 1 000 fotiek. Pred prvým nasadením tejto verzie treba na oboch databázach TUKE migráciu `0004_photos.sql` (`npm run db:migrate -- --env .env.tuke`, a to isté s `--venue vestibul`); bez nej API beží ďalej, len fotky neprijíma.

### Archívne fotky v otváraní

Stena pri otváraní prebehne roky 1952 → 2027. V `/admin` je karta **Archívne fotky v otváraní**: fotka sa nahrá s rokom, popisom a autorom/zdrojom (prehliadač ju zmenší ako fotku hosťa, API z nej zahodí metadáta). Keď časová os dôjde k roku s fotkou, zastaví sa a fotka vyskočí ako pohľadnica „Z archívu TUKE" (asi 6 s, najviac 3 fotky v jednom roku, vždy len jedna na stene), potom roky bežia ďalej. Karta ukazuje, o koľko sekúnd sa otváranie predĺži; fotky sa dajú zoradiť (↑/↓), skryť, upraviť, vymeniť a zmazať a celý archív vypnúť („Nezobrazovať"). Zmeny platia od najbližšieho otvárania, bez nasadenia. Fotky sú v databáze daného miesta (vestibul má vlastné). Tlačidlo „Zmazať všetky fotky" pri fotkách hostí ich nezmaže. `?archive=0` ich na stene vypne. Vlastné fotky TUKE možno použiť hneď, cudzie až so súhlasom autora.

Pred prvým nasadením tejto verzie treba na oboch databázach TUKE migráciu `0005_archive_photos.sql` (`npm run db:migrate -- --env .env.tuke`, a to isté s `--venue vestibul`; bez seedu). Migrácia len pridáva tabuľku a stĺpec, existujúce údaje (potvrdenia účasti, svetlá, fotky hostí) nemení. Bez nej API beží ďalej, len archív je prázdny.

### Slávnostné otvorenie s hudbou a komentárom

V deň plesu ukazuje plátno v sále (`/stena`) tmavú mapu sveta zhora, svietia na nej len Košice (čakanie, bez QR kódu), a keď organizátor v `/admin` stlačí **Spustiť slávnostné otvorenie**, prebehne jedno slávnostné otvorenie s hudbou a vetou pri každom míľniku a archívnej fotke (každý zvuk práve raz). Asi po 6 minútach skončí, priletia svetlá hostí a stav sa sám prepne na Ples prebieha. Potom stena striedá 2D a 3D ako doteraz (najprv mapa, potom zemeguľa), bez zvuku. Zvuk sa prehráva len na `/stena` (bez neho `/stena?zvuk=0`) a na stene otvorenej s `?zvuk=1`.

Na začiatku otvorenia sa mapa priblíži na Košice (asi 6 s, počas úvodu hudby) a potom sa s pribúdajúcou spoluprácou postupne vzďaľuje; QR kód, svetlá hostí, ich počítadlo a fotky hostí sa neukazujú. Keď otvorenie skončí, priletia svetlá hostí (aj tie, ktoré poslali v deň plesu ešte pred otvorením) a až vtedy sa ukáže QR kód; fotky poslané pred otvorením prídu po ňom jedna za druhou. Stena s `?view=3d` ukazuje čakanie aj otvorenie na zemeguli (tá sa na začiatku otočí na Košice a stojí, kým svetlo neopustí Európu). Ak je v textoch úvod (`"intro"`), zaznie po úvode hudby ešte pred rokom 1952.

**Plátno na plese (PC pri plátne, bez prihlásenia):**

1. Skopírovať celý priečinok `tools/platno` na USB kľúč a na PC pri plátne dvakrát kliknúť na **`Spustit-platno.cmd`** (nič sa neinštaluje, netreba administrátora ani prihlásenie). Skript:
   - nájde Google Chrome, inak Microsoft Edge (v EÚ môže Edge chýbať; ak nie je ani jeden, napíše to: nainštalovať Chrome a spustiť znova),
   - overí, či odpovedá `https://srdcom.tuke.sk/stena/` aj zvukový manifest otvorenia; ak nie, napíše prečo (napríklad hotelová Wi-Fi chce prihlásenie v bežnom prehliadači, alebo na webe chýbajú zvukové súbory) a prehliadač spustí až po Enter,
   - ak má PC viac obrazoviek (notebook a projektor), opýta sa, na ktorej má plátno bežať,
   - otvorí plátno na celú obrazovku (kiosk, bez F11) vo vlastnom profile prehliadača na tomto PC (`%LOCALAPPDATA%\PlesTUKE-platno`), so zvukom bez kliknutia aj po obnovení stránky, bez ponuky prekladu a bez bubliny „obnoviť stránky" po páde. Prepínače platia, aj keď už beží iný Chrome.

   Ukončenie plátna: **Alt+F4**. Adresa je na začiatku skriptu (sem patrí kód pre svetlá, napríklad `?k=PLES27`: len písmená bez diakritiky a číslice, cmd by iné znaky pokazil a QR na stene by niesol kód, ktorý svetlá hostí odmietne). Kým plátno beží, druhé spustenie skriptu odmietne (inak by pribudla druhá karta a otvorenie by hralo dvakrát). Pred dňom plesu plátno ukáže tmavú obrazovku s hviezdou a nápisom „Pst… ešte je zhasnuté.". Okno nechať v popredí a neminimalizovať.
2. Zvuk z PC ide do ozvučenia haly (výstup PC = vstup mixu).
3. Z telefónu v `/admin` **Začať deň plesu**: plátno do 10 s prejde na čakací obraz a načíta hudbu a vety (nápis „Zvuk: načítava sa…", potom žiadny). Tlačidlo **Spustiť slávnostné otvorenie** sa zapne 20 s po Začať deň plesu.
4. Plátno nechať otvorené celú noc. Kým je stránka na obrazovke, obrazovka nezhasne (stránka si to od Windows vypýta znova aj po krátkom prepnutí do iného okna); pre istotu v nastaveniach Windows nastaviť, aby sa obrazovka nevypínala ani PC neuspávalo. Obnovenie stránky (F5) po štarte otvorenia ukáže bežnú stenu bez otvorenia (to je správne). Ak plátno spadne alebo zamrzne: zatvoriť ho klávesmi Alt+F4 a spustiť skript znova. `/stena` nemať zároveň otvorenú v inom prehliadači (hrali by dve).
5. Nápisy vľavo dole počas čakania: **„Zvuk: klikni na stenu"** = prehliadač zvuk ešte nepustil (plátno nebolo spustené skriptom: klikni myšou alebo stlač medzerník), **„Zvuk: načítava sa…"** = hudba a vety sa ešte načítavajú, počkaj, **„Zvuk: súbory sa nenačítali"** = chýba `/audio/otvaranie/manifest.json` alebo súbory (otvorenie by bežalo bez zvuku). Bez nápisu je všetko v poriadku.

**Bez skriptu** (náhradný postup): v Chrome otvoriť `https://srdcom.tuke.sk/stena`, stlačiť F11 a raz kliknúť myšou kamkoľvek do obrazovky (nápis „Zvuk: klikni na stenu" zmizne). Prehliadač pustí zvuk len po kliknutí na stránke: po každom obnovení treba kliknúť znova, inak otvorenie pobeží bez zvuku. Správca PC môže zvuk povoliť natrvalo aj politikou Chrome `AutoplayAllowlist` pre `https://srdcom.tuke.sk` (register `HKLM\SOFTWARE\Policies\Google\Chrome`, treba administrátora; Chrome potom ukazuje „spravované organizáciou").

**Test celej noci** (napríklad v noci, keď sa nikto neregistruje; počas testu je potvrdzovanie účasti zatvorené a stránky sú otvorené pre všetkých): plátno spustené skriptom `Spustit-platno.cmd` (alebo `/stena` a jedno kliknutie) → **Začať deň plesu** → po čakacom obraze **Spustiť slávnostné otvorenie** (hudba sa rozbehne asi o 3 s skôr ako prvá veta, otvorenie trvá asi 6 minút, potom sa stav sám prepne na Ples prebieha) → svetlo a fotka z telefónu cez QR → **Ukončiť ples** → **Vrátiť pred ples**. Potom v karte Svetlá hostí **Zmazať všetky svetlá** a v karte Fotky hostí zmazať testovacie fotky. Ak sa otvorenie počas plesu treba prehrať znova (napríklad PC pri plátne spadlo): **Vrátiť do dňa plesu** (plátno prejde do čakania, hostia nič nestratia) a znova **Spustiť slávnostné otvorenie**. **Znova otvoriť ples** po „Ukončiť ples" otvorenie neprehrá. Test treba spraviť s ozvučením haly (hlasitosť hudby voči vetám; hudba sa počas vety sama stlmí na 35 %), na tom istom PC a v tom istom profile Chrome ako na plese (skript používa na každom PC stále ten istý profil): v novom profile prvá archívna pohľadnica raz asi na pol sekundy pribrzdí obraz, kým si prehliadač pripraví grafiku; v tom istom profile potom už takmer vôbec.

**Zvuk sa mení takto** (potrebný je `ELEVENLABS_API_KEY` v lokálnom `.env`, nikdy ho necommitovať; generuje sa len to, čo sa zmenilo):

```bash
# texty viet: data/otvaranie-texty.json (popis fotky tam sa musí rovnať popisu v /admin; úvod: "intro": "<text>")
# porovnanie modelov hlasu (ukážky do .data/otvaranie-ukazky/):
node tools/otvaranie-audio.mjs samples --voices 56AoDkrOh6qfVPDXZ7Pt --model eleven_multilingual_v2,eleven_v3 --texts intro,1952,1966
node tools/otvaranie-audio.mjs build                   # vety + manifest.json do apps/web/public/audio/otvaranie/
node tools/otvaranie-audio.mjs length                  # očakávaná dĺžka otvorenia v sekundách
node tools/otvaranie-audio.mjs music --seconds 280     # varianty hudby do .data/otvaranie-hudba/
node tools/otvaranie-audio.mjs build --music <subor>.mp3
```

Aktuálna hudba je variant 2 predĺžený opakovaním dvoch fráz na 367,6 s: `python tools/otvaranie-hudba.py extend <variant-2>.mp3 <predlzena>.wav --bar 2.229 --jump 109.67:43.24 --jump 198.83:160.87 --tempo 0.9913`, potom `build --music <predlzena>.wav` (potrebuje numpy a scipy; pre inú dĺžku otvorenia navrhne skoky `python tools/otvaranie-hudba.py analyse <variant-2>.mp3 --gain <sekundy>`). Po zmene súborov: commit, `npm run build:tuke` a nahrať len webový zip. Pred prvým nasadením (a pred akýmkoľvek `db:seed`) treba na oboch databázach TUKE migráciu `0006_show.sql` (`npm run db:migrate -- --env .env.tuke`, a to isté s `--venue vestibul`); bez nej stena beží ako predtým (bez čakania a otvorenia).

## Štruktúra

```
apps/web        FE – Vite + React + TypeScript, zemeguľa globe.gl + three.js (vlastný shader hviezd)
apps/api        BE – Hono (TypeScript), REST API pod /api
packages/db     databáza: SQL migrácie pre MS SQL Server (migrations/), klient Kysely + tedious, migrate a seed
packages/shared spoločné konštanty, zod schémy požiadaviek, typy odpovedí API
data/           dátový balík o spolupráci TUKE (zdroj pravdy pre tvrdé fakty, pozri data/README.md)
scripts/        Python pipeline, ktorá dátový balík vyrába
tools/          dev server, build pre TUKE (build-tuke.mjs) a jeho nahratie cez WinSCP (deploy-tuke.mjs), konfigurácie IIS (tools/iis), lokálny SQL Server
```

Architektúra, schéma databázy a otvorené otázky sú v dokumente „Architektúra aplikácie“ (odkaz posiela tím).

## Lokálny vývoj

Potrebné: Node.js 22.12 alebo novší (odporúčaný 24) na vývoj a build a lokálny Microsoft SQL Server, buď nainštalovaný vo Windows (variant A), alebo v Dockeri (variant B). Samotné API (`deploy/api`) beží aj na Node.js 18, ktorý má server TUKE. Nikdy nevyvíjaj proti databáze na serveri TUKE.

Projekt sa vyvíja na dvoch počítačoch: jeden má variant A, druhý variant B. Oba majú rovnaké databázy `ples_dev` (ples) a `ples_vestibul_dev` (vestibul), takže `.env` aj príkazy v časti Spustenie sú rovnaké. Súbory mimo gitu (`.env`, `.env.tuke`, `deploy/`) má každý počítač vlastné. Keď `git pull` prinesie zmenený `package-lock.json`, spusti `npm ci`.

Počítač, ktorý má len `ples_dev` (nastavený pred vestibulom): spusti znova `npm run db:dev-setup` a jeho `.sql` (krok 4 vo variante A alebo B). Pridá databázu `ples_vestibul_dev` a do `.env` riadok `MSSQL_VESTIBUL_DATABASE`; login `ples_dev` dostane nové heslo a `.env` sa zapíše s ním. Potom migrácie a seed pre vestibul (časť Spustenie).

### SQL Server, variant A: inštalácia vo Windows (raz)

1. Stiahni **SQL Server Developer** (zadarmo na vývoj) z https://www.microsoft.com/sql-server/sql-server-downloads a nainštaluj typ **Basic**. Webový inštalátor verzie 2022 už Microsoft nepodporuje, preto 2025 (`aka.ms/sql2025developer`). Lokálna databáza sa prepne na kompatibilitu 2022 (úroveň 160) ako na TUKE. Vznikne inštancia `MSSQLSERVER` a tvoj Windows účet bude jej správca. Na pripájanie stačí SSMS.
2. **SQL Server Configuration Manager** → *SQL Server Network Configuration* → *Protocols for MSSQLSERVER* → **TCP/IP** → **Enable**.
3. Vygeneruj skript a nastavenia (`.env` a `.data/mssql-dev-setup.sql`, oba sú mimo gitu):

   ```bash
   npm run db:dev-setup
   ```

4. V SSMS sa pripoj na `localhost` (Windows Authentication), otvor `.data/mssql-dev-setup.sql` a spusti ho. Zapne prihlasovanie heslom (Mixed Mode) a vytvorí databázy `ples_dev` (ples) a `ples_vestibul_dev` (vestibul) s loginom `ples_dev`. Login má v oboch rovnaké práva ako login na TUKE: vlastnú predvolenú schému a roly `db_ddladmin`, `db_datareader`, `db_datawriter`. Databázy majú rovnakú collation ako TUKE (`SQL_Latin1_General_CP1_CI_AI`) a úroveň kompatibility 160.
5. V Configuration Manageri → *SQL Server Services* → **SQL Server (MSSQLSERVER)** → **Restart**.

### SQL Server, variant B: Docker (raz)

SQL Server 2022 (tá istá verzia ako na TUKE) beží v kontajneri `ples-mssql`. Netreba ho inštalovať, zapínať TCP/IP ani reštartovať. Príkazy sú pre Git Bash: `MSYS_NO_PATHCONV=1` mu bráni prepísať cesty v kontajneri (napr. `/opt/...`) na cesty Windows.

1. Nainštaluj a spusti **Docker Desktop** (WSL 2, Linux kontajnery).
2. Vytvor kontajner. Príkaz stiahne image `mcr.microsoft.com/mssql/server:2022-latest` (asi 2,4 GB) a nastaví collation servera ako na TUKE. Heslo pre `sa` si vygeneruje sám a zostane len v nastaveniach kontajnera (`docker inspect ples-mssql`). Port je otvorený len pre tento počítač (`127.0.0.1`), dáta sú vo volume `ples-mssql-data` a kontajner sa spúšťa spolu s Dockerom. `ACCEPT_EULA=Y` je súhlas s licenciou SQL Server Developer (len na vývoj a testy).

   ```bash
   MSYS_NO_PATHCONV=1 docker run -d --name ples-mssql --hostname ples-mssql \
     -p 127.0.0.1:1433:1433 -v ples-mssql-data:/var/opt/mssql \
     -e ACCEPT_EULA=Y -e MSSQL_PID=Developer -e MSSQL_COLLATION=SQL_Latin1_General_CP1_CI_AI -e MSSQL_MEMORY_LIMIT_MB=2048 \
     -e MSSQL_SA_PASSWORD="Sa9-$(node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))")" \
     --restart unless-stopped mcr.microsoft.com/mssql/server:2022-latest
   ```

   Prvý štart trvá niekoľko sekúnd, najviac asi pol minúty. Server je pripravený, keď `docker logs ples-mssql` vypíše `SQL Server is now ready for client connections`.
3. Vygeneruj skript a nastavenia (rovnako ako vo variante A):

   ```bash
   npm run db:dev-setup
   ```

4. Spusti skript v kontajneri ako `sa`. Kroky so SSMS a reštartom, ktoré vypíše `db:dev-setup`, vo variante B odpadajú.

   ```bash
   MSYS_NO_PATHCONV=1 docker exec -i ples-mssql bash -c 'SQLCMDPASSWORD="$MSSQL_SA_PASSWORD" /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b' < .data/mssql-dev-setup.sql
   ```

   Vypíše `ok: databases ples_dev and ples_vestibul_dev with the login ples_dev are ready…`. Databázy a login sú rovnaké ako vo variante A.

Bežne stačí mať spustený Docker Desktop, kontajner sa zapne sám. Ručne ho spustíš príkazom `docker start ples-mssql` a zastavíš príkazom `docker stop ples-mssql`. `docker rm -f ples-mssql` zmaže kontajner, ale dáta zostanú vo volume. `docker volume rm ples-mssql-data` zmaže aj dáta.

### Spustenie

```bash
npm install
```

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

Databáza vestibulu (`--venue vestibul` = premenné `MSSQL_VESTIBUL_*`):

```bash
npm run db:migrate -- --venue vestibul
```

```bash
npm run db:seed -- --venue vestibul
```

```bash
npm run dev
```

Web beží na http://localhost:5173 (vestibul na http://localhost:5173/vestibul), API na http://localhost:8787/api/health (vestibul `/api/vestibul/health`). Vite posiela `/api` na API, takže web a API sú pri vývoji na jednej adrese.

Ďalšie príkazy:

- `npm run typecheck` – kontrola typov všetkých balíkov
- `npm run db:seed -- --force` – znova naimportuje dátový balík aj keď sa nezmenil
- `node tools/api-smoke.mjs` a `node tools/api-smoke.mjs --venue vestibul` – test všetkých adries API proti lokálnemu API, aj s kontrolou, že svetlá jedného miesta sa v druhom neukážu. Test plesu čaká, kým sa otvorenie samo prepne na ples, preto API aj test treba spustiť s krátkym otvorením, `CEREMONY_SECONDS=3` v prostredí oboch (Git Bash: `CEREMONY_SECONDS=3 npm run dev` a `CEREMONY_SECONDS=3 node tools/api-smoke.mjs`); bez neho test plesu hneď skončí s chybou. E-mailové notifikácie a potvrdenia hosťom skontroluje, keď má API aj test v prostredí `EMAILER_URL=http://127.0.0.1:8799`, `EMAILER_ACCOUNT=smoke`, `NOTIFY_ERRORS_TO=errors@example.com` a `NOTIFY_ATTENDEES_TO=attendees@example.com`: emailer vtedy hrá samotný test. Proti API, ktoré by maily poslalo niekomu inému, sa test nespustí
- `npm test` – jednotkové testy
- `npm run build:tuke` – build na nasadenie na TUKE (pozri nižšie)

Zmena schémy databázy: pridaj nový súbor `packages/db/migrations/NNNN_popis.sql` (T-SQL, dávky oddelené riadkom `GO` ako v SSMS) a uprav typy v `packages/db/src/schema.ts`. Aplikované migrácie sú v tabuľke `dbo.schema_migrations`, už aplikovaný súbor sa nemení.

## Nasadenie na TUKE (Plesk pre Windows)

| Čo | Kde | Obsah |
|---|---|---|
| Web | https://srdcom.tuke.sk | statické súbory z `deploy/web`; každá stránka (`/mapa`, `/zapoj-sa`, `/admin` …) má vlastný priečinok s kópiou `index.html` |
| API | https://api.srdcom.tuke.sk | Node.js cez iisnode: `app.js` (štartovací súbor), `api.mjs` (celé API v jednom súbore, bez `node_modules`), `tuke_cooperation.json`, `iisnode.yml` (nastavenia iisnode), `App_Data\.env` (nastavenia s heslami, len na serveri) |
| Databáza | `portal.msweb.tuke.sk`, databáza a login z Plesku (*Databases*) | SQL Server 2022; login má roly `db_ddladmin`, `db_datareader`, `db_datawriter` a vlastnú predvolenú schému, tabuľky sú v schéme `dbo` |
| Databáza vestibulu | ten istý server, druhá databáza | rovnaká schéma (rovnaké migrácie a seed s `--venue vestibul`), vlastné svetlá, udalosť a pripomienky |

`web.config` oboch stránok spravuje Plesk a nasadenie ho nemení (pravidlo TUKE). Preto nič z aplikácie na ňom nestojí: stránky webu sú skutočné priečinky, nastavenia iisnode sú v `iisnode.yml` (iisnode ho číta popri `web.config`) a nastavenia API v `App_Data\.env`. `web.config` od Plesku posiela na iisnode len samotný štartovací súbor `/app.js`, preto je adresa API `https://api.srdcom.tuke.sk/app.js?/api` a cesta API ide v query stringu (API ju samo presmeruje na `/api/…`; keby správcovia doplnili pravidlo pre všetky adresy, funguje aj `/api`). Do decembra 2026 to bolo `https://api.srdcom.tuke.sk/app.js/api`, no od Plesk Obsidian 18.0.81 Update 5 IIS pri Node.js stránke neobslúži nič, čo zodpovedá súboru v jej priečinku, okrem presne `/app.js` (aj `/app.js/api/…` končí 404 skôr, než sa dostane k iisnode). Web volá API na inej adrese (`VITE_API_URL`), API to povolí cez CORS (`WEB_ORIGIN`). Prihlásenie do `/admin` funguje aj naprieč adresami: cookie patrí `api.srdcom.tuke.sk` a obe adresy sú pod tou istou doménou `tuke.sk`, takže `SameSite=Strict` platí. Kým sa API nespojí s databázou, zemeguľa beží z dátového balíka pribaleného k API a formulár hostí hlási, že zbieranie ešte nie je spustené.

### Nastavenia (premenné prostredia)

Plesk pre Windows nemá pri Node.js políčko na premenné prostredia (to má len Plesk pre Linux) a `web.config` sa na TUKE nemení. Nastavenia API sú preto v súbore **`App_Data\.env`** na stránke `api.srdcom.tuke.sk`, vo formáte `KĽÚČ=hodnota` ako `.env` pri vývoji; API ho pri štarte načíta samo. Vzor je `App_Data\.env.example`. IIS z priečinka `App_Data` nikdy nič nevydá, build tento súbor neobsahuje, nasadenie ho neprepíše a do gitu nepatrí. Po zmene sa API reštartuje samo (`iisnode.yml` ho sleduje). Ak súbor chýba, API beží bez databázy a zapíše to do logu.

| Premenná | Hodnota na TUKE | Načo |
|---|---|---|
| `MSSQL_SERVER` | `portal.msweb.tuke.sk` | server databázy (pri pomenovanej inštancii `server\inštancia`) |
| `MSSQL_DATABASE` | názov databázy z Plesku | databáza |
| `MSSQL_USER`, `MSSQL_PASSWORD` | login z Plesku (Databases) | SQL Server authentication |
| `MSSQL_ENCRYPT` | `true` | šifrované spojenie (TLS) |
| `MSSQL_TRUST_SERVER_CERTIFICATE` | `true` | server nemá certifikát od verejnej autority |
| `MSSQL_PORT` | (nevypĺňať) | iný port ako 1433 |
| `MSSQL_VESTIBUL_DATABASE` | názov druhej databázy | databáza vestibulu (`/vestibul`); nikdy nie tá istá ako `MSSQL_DATABASE`, API to odmietne. Prázdne = vestibul zatiaľ bez databázy |
| `MSSQL_VESTIBUL_USER`, `MSSQL_VESTIBUL_PASSWORD` | (len ak má druhá databáza vlastný login) | inak sa použije login plesu; rovnako `MSSQL_VESTIBUL_SERVER`, `_PORT`, `_ENCRYPT`, `_TRUST_SERVER_CERTIFICATE` |
| `ADMIN_PASSWORD` | heslo do `/admin` | povinné, inak je administrácia vypnutá; platí aj pre `/vestibul/admin` |
| `SESSION_SECRET` | (odporúčané pri dvoch databázach) | aspoň 16 znakov; bez neho si server vygeneruje kľúč a uloží ho do tabuľky `app_settings` databázy plesu (vestibul potom od nej závisí) |
| `NODE_ENV` | `production` | pod iisnode sa API aj tak správa produkčne (napr. cookie len cez HTTPS) |
| `WEB_ORIGIN` | `https://srdcom.tuke.sk` | adresa webu pre CORS, viac adries oddeľ čiarkou |
| `EMAILER_URL`, `EMAILER_ACCOUNT` | od správcu emailera TUKE | adresa služby (bez `/api`) a kód odosielacieho účtu; prázdne = API neposiela žiadne maily |
| `NOTIFY_ERRORS_TO` | adresa | komu chodia neprejdené registrácie a chyby servera; prázdne = nikomu |
| `NOTIFY_ATTENDEES_TO` | adresa | komu chodia úspešné registrácie; prázdne = nikomu |

Pri builde webu: **`VITE_API_URL`** = `https://api.srdcom.tuke.sk/app.js?/api` (predvolené v `npm run build:tuke`, iná adresa cez `npm run build:tuke -- --api-url <url>`). Bez nej web volá `/api` na vlastnej adrese.

### E-mailové notifikácie

API posiela maily cez centrálny emailer TUKE. Ten mail zaradí do fronty a odošle z univerzitného účtu, spravidla do minúty.

- **Registrácia neprešla** (`NOTIFY_ERRORS_TO`): kto, kedy a prečo. Hlási sa každé odmietnuté potvrdenie účasti, aj keď bol formulár vyplnený zle alebo už zatvorený.
- **Chyba servera** (`NOTIFY_ERRORS_TO`): odpoveď 5xx kdekoľvek v API, napríklad keď nejde databáza.
- **Nová registrácia** (`NOTIFY_ATTENDEES_TO`): meno, doprovod, koľko registrácií a osôb je spolu, odkaz na `/admin/`.
- **Potvrdenie účasti pre hosťa** (na e-mail z formulára): meno a doprovod, kedy a kde ples je, dress code, odkazy do kalendára. Chodí vždy, keď je nastavený emailer.

Mail o chybe odíde do 10 sekúnd a ďalší toho istého druhu najskôr o 10 minút, so všetkým, čo medzitým pribudlo. Registrácie chodia organizátorom hneď, najviac jeden mail za minútu. Viac adries sa oddeľuje bodkočiarkou.

Potvrdenie hosťovi odchádza hneď po registrácii a registráciu nikdy nezdrží ani nezastaví. Čaká priamo v databáze (stĺpec `mailed_at` je prázdny, kým mail emailer neprevezme), takže ho nestratí ani vypnutý emailer, ani reštart API. Karta „Potvrdená účasť" v `/admin` ukazuje adresu každého hosťa a čas odoslania:

- **Doplniť e-mail** má hosť, ktorý sa registroval skôr, než formulár e-mail pýtal. Po uložení mu potvrdenie odíde samo.
- **Zmeniť** opraví preklep a pošle potvrdenie na novú adresu. Uloženie tej istej adresy ho pošle znova.

Odpovede hostí idú na adresu z `NOTIFY_GUESTS_REPLY_TO` a mail im odpoveď ponúkne. Keď nastavená nie je, mail napíše, že sa posiela automaticky. Formulár je verejný, preto za deň odíde najviac 300 potvrdení a na jednu adresu 20; zvyšok počká.

Čo je zapnuté, ukáže `/api/health` v položke `notifications` (bez adries). Keď emailer mail neprevezme, API to zapíše do logu (`mail not sent`) a skúša znova o 1, 2, 4 a potom každých 8 minút (potvrdenie hosťovi najneskôr po hodine). Reštart API zahodí čakajúce maily organizátorom; registrácie sú v databáze a v `/admin`.

Tri obmedzenia:

- Keď sa požiadavky k API vôbec nedostanú (výpadok 19. – 20. 12. 2026), API o tom nevie a nič nepošle. Na to treba kontrolu zvonku.
- Emailer si odoslané maily necháva vo svojej databáze. Pri mazaní mien a e-mailov po plese ich treba zmazať aj tam a v schránkach organizátorov.
- „Odoslané" znamená, že mail prevzal emailer. Keď adresa neexistuje, správa o nedoručení príde do schránky účtu, z ktorého emailer posiela, a `/admin` o nej nevie.

### Databáza: migrácie a seed

Migrácie a seed sa spúšťajú z vývojového počítača priamo proti databáze TUKE. Databáza prijíma vzdialené spojenia, preto netreba nič spúšťať na serveri. Pripojenie je v súbore `.env.tuke` v koreni repozitára (`.env.*` je v `.gitignore`) a načíta sa len vtedy, keď ho výslovne uvedieš:

```
MSSQL_SERVER=portal.msweb.tuke.sk
MSSQL_DATABASE=<databáza z Plesku>
MSSQL_USER=<login z Plesku>
MSSQL_PASSWORD=...
MSSQL_ENCRYPT=true
MSSQL_TRUST_SERVER_CERTIFICATE=true
```

```bash
npm run db:migrate -- --env .env.tuke
```

```bash
npm run db:seed -- --env .env.tuke
```

**Poradie:** najprv `db:migrate`, potom `db:seed`. Od slávnostného otvorenia musí byť na databáze migrácia `0006_show.sql` skôr, než sa spustí seed (seed zapisuje stĺpec `show_state`, bez neho zlyhá) a skôr, než sa nahrá nový web a API (tlačidlá „Slávnostné otvorenie" v `/admin` ho potrebujú). To isté platí pre vestibul (`--venue vestibul`).

Migráciu `0007_attendee_email.sql` (e-mail hosťa) spusti pred nasadením API, ktoré e-maily posiela. Len pridáva dva prázdne stĺpce, preto ju možno spustiť aj počas registrácií: staré API s ňou beží ďalej. Nové API bez nej registrácie prijíma tiež, len bez adresy a bez potvrdenia, a začne ich ukladať samo, keď migrácia prebehne.

Oba príkazy najprv vypíšu, kam sa pripájajú. Seed sa dá spustiť opakovane: so `--if-needed` neurobí nič, keď je databáza aktuálna. Nový dátový balík (`data/tuke_cooperation.json`) sa do databázy dostane len týmto príkazom, nasadenie ho samo neimportuje. Nový balík treba zároveň nasadiť s API, lebo API z neho servíruje zemeguľu, keď databáza neodpovedá. Databáza vestibulu má balík vlastný: rovnaké príkazy s `--venue vestibul` (pozri nižšie).

### Vestibul: druhá databáza

Po plese ostane stena natrvalo vo vestibule a dáta plesu musia ostať oddelené. Preto má vestibul **vlastnú databázu** a vlastné adresy: web `https://srdcom.tuke.sk/vestibul` (formulár `/vestibul/zapoj-sa`, administrácia `/vestibul/admin`, na prehrávacom PC `/vestibul?k=KÓD`), API `https://api.srdcom.tuke.sk/app.js?/api/vestibul/…`. Ples ostáva na pôvodných adresách. Obe bežia naraz z toho istého nasadenia: API podľa adresy použije jednu alebo druhú databázu a nikdy nečíta ani nezapisuje do tej druhej. Kým databáza vestibulu nie je nastavená, `/vestibul` ukazuje spoluprácu z dátového balíka a svetlá nezbiera.

1. Druhá databáza na tom istom serveri (Plesk → *Databases* → *Add Database*, alebo cez správcov TUKE): collation `SQL_Latin1_General_CP1_CI_AI`, login s rolami `db_ddladmin`, `db_datareader`, `db_datawriter` (môže to byť ten istý login ako pri plese).
2. Do `App_Data\.env` na `api.srdcom.tuke.sk` pridaj `MSSQL_VESTIBUL_DATABASE=<názov>` (a `MSSQL_VESTIBUL_USER` + `MSSQL_VESTIBUL_PASSWORD`, ak má vlastný login). Odporúčané je aj `SESSION_SECRET`. API sa reštartuje samo.
3. Ten istý riadok (riadky) pridaj do `.env.tuke` na vývojovom počítači a spusti (zo siete TUKE alebo cez VPN TUKE):

   ```bash
   npm run db:migrate -- --env .env.tuke --venue vestibul
   ```

   ```bash
   npm run db:seed -- --env .env.tuke --venue vestibul
   ```

4. Over https://api.srdcom.tuke.sk/app.js?/api/vestibul/health: `"database":"up"` a v `databases` oba stavy `up`. Potom https://srdcom.tuke.sk/vestibul a prihlásenie na https://srdcom.tuke.sk/vestibul/admin (to isté heslo ako pri plese).

### Prvé nasadenie

Build na vývojovom počítači:

```bash
npm run build:tuke
```

Vznikne `deploy/srdcom-web.zip` a `deploy/srdcom-api.zip` (a tie isté súbory rozbalené v `deploy/web` a `deploy/api`). Súbor `build.txt` v oboch ukazuje commit.

**api.srdcom.tuke.sk**

1. Plesk → *Websites & Domains* → `api.srdcom.tuke.sk` → **Node.js**: *Application Root* = *Document Root* = koreňový priečinok stránky (na Windows musia byť rovnaké), *Application Startup File* = `app.js`, *Application Mode* = production. **Enable Node.js**. Netreba *NPM install* ani *Auto-configure*, `api.mjs` obsahuje všetky knižnice. Verziu Node.js vyberá správca pre celý server, 20. 10. 2026 to bola 18.20.6 a API je na ňu prispôsobené.
2. *File Manager* → koreňový priečinok stránky: zmaž predvolený `index.html` od Plesku (`web.config` nechaj tak). **Upload** `srdcom-api.zip` → pravý klik → **Extract Files** (pridá aj súbory do existujúceho priečinka `App_Data`).
3. V `App_Data` skopíruj `.env.example` na **`.env`** a vyplň hodnoty (databáza a login z Plesku, heslo k databáze, `ADMIN_PASSWORD`).
4. Over https://api.srdcom.tuke.sk/app.js?/api/health: `"database":"up"` a `"commit"` podľa `build.txt`.

**srdcom.tuke.sk**

1. Node.js na tejto stránke **nezapínaj**, je statická.
2. *File Manager* → koreňový priečinok (`httpdocs`): zmaž predvolené súbory Plesku okrem `web.config`, **Upload** `srdcom-web.zip` → **Extract Files**.
3. Neznáme adresy (preklep, `srdcom.tuke.sk/blabla`) majú namiesto chybovej stránky Plesku ukázať naš teaser s indíciou: Plesk → *Websites & Domains* → `srdcom.tuke.sk` → **Virtual Directories** → záložka **Error Documents** → **404** (zoznam môže mať viac strán) → *Type* **URL**, *Location* `/index.html` (ak Plesk chce celú adresu, `https://srdcom.tuke.sk/index.html`) → **OK**. Musí byť zapnuté *Hosting Settings* → **Custom error documents**. Ak to Plesk nedovolí, požiadaj správcov TUKE o rovnaké nastavenie. `web.config` sa ručne nemení.
4. Over https://srdcom.tuke.sk, https://srdcom.tuke.sk/mapa, https://srdcom.tuke.sk/blabla a prihlásenie na https://srdcom.tuke.sk/admin.

### Ďalšie nasadenia

Ak sa zmenila schéma alebo dátový balík, najprv spusti migrácie a seed s `--env .env.tuke`. Potom z commitnutého stavu:

```bash
npm run build:tuke
```

```bash
npm run deploy:tuke
```

```bash
npm run deploy:tuke -- --go
```

Druhý príkaz sa len pozrie: čo beží na serveri, či sedia účty a priečinky a koľko súborov sa líši. Tretí nahráva, cez WinSCP a šifrované FTP; treba sieť TUKE alebo VPN.

- **API** sa nahrá vedľa bežiacej verzie a `api.mjs` sa potom vymení dvoma premenovaniami. Predošlá verzia ostane ako `api.mjs.old`. Keď nové API do minúty neodpovie, skript vráti starú verziu sám; ručne `npm run deploy:tuke -- --back`.
- **Web**: nahrajú sa len súbory, ktoré sa líšia od servera, stránky až po súboroch, ktoré načítavajú. Nakoniec sa celý web porovná s buildom.
- `web.config` a `App_Data\.env` skript nemení, z FTP nič nesťahuje a okrem vlastných `api.mjs.old` a `api.mjs.new` nič nemaže. Staré súbory v `assets/` na webe ostanú, nevadia.

**Účty (raz na každom počítači).** Nainštaluj WinSCP. V Plesku treba dva FTP účty s čítaním aj zápisom: jeden s priečinkom webu (`httpdocs`), druhý s priečinkom API (`api.srdcom.tuke.sk`). Do textového súboru mimo repozitára napíš adresu servera a pod ňu riadky `meno_FE heslo` (web) a `meno_BE heslo` (API). Potom:

```bash
npm run deploy:tuke -- --accounts "C:\cesta\ucty.txt"
```

Skript oba účty vyskúša a uloží do `.data/winscp-tuke.ini` (v gite nie je). WinSCP heslá v ňom len zakryje, nezašifruje: kto má prístup k počítaču, vie ich získať.

**Bez WinSCP**: v Plesku nahraj a rozbaľ `deploy/srdcom-web.zip` a `deploy/srdcom-api.zip` do tých istých priečinkov (súbory sa prepíšu, `App_Data\.env` aj `web.config` ostanú).

Nové API sa spustí samo pri prvej požiadavke, lebo iisnode sleduje `app.js`, `api.mjs`, `iisnode.yml` a `App_Data\.env`. Web posiela `Cache-Control: no-cache` (Plesk → srdcom.tuke.sk → *IIS Settings* → *Additional headers*, od 20. 12. 2026), takže prehliadače sa pri každom načítaní pýtajú na novú verziu a nahratý web platí hneď; bez tejto hlavičky si prehliadač stránku nechá aj deň.

### Spôsob nasadenia

| | WinSCP (`deploy:tuke`) | Ručne (zip cez Plesk) | GitHub Actions + FTPS | Plesk Git |
|---|---|---|---|---|
| Kde sa robí build | vývojový počítač | vývojový počítač | GitHub runner | server TUKE (deployment actions) |
| Čo treba | WinSCP, dva FTP účty z Plesku, sieť alebo VPN TUKE | prihlásenie do Plesku, sieť alebo VPN TUKE | FTP účet v Plesku ako GitHub secret a port 21 otvorený zvonku (dnes nie je) | Git a deployment actions povolené v Plesku; na serveri `npm ci` s dev balíkmi a prístupom na registry.npmjs.org |
| Riziká | heslá k FTP uložené na vývojovom počítači | ručné kroky | heslo k FTP v GitHube (verejný repozitár, secrets sú však skryté) | build (vite, esbuild) na produkčnom serveri, celý repozitár na serveri, ťažké ladenie bez prístupu k shellu |

Odporúčanie: **WinSCP z vývojového počítača**, zip cez Plesk ako záloha. Build sa robí lokálne a overí sa ešte pred nahratím. GitHub Actions by vyžadovali FTP otvorené zvonku. Plesk Git sa nehodí, lebo by build bežal na produkčnom serveri.

### Riešenie problémov

- **HTTP 404 na `/api/...`**: `web.config` od Plesku nemá pravidlo, ktoré posiela `/api/...` na `app.js`. Preto web volá API cez `/app.js?/api/...` (IIS posiela štartovací súbor na iisnode sám, cesta ide v query stringu). Ak 404 vracia aj `/app.js?/api/health`, Node.js na stránke nie je zapnutý.
- **HTTP 404 na `/app.js/api/...` aj na `/build.txt`** (tak to bolo od decembra 2026, web hlásil „Server je nedostupný“ a v konzole CORS): Plesk od 18.0.81 Update 5 pri Node.js stránke odmieta každú adresu, ktorá zodpovedá súboru v jej priečinku, okrem presne `/app.js`. Web volá `/app.js?/api/...`; starý build webu s `/app.js/api` treba nahradiť novým.
- **HTTP 500 na `/app.js?...`**: Node sa nespustil. Log je v `App_Data\iisnode` (File Manager). Najčastejšie príčiny sú verzia Node.js staršia ako 18.17 alebo chyba v `App_Data\.env`.
- **CORS chyba v prehliadači**: `WEB_ORIGIN` sa musí presne zhodovať s adresou webu (`https://srdcom.tuke.sk`, bez lomky na konci).
- **`"database":"down"`** alebo **`"not_configured"`**: zlé údaje v `App_Data\.env`, súbor chýba, alebo firewall databázy. Stena aj tak beží z pribaleného dátového balíka.
- **Notifikácie nechodia**: `/app.js?/api/health` musí mať v `notifications` hodnotu `true`; ak nemá, v `App_Data\.env` chýba `EMAILER_URL`, `EMAILER_ACCOUNT` alebo adresa. Ak ju má, dôvod je v logu iisnode pri `mail not sent`: `the emailer answered 400 Email Failed` znamená neznámy kód účtu alebo nedostupnú databázu emailera, `fetch failed`, že na adrese `EMAILER_URL` nikto neodpovedá. Keď log nehlási nič, mail prevzal emailer a treba hľadať v ňom. Potvrdenie hosťovi, ktoré ešte neodišlo, má v `/admin` text „čaká na odoslanie" a v logu `guest mail not sent`.
- **`deploy:tuke` hlási „Peer certificate rejected"**: FTP server má iný certifikát ako odtlačok v `tools/deploy-tuke.mjs` (certifikát Plesku, platný do 11. 2. 2024). Neprihlasuj sa, kým správcovia TUKE nepotvrdia nový odtlačok; potom ho v skripte vymeň. „Je zapnutá VPN TUKE?" znamená, že port 21 neodpovedá: mimo siete TUKE je zatvorený.
- **Fotky**: hláška „Fotka je príliš veľká" (HTTP 413) znamená fotku nad 1,2 MB po zmenšení v telefóne (nemalo by nastať). Riadok `ExperimentalWarning: buffer.File` v logu iisnode je od Node.js 18 pri čítaní fotky a nevadí. Karta Fotky hostí v `/admin` hlási chybu, kým nie je spustená migrácia `0004_photos.sql`.

### Vercel (pôvodné nasadenie, ruší sa)

Pôvodný prototyp bežal na Verceli s Postgres (Neon) na https://tuke-ples-27.vercel.app, jeho posledný stav je v tagu `pred-mssql`. Od 20. 10. 2026 je produkcia na hostingu TUKE a Vercel sa ruší: vo Verceli najprv skopíruj prípadné pripomienky z `/admin`, potom zmaž projekt `tuke-ples-27` aj jeho databázu Neon. Kým projekt existuje, `vercel.json` má vypnuté nasadzovanie z gitu, takže push nič nenasadí. Po zmazaní projektu sa `vercel.json` môže z repozitára odstrániť.
