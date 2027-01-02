# Testen und veröffentlichen

| Befehl | Prüft | Dauer |
| --- | --- | --- |
| `npm test` | Rechnen, Regeln, Protokoll (`core`, `game`, `level`, `bash`, `map`, `scan` und `show.test.ts`) | unter 1 s |
| `npm run build` | Typen und die fertige Datei | wenige Sekunden |
| `npm run e2e` | Browser mit simulierten Handys, vorher bauen | etwa 200 s |
| `npm run e2e -- krieg` | nur einen Ablauf | 5 bis 20 s |

Abläufe in `test/e2e/run.mjs`: `controller` (alle drei Controller, mehrere Finger, quer und gedreht), `klettern` (Beitritt, volles Spiel, Neuladen), `editor` (Level-Editor samt Ziehen und Runde), `elemente` (alle Elemente auf einem Bild), `menue` (Name, Vollbild, Pause, Statistik, zweiter Tab), `figuren` (Figur wählen, wechseln, am Namen wiedererkennen), `statistik` (Runde bis zum Ende zählt), `welle` (Laden, Falle, Kampf mit zwei Handys), `tastatur` (Welle ohne Handy), `schwarm` (misst eine volle Welle, allein laufen lassen), `krieg` (Tastatur gegen Computer), `panzer` (Zugwechsel), `abriss` (Schlag, Haken, Ergebnis gegen den Computer), `getuemmel` (Rechenzeit im Kampf zu viert), `scan` (Handy-Scan mit nachgebauter Kamera), `animationen` (jede Animation auf einem Bild, meldet kaputte Shader), `bedienung` (Bilder vom Bedienfenster; im Spiel darf dort keine Daueranimation laufen), `show` (Ebenen, Medien, Programm, Musik, Neuanpassen), `mapping` (Malen, Zoom, Formen, Rechtsklick, Löcher, Fächer), `tempo` (misst Rechenzeit und Zeichenbefehle je Bild in einem vollen Level, allein laufen lassen; vor und nach Änderungen am Zeichnen vergleichen). Aufbau und Hilfen für Handys stehen in `setup.mjs`. Webseite und Vermittler startet der Test selbst. Bilder liegen in `/tmp/project-mapping-shots`, änderbar mit `SHOTS`.

Playwright ist absichtlich keine Abhängigkeit und muss auf dem Rechner vorhanden sein. Die GitHub-Prüfung führt nur `npm test` und den Bau aus, also `e2e` vor dem Push selbst starten.

## Veröffentlichen

Push auf `main` → `.github/workflows/pages.yml` prüft, baut und stellt auf GitHub Pages. Bau und Veröffentlichung sind getrennte Jobs, damit sich die Veröffentlichung allein wiederholen lässt.

## Nicht simulierbar

Echte Handys im WLAN, die Handykamera vor dem echten Beamer (Belichtung, Flimmern, Schärfe), Sensoren am iPhone, der Laptop-Ton (Bildschirmfreigabe) und echte Musik, der öffentliche PeerJS-Dienst und die Verzögerung am Beamer. Das nach Änderungen daran ausdrücklich als ungetestet melden.
