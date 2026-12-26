# Show-Modus

| Datei | Inhalt |
| --- | --- |
| `editor.ts` | Bedienfenster: eine große Funktion `startEditor` mit Werkzeugen, Liste, Reglern, Rückgängig, Spielfeld rechts |
| `output.ts` | Beamerfenster: Vollbild, Bildschirm wach halten, Zeichenschleife, startet `GameSession` |
| `link.ts` | Nachrichten zwischen beiden Fenstern (`Frame`, `ToOutput`, `ToEditor`) |
| `effects.ts` | Alle Animationen (`EFFECTS`) und Stimmungen (`MOODS`) |
| `renderer.ts` | WebGL2, baut je Animation einen Shader um deren `glsl`-Rumpf |
| `model.ts` | `Surface`, `RoomMap`, `parseMap`, `shapeOf` (Umriss und Entzerrung) |
| `geometry.ts` | Homographie, Punkt in Fläche, Umrahmung |
| `guide.ts` | Umriss und Griffe, gleich in Vorschau und auf der Wand |
| `store.ts` | Räume in `localStorage['project-mapping']` |

## Neue Animation

Eintrag in `EFFECTS` mit `id`, `name`, `colors` und `glsl`. Das `glsl` ist der Rumpf von `vec3 fx()`, die verfügbaren Größen stehen am Interface `Effect`, die Hilfen `hash`, `hash2`, `noise`, `fbm`, `rot` in `renderer.ts`. Auswahl, Vorschaubild und Vorwärmen kommen von selbst. Schwarz heißt kein Licht, also dunkle Hintergründe lassen. Alles in `q` und `d` rechnen, dann passt es auf jede Flächengröße.

## Wissenswert

- `ellipse` und `quad` sind perspektivisch entzerrt. `polygon` nutzt nur seine Umrahmung, ein nach innen gewölbtes Viereck ebenso.
- Hilfslinien (`role: 'step'`) leuchten nie, `glows` filtert sie heraus.
- Höchstens 32 Punkte je Umriss (`MAX_POINTS`), sonst passt es nicht in den Shader.
- Neue Felder an `Surface` brauchen in `parseMap` einen Ersatzwert, sonst gehen gespeicherte Räume kaputt.
- Beide Fenster benutzen `clock()`, deshalb zeigen Vorschau und Wand dasselbe Bild.
- Als lokale Datei hat die Seite keine Herkunft, dort prüft `link.ts` nur den Absender.
- Das Beamerbild ist auf 1080 Zeilen begrenzt.
