# Tråkk

![Rytter i O Korshaug-drakt på en fjordvei i blåtimen](app/bilder/hero.webp)

Treningsapp for innendørssykling som erstatter Zwift og TrainerRoad. Nettapp i Chrome på Macen,
speilet til TV-en med AirPlay eller HDMI. Ingenting å installere.

**Åpne appen:** https://korshaug.github.io/trakk/

## Hva den gjør

- **Kobler til treneren direkte** med Web Bluetooth (FTMS: tjeneste `0x1826`, Indoor Bike Data `0x2AD2`,
  Control Point `0x2AD9`). Pulsen kommer først via broen i treneren (`0x180D`/`0x2A37`); kommer den ikke,
  kobles pulsbeltet direkte. Mister appen kontakten, kobler den til igjen og sender ERG-målet på nytt.
- **Kjører strukturerte økter i ERG**: wattmålet for hvert intervall settes automatisk, ramper oppdateres
  jevnlig, og fri tråkking og spurter bruker simuleringsmodus.
- **TV-skjerm** med watt, intervalltid, puls, kadens, tid og neste intervall i store tall, øktprofil med
  live effektspor, nedtellingspip og meldinger. Valgfri landskapsvisning (fjordvei i three.js) med L.
- **Kontroller**: mellomrom = pause/fortsett, ← → = forrige/neste intervall, ↑ ↓ = intensitet ±1 %,
  L = landskap, F = fullskjerm. Automatisk pause når du slutter å tråkke.
- **Landskapsvisning** med rytteren din sett skrått bakfra: drakten har sonestripe og O Korshaug-logoen
  på ryggen, beina tråkker i takt med kadensen og hjulene ruller i farten fra treneren, langs en fjordvei
  med granskog, bjørk, naust, hus med lys i vinduene, refleksstolper og autovern.
- **.fit-fil etter hver økt** (Garmin FIT 2.0, sykling/innendørs, runder per intervall, pauser som
  timer-hendelser). Velg en mappe én gang; filene og en sikkerhetskopi lagres der automatisk.
- **Importerer .zwo** (Warmup, Cooldown, Ramp, SteadyState, IntervalsT, FreeRide, MaxEffort, tekstmeldinger)
  og eksporterer økter som .zwo.
- **Ramptest** med forslag til ny FTP (75 % av beste minutt), og FTP kan skrives inn manuelt.
- **Treningsplan fra en regelmotor** (ingen AI): spørsmål om mål, måldato, timer, dager, erfaring, FTP,
  annen trening og hva som gjør en økt gøy eller kjedelig. Gir periodeplan med formtopp, ukeplaner og
  ERG-økter, hver med kort forklaring og kilde. Fordelingen velges ut fra mål og timer: polarisert,
  pyramide eller terskel/sweetspot når tiden er knapp.
- **Progresjon** per energisystem (nivå 1–10) som justeres etter tilbakemeldingen etter hver økt, og
  gøy-score som påvirker hvilke økter planen velger.
- **Stagnasjonshjelper** som ser etter tegn i historikken og stiller spørsmål om søvn, stress, mat,
  sykdom og variasjon, med tiltak og kilder.
- **Dynamisk plan** (0.2): de neste øktene flyttes, lettes eller byttes ut fra dagsformen fra Garmin,
  «Hvordan føltes økta?», annen trening og dager du er borte. Hver endring står med grunn og kilde, og kan angres.
- **Ruter i SIM-modus** (0.2): fire oppdiktede ruter med høydeprofil. Treneren får stigningen (FTMS `0x11`,
  valgfri stigningsfølelse 25–100 %), farten regnes fra watt, vekt og luftmotstand. Stigningstider, rekorder,
  spøkelse fra beste tur, og høyde og stigning i .fit-fila.
- **Effektkurve og FTP-funn** (0.2): beste snitt fra 5 s til 60 min, kritisk effekt og W′, og forslag om
  høyere FTP fra beste 20 eller 8 minutter i vanlige økter (aldri nedover, aldri fra ramptest).
