# Show-Modus

| Datei | Inhalt |
| --- | --- |
| `editor.ts` | Bedienfenster: eine große Funktion `startEditor` mit Werkzeugen, Liste, Reglern, Rückgängig, Spielfeld rechts |
| `desk.css`, `icons.ts` | Look des Bedienfensters und seine Symbole; Anordnung und Maße stehen in `style.css` |
| `output.ts` | Beamerfenster: Vollbild, Bildschirm wach halten, Zeichenschleife, startet `GameSession` |
| `link.ts` | Nachrichten zwischen beiden Fenstern (`Frame`, `ToOutput`, `ToEditor`) |
| `effects.ts` | Animationen (`EFFECTS`), Gruppen und Stimmungen (`MOODS`) |
| `show/animations.ts` | Der größere Teil der Animationen |
| `renderer.ts` | WebGL2: je Animation ein Shader um deren `glsl`-Rumpf, Ebenen, Texturen, Szenenwechsel |
| `show/look.ts` | Aussehen (`Look`), Ebenen (`Layer`), Kopieren und Prüfen |
| `show/panel.ts` | Rechte Seite der Show: Regler, Ebenen, Medien, Auswahl |
| `show/program.ts` | Szenen, Ablauf (`advance`) und Bild eines Programms (`picture`), ohne DOM |
| `show/timeline.ts` | Bedienung des Programms unter der Vorschau |
| `show/media.ts` | Bilder und Videos: IndexedDB, `MediaPool` |
| `show/sound.ts` | Mikrofon oder Laptop-Ton, Schlagerkennung (`Listener`) |
| `show/text.ts` | Platzhalter wie `{uhr}`, Schrift als Textur |
| `show/align.ts` | Raum neu anpassen: Marken, Abbildung, `moveMap` |
| `model.ts` | `Surface`, `RoomMap`, `parseMap`, `shapeOf` (Umriss und Entzerrung) |
| `geometry.ts` | Homographie, Punkt in Fläche, Umrahmung |
| `guide.ts` | Umriss und Griffe, gleich in Vorschau und auf der Wand |
| `store.ts` | Räume in `localStorage['project-mapping']` |

## Look des Bedienfensters

- Gleiche Formensprache wie am Handy: dunkle Tafeln, Schrift Oxanium, abgeschrägt nur die wichtigen Knöpfe. `--accent` ist in der Show türkis, im Spiel bernsteinfarben.
- Neue Knöpfe als normales `<button>` ohne eigene Farben anlegen, dann passen sie von selbst.
- Im Spiel läuft hier keine Daueranimation (`npm run e2e -- bedienung` prüft das). Der Lichtschein um die Bühne (`shine`) rechnet nur in der Show.
- `style.css` gilt auch am Handy: Regeln für Bedienfenster-Teile mit häufigen Namen (`.bar`, `.needle`) an ihren Behälter binden.

## Neue Animation

Eintrag in `show/animations.ts` mit `id`, `name`, `group`, `colors` und `glsl`. Das `glsl` ist der Rumpf von `vec3 fx()`, die verfügbaren Größen stehen am Interface `Effect`, die Hilfen `hash`, `hash2`, `noise`, `fbm`, `rot` in `renderer.ts`. Auswahl, Vorschaubild und die Reaktion auf Musik kommen von selbst. Schwarz heißt kein Licht, also dunkle Hintergründe lassen. Alles in `q` und `d` rechnen, dann passt es auf jede Flächengröße.

## Programm

- `RoomMap.program.current` ist die offene Szene. Ihre `parts` und das Aussehen der Flächen sind immer gleich: `changed()` ruft `syncProgram`, `openScene` legt eine Szene auf die Flächen.
- Beide Fenster rechnen den Ablauf mit `advance` selbst, damit die Wand weiterläuft, wenn das Bedienfenster verdeckt ist. Das Beamerfenster übernimmt `frame.play` nur bei einer Änderung.
- Ein Übergang zeichnet alte und neue Szene in zwei Texturen und mischt sie je Fläche (`MIX` in `renderer.ts`). Neue Übergänge brauchen einen Eintrag in `TRANSITIONS` und einen Zweig dort, die Reihenfolge zählt.

## Wissenswert

- Neue Punkte an `RoomMap`, die fest an der Wand liegen, gehören auch in `moveMap`.
- Medien stecken nicht in `localStorage`. Das Beamerfenster fragt mit `need` danach und bekommt den Blob vom Bedienfenster, das geht auch ohne Webserver.
- Shader werden ohne Warten übersetzt. Bis eine Animation fertig ist, bleibt die vorige stehen.

- `ellipse` und `quad` sind perspektivisch entzerrt. `polygon` nutzt nur seine Umrahmung, ein nach innen gewölbtes Viereck ebenso.
- Hilfslinien (`role: 'step'`) leuchten nie, `glows` filtert sie heraus.
- Höchstens 32 Punkte je Umriss (`MAX_POINTS`), sonst passt es nicht in den Shader.
- Neue Felder an `Surface` brauchen in `parseMap` einen Ersatzwert, sonst gehen gespeicherte Räume kaputt.
- Beide Fenster benutzen `clock()`, deshalb zeigen Vorschau und Wand dasselbe Bild.
- Als lokale Datei hat die Seite keine Herkunft, dort prüft `link.ts` nur den Absender.
- Das Beamerbild ist auf 1080 Zeilen begrenzt.
