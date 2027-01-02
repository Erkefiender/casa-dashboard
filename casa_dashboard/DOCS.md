# Casa dashboard

Wanddashboard voor de iPad, met Homey als basis. Een klein servertje in huis praat met Homey; de iPad toont alleen de schermen.

## Installeren op Home Assistant (Raspberry Pi)

Werkt met Home Assistant OS op een 64-bits systeem. Kijk bij Instellingen > Systeem > Reparaties > menu > Systeeminformatie: bij installatietype hoort "Home Assistant OS" te staan en bij architectuur "aarch64". Maak eerst een back-up.

1. Maak een Homey-sleutel: my.homey.app > Instellingen > API-sleutels. Geef rechten om apparaten te bekijken en te bedienen, flows volledig (nodig om Sonos-favorieten te starten), en variabelen (logica), inzichten, locatie (voor het weer), apps (voor de diagnose) en systeem te bekijken. Je ziet de sleutel maar een keer.
2. Installeer in Home Assistant bij Instellingen > Apps de app "Samba share", kies een gebruikersnaam en wachtwoord en start hem.
3. Open op je computer de netwerkmap: Mac: Finder, Cmd+K, `smb://homeassistant.local`. Windows: `\\homeassistant.local` in de Verkenner.
4. Zet in de map `share` een map `casa-dashboard` met daarin `huis.json` en, als je die gebruikt, `moestuinplan.json`. Voorbeelden staan in de map `voorbeeld`.
5. Ga naar Instellingen > Apps > App store > menu rechtsboven > Repositories en voeg het adres van dit GitHub-project toe. Installeer daarna Casa dashboard. Dat duurt meestal een minuutje.
6. Vul bij Configuratie alles in en sla op. Start de app.
7. Bekijk het tabblad Logboek. Daar staat eerst een controle van je apparaten, flows, gordijnen, weer en camera's. Die leest alleen.
8. Open op de iPad in Safari `http://homeassistant.local:8787` en typ je koppelsleutel. Daarna: Deel > Zet op beginscherm. Vraagt het icoon opnieuw om de sleutel, typ hem dan daar nog een keer.

Geef Homey en de Raspberry Pi in je router een vast IP-adres.

## Op je telefoon

Verbind je telefoon met de wifi thuis, open in Safari `http://homeassistant.local:8787` en typ de koppelsleutel. Daarna: Deel > Zet op beginscherm. Op een klein scherm verschijnt vanzelf de telefoonindeling. Dit werkt alleen in je thuisnetwerk. Zet poort 8787 niet open naar het internet.

## Zonder Home Assistant

Zet `huis.json` in een map `huis`, kopieer `.env.example` naar `.env`, vul alles in en start met `docker compose up -d --build`, of met Node.js 22: `npm ci`, `npm run check`, `npm start`.

## Huisgegevens

Dit programma bevat geen gegevens over een echt huis. Alles daarover staat in `share/casa-dashboard` op je eigen toestel:

- `huis.json`: kamers, apparaten en flows. Alleen wat daarin staat, kan de iPad bedienen. In teksten zoals `"AQI {measure_aqi}"` vult het dashboard de waarde uit Homey in. `private: true` houdt een camera weg van de pagina Veiligheid, `alert: true` geeft een melding als die deur open blijft staan. De deurbelcamera heeft altijd `id` "bel".
- `moestuinplan.json`: de planning. Zonder dit bestand verdwijnt het tabblad Moestuin.
- `moestuin-vinkjes.json`: maakt het dashboard zelf, met je vinkjes en eigen taken.

Na een wijziging herstart je de app. Andere apps met toegang tot `share` kunnen deze bestanden lezen; er staan geen sleutels of codes in.

## Eerste test in huis

- Gordijnen: klopt de tekening met de echte stand? Zo niet, zet bij dat gordijn `zeroIsOpen` op `true` in `huis.json` en herstart de app.
- Zet een lamp aan met een gewone schakelaar: het scherm hoort binnen enkele seconden te volgen.
- Alarm: test inschakelen en uitschakelen met de code terwijl iedereen thuis is.

## Muziek kiezen

De pagina Muziek toont je Sonos-favorieten, ook Spotify-lijsten. Een lijst toevoegen: open hem in de Sonos-app en kies "Toevoegen aan Sonos-favorieten". Het dashboard ververst de lijst elke 5 minuten. Starten vraagt een Homey-sleutel met het volledige recht op flows.

## Agenda uit iCloud

1. Meld je op account.apple.com aan met het Apple-account van de iPad. Kies Inloggen en beveiliging > App-specifieke wachtwoorden en maak er een met de naam "Casa". Hiervoor moet tweefactorauthenticatie aanstaan.
2. Vul in Home Assistant bij Configuratie het iCloud-adres van de iPad en dat app-wachtwoord in (zet zo nodig "Toon ongebruikte optionele opties" aan). Sla op en herstart de app.
3. In het logboek staan de gevonden agenda's. Wil je er een niet zien, zet de naam dan bij "Agenda's verbergen".

De afspraken worden alleen gelezen en elke 5 minuten vernieuwd.

