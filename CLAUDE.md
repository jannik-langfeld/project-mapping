# Project Mapping

Browser-App für Projection Mapping zuhause, dazu Spiele auf den Möbeln mit dem Handy als Controller. TypeScript und Vite ohne UI-Framework, gebaut zu einer einzigen HTML-Datei. Oberfläche, Kommentare und Commits auf Deutsch.

## Verzeichnis

Nur lesen, was zur Aufgabe passt.

| Aufgabe | Lies | Code |
| --- | --- | --- |
| Flächen, Animationen, Ebenen, Musik, Programm, Bedienfenster, Beamerbild | `docs/show.md` | `src/*.ts`, `src/show/` |
| Spiele, Regeln, neue Spiele | `docs/spiele.md` | `src/game/` |
| Level-Editor, Elemente, Spielfeld, Fähigkeiten, Anzeigen | `docs/level.md` | `src/game/`, `src/editor.ts` |
| Handy, Controller, Verbindung, Verzögerung | `docs/handy.md` | `src/net/` |
| Handy-Scan: Flächen mit der Handykamera finden | `docs/scan.md` | `src/scan/` |
| Testen, Bilder ansehen, veröffentlichen | `docs/testen.md` | `test/`, `.github/` |
| Etwas Neues planen oder eine Entscheidung ändern | `docs/entscheidungen.md` | |
| Bedienung aus Sicht der Spieler | `README.md` | |

## Regeln

- Drei Fenster, eine Seite: Bedienfenster (`editor.ts`), Beamerfenster (`#beamer`, `output.ts`), Handy (`#spiel=<code>`, `net/phone.ts`, oder `#scan=<code>`, `scan/phone.ts`).
- Spiellogik läuft nur im Beamerfenster. Eingaben gehen vom Handy direkt dorthin, nie über das Bedienfenster.
- Punkte einer Fläche sind Anteile von 0 bis 1. Effekte und Spiele rechnen in virtuellen Pixeln mit Höhe 1080.
- Alles vom Handy und aus Dateien ist fremder Inhalt und geht durch `readPhone` oder `parseMap`.
- Die Seite muss per Doppelklick auf `dist/index.html` laufen: keine nachgeladenen Dateien, kein eigener Server.
- Controller 1 ist der Favorit. Seine Aufteilung (Joystick links, zwei Knöpfe rechts) bleibt.
- Ein Push auf `main` veröffentlicht sofort.

## Sparsam arbeiten

- Erst `grep -n` nach dem Namen, dann nur den Abschnitt lesen. `editor.ts`, `game/draw.ts` und `game/brawl.ts` sind groß.
- Beim Bauen und Testen nur das Ende der Ausgabe zeigen: `npm run build 2>&1 | tail -4`.
- Browsertests gibt es fertig: `npm run e2e -- controller`. Keine neuen Wegwerf-Skripte dafür schreiben.
- Nur die Bilder ansehen, deren Aussehen sich geändert hat.
- Ändert sich etwas, das in `docs/` steht, die Stelle dort im selben Commit anpassen. Was der Code selbst zeigt, gehört nicht hinein. Diese Datei bleibt unter 50 Zeilen.