- **Formprognose** (0.2): fitness, tretthet og form tre uker fram fra planen og den faste andre treningen.
- **Merker, XP, trinn, ukemål og rekke** (0.2), regnet fra historikken.
- **Etter økta** (0.3): TV-en spør «Hvordan føltes økta?» (tast 1–5) mens du sitter på sykkelen. Svaret lagres
  med økta og styrer planen. Treneren slipper ERG, og du kan sykle videre (V) eller lagre (Enter). Uten svar
  lagres økta av seg selv etter 30 sekunder.
- **Treff per drag** (0.3): hvert drag får et merke på øktprofilen med prosent av målet, og «På mål» øverst
  teller dragene med minst 95 %. De første 8 sekundene teller ikke, mens ERG-treneren svinger seg inn.
- **Tid i soner** (0.3): planlagt fordeling på hver økt i biblioteket og faktisk fordeling etter økta.

## Forskningsgrunnlaget

Kildene ligger i `app/js/plan/sources.js`, med DOI-lenker som er sjekket mot Crossref. Appen sier fra når
et valg hviler på praksis og ikke på studier (for eksempel 3:1-rytmen og 75 %-regelen i ramptesten).

## Data og personvern

Alt lagres lokalt i Chrome på Macen (IndexedDB) og i mappa du velger. Ingenting sendes til noen server.
Eksporter en sikkerhetskopi under Innstillinger før du bytter maskin.

## Utstyr og oppsett

- Chrome på Mac. Safari og Apple TV støtter ikke Web Bluetooth.
- Lukk Zwift og Zwift Companion før du kobler til, så de ikke holder på treneren.
- Vil du slippe enhetsvelgeren hver gang: slå på
  `chrome://flags/#enable-web-bluetooth-new-permissions-backend`.
- Mappetilgang: velg «Tillat ved hvert besøk» når Chrome spør.

## Mapper

| Mappe | Innhold |
|---|---|
| `app/` | Selve appen (publiseres til grenen `gh-pages`, som GitHub Pages viser) |
| `app/js/ble/` | FTMS, puls og simulert trener |
| `app/js/fit/` | FIT-koding |
| `app/js/workout/` | Øktmodell, .zwo, avspilling og ramptest |
| `app/js/plan/` | Regelmotor, øktbibliotek, progresjon, stagnasjon og kilder |
| `app/js/ui/` | Sider, grafer, ikoner og landskapet |
| `tester/` | Enhetstester og ende-til-ende-tester |
| `blender/` | 3D-modellene: `bygg_modeller.py` lager rytter, sykkel og landskap og eksporterer `app/modeller/fjord.glb`; `hero.py` setter opp heltebildet; `.blend`-filene er kildene |
| `PRODUCT.md`, `DESIGN.md` | Produktbeskrivelse og designsystemet (tokens, typografi, komponenter) |

## Tester

```sh
cd tester
npm install                       # playwright-core og @garmin/fitsdk
node --test kjerne.test.mjs       # plan, bibliotek, FTMS-tolking, FIT (dekodes med Garmins FIT SDK)
node e2e.mjs                      # hele flyten i Chrome med en etterlignet JetBlack-trener
node tv.mjs                       # skjermbilder av økt-skjermen i 1080p, 720p og 16:10
node garmin.mjs                   # intervals.icu-koblingen mot en etterlignet API
node dynamisk.mjs                 # planen som tilpasser seg dagsform, tilbakemelding og bortedager
node rute.mjs                     # ruter i SIM-modus: stigning til treneren, rekorder, spøkelse, .fit med høyde
node slutt.mjs                    # slutten av økta: treffmerker, svar fra sykkelen, sykle videre, tid i soner
node visuell.mjs                  # skjermbilder av alle sidene i 1440 og 390 px med realistiske data
node server.mjs 8080              # kjør appen lokalt på http://localhost:8080/
node live.mjs                     # røyktest mot den publiserte sida
```