## Deurbel en meldingen

De Homey-flow "Casa dashboard - Deurbel" zet de variabele "Casa deurbel" 15 seconden aan. Het dashboard volgt die variabele en toont dan het laatste beeld van de voordeur. Verwijder of hernoem ze niet.

Meldingen: was en vaatwasser klaar, diepvriesdeur (elke deur met `alert`) langer dan 2 minuten open, afval buitenzetten (vanaf 16 uur de dag ervoor) en batterijen van 15% of minder. De drempels staan in `lib/notices.js`.

## Sfeerknoppen

Zet de lampen, gordijnen en het volume zoals je ze wilt. Tik op het thuisscherm op Instellen (het potlood), kies Film, Eten of Kinderen naar bed, kies de kamers en eventueel een Sonos-favoriet, en tik op Bewaren. De knop zet daarna alles weer zo. De instellingen staan in `share/casa-dashboard/sferen.json` en blijven bij een update bewaard.

## Weer

De voorspelling komt van [Open-Meteo](https://open-meteo.com) (gratis, geen account). Het dashboard neemt de plaats uit Homey en stuurt die afgerond door, op ongeveer 10 km nauwkeurig. Er gaat verder niets over je huis mee.

## Winteranimatie

Van december tot en met februari, en op andere dagen als het sneeuwt, valt er sneeuw op het thuisscherm en het rustscherm. Een kindje maakt een sneeuwman en daarna komt een sneeuwruimer langs. Op de telefoon en op schermen waar de menubalk de volle breedte vult, zie je op het thuisscherm alleen de sneeuw. Aan- of uitzetten: tik op het weer en dan op Winteranimatie. Die keuze geldt per toestel. Staat op de iPad "Verminder beweging" aan, dan speelt de animatie niet.

## Wifi (TP-Link Deco)

Voeg je Deco's in Homey toe met de app "TP-Link Deco". Het dashboard herkent ze vanzelf en toont dan het tabblad Wifi, met per punt het signaal en de verbonden toestellen. Valt een punt langer dan 5 minuten weg, dan verschijnt een melding. Het dashboard leest alleen.

## Energieprijzen

Vul bij Configuration je prijzen in, in euro en inclusief btw, en het tabblad Energie toont onder elke waarde een geschat bedrag. Een komma of punt mag allebei, een leeg vak toont geen bedrag.

- **Stroom:** de prijs per kWh. Op een voorschotfactuur met een verbruik deel je het totaal door het aantal kWh; dan zitten netkosten, vaste kosten en capaciteitstarief erin.
- **Gas:** de prijs per m³. Staat je prijs per kWh op de factuur, doe die dan maal ongeveer 11,5.
- **Kwartierpiek:** het capaciteitstarief per kW per jaar. Het dashboard toont wat de piek van de laatste 24 uur per maand zou kosten als dat je maandpiek is, met minstens 2,5 kW. De netbeheerder rekent met het gemiddelde van je laatste 12 maandpieken.

## Diagnose

Het tabblad Diagnose kijkt met een tik alle apparaten, flows, Homey-apps, koppelingen en wifipunten na en toont wat niet werkt, wat aandacht vraagt en wat in orde is. Elke lamp op het dashboard krijgt daarbij de stand die ze al heeft, om te zien of ze de opdracht aanneemt. Flows worden niet gestart, en alarm, sloten, gordijnen, verwarming en auto's niet bediend. Een lamp kan een opdracht aannemen zonder echt te reageren; dat ziet de diagnose niet. Om ook de Homey-apps na te kijken heeft de sleutel het recht nodig om apps te bekijken.

- **Dit is normaal:** verbergt een melding. Ze komt terug als er met hetzelfde toestel iets anders aan de hand is.
- **Elke dag vanaf 10 uur** kijkt het dashboard zelf na, zonder lampentest. Een nieuwe storing wordt na 10 minuten nog eens nagekeken en dan pas gemeld.
- **Weggevallen:** telt 30 dagen lang hoe vaak een toestel minstens een minuut onbereikbaar was. Dat telt alleen zolang het dashboard draait.

Dit staat in `diagnose.json`, naast `huis.json`.

## Veiligheid

- Zet poort 8787 niet open naar het internet. Het verkeer in huis is niet versleuteld, dus gebruik geen gastnetwerk.
- De Homey-sleutel en alarmcode staan alleen op de server. Beheerders van Home Assistant kunnen ze inzien en ze zitten in de back-ups.
- Alleen apparaten en flows uit `huis.json` zijn bedienbaar. Auto's openen kan bewust niet.
- Na 5 foute alarmcodes is uitschakelen 5 minuten geblokkeerd. Je Ring-app en toetsenpaneel blijven werken.

## Bijwerken

Home Assistant meldt een nieuwe versie zelf. Laat "Auto update" uit en klik op Update als het jou past. Je huisgegevens en vinkjes blijven staan.

## Bestanden

`voorbeeld/` verzonnen huis, `lib/` Homey-koppeling, `server.js` server, `public/` schermen, `test/` tests (`npm test`).
