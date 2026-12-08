# Tråkk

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
| `PRODUCT.md`, `DESIGN.md` | Produktbeskrivelse og designsystemet (tokens, typografi, komponenter) |

## Tester

```sh
cd tester
npm install                       # playwright-core og @garmin/fitsdk
node --test kjerne.test.mjs       # plan, bibliotek, FTMS-tolking, FIT (dekodes med Garmins FIT SDK)
node e2e.mjs                      # hele flyten i Chrome med en etterlignet JetBlack-trener
node tv.mjs                       # skjermbilder av økt-skjermen i 1080p, 720p og 16:10
node server.mjs 8080              # kjør appen lokalt på http://localhost:8080/
node live.mjs                     # røyktest mot den publiserte sida
```

Ende-til-ende-testen bruker installert Chrome (`channel: 'chrome'`) og en Web Bluetooth-mock
(`tester/ble-mock.js`) som svarer som en FTMS-trener med pulsbro.

## Publisere en ny versjon

```sh
git add -A && git commit -m "…"
git push
git subtree push --prefix app origin gh-pages   # GitHub Pages oppdateres etter et minutt
```

Øk `CACHE` i `app/sw.js` når du vil at alle skal få den nye versjonen med en gang.

## Senere

intervals.icu (planen inn, dagens økt ut, opplasting, historikk), Garmin-restitusjonsdata via intervals.icu,
og eventuelt AI i tillegg til regelmotoren.

## Lisenser

Saira (SIL Open Font License, `app/fonts/OFL.txt`), three.js r170 (MIT, `app/vendor/LICENSE-three.txt`),
Phosphor Icons 2.1.1 (MIT).