Ende-til-ende-testen bruker installert Chrome (`channel: 'chrome'`) og en Web Bluetooth-mock
(`tester/ble-mock.js`) som svarer som en FTMS-trener med pulsbro.

## 3D og bilder

```sh
# modellene (Blender 5.x, uten vindu)
blender --background --python blender/bygg_modeller.py -- 
# heltebildet: åpne blender/trakk-hero.blend og gjengi, eller kjør hero.py etter bygg_modeller.py
# etterbehandling i PhotoCraft (oppskarping, S-kurve, livlighet) og eksport:
photocraft-cli run blender/render/hero.png --cmd filter.sharpen.unsharpMask --params '{"amount":40,"radius":0.8,"threshold":2}' --cmd image.adjustments.curves --params '{"points":[[0,4],[64,57],[128,133],[192,209],[255,253]]}' --cmd image.adjustments.vibrance --params '{"vibrance":14}' --out blender/render/hero-graded.png
photocraft-cli run blender/render/hero-graded.png --cmd image.imageSize --params '{"width":1600,"height":900}' --out app/bilder/hero.webp --quality 80
```

Logoen på drakten er bygget som geometri fra `O Korshaug/logo/svg/logo.svg` (årringene) og fonten som ligger i
den samme fila (Geist SemiBold, `blender/geist-logo.ttf`).

## Endringer

**0.3** (9. desember 2026), etter samarbeidet mellom Zwift og TrainerRoad
- «Hvordan føltes økta?» på TV-en når økta er ferdig, med fri tråkking etterpå og lagring med nedtelling.
- Treffmerke per drag på øktprofilen og «På mål»-teller. Samme treff i intervalltabellen og «Treff på målet».
- Tid i soner i øktdetaljen og i oppsummeringen. Gøy-score kan gis etter svaret fra sykkelen.
- Planen viser «Hvordan føltes den?» på gjennomførte økter uten svar.
- «Mål fri» uten W-enhet, og Enter og mellomrom treffer ikke lenger knappen bak økt-skjermen.

**0.2** (9. desember 2026)
- Planen tilpasser seg: dagsform fra Garmin, «Hvordan føltes økta?» (opplevelse, anstrengelse 0–10, gøy),
  annen trening og bortedager. Endringene vises med grunn og kilde på I dag og i planen.
- Ruter i SIM-modus med stigninger, rekorder, spøkelse og høydeprofil på TV-skjermen.
- Effektkurve, kritisk effekt, FTP-funn, formprognose og nivåer per energisystem på Form.
- Merker, XP, trinn, ukemål og rekke på I dag, i Historikk og etter økta.
- Designløft: «Denne uka» samlet i ett panel, uka som liste på mobil, historikk med månedsoverskrifter,
  ingen sidelengs rulling på smale skjermer.

**0.1** (8. desember 2026): ERG-økter, TV-skjerm, .fit, .zwo, ramptest, regelmotorplan med kilder,
landskapsvisning, Garmin via intervals.icu.

## Publisere en ny versjon

```sh
git add -A && git commit -m "…"
git push
git subtree push --prefix app origin gh-pages   # GitHub Pages oppdateres etter et minutt
```

Øk `CACHE` i `app/sw.js` og `VERSJON` i `app/js/app.js` når du lager en ny versjon.

## Senere

Planen ut til intervals.icu (og videre til Garmin-klokka), flere og lengre ruter, gruppeøkter,
og eventuelt AI i tillegg til regelmotoren.

## Lisenser

Saira (SIL Open Font License, `app/fonts/OFL.txt`), three.js r170 med GLTFLoader (MIT, `app/vendor/LICENSE-three.txt`),
Phosphor Icons 2.1.1 (MIT), Geist (SIL Open Font License, i logoen).
