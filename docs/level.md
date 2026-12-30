# Level und Level-Editor

| Datei | Inhalt |
| --- | --- |
| `game/catalog.ts` | Alle Elemente (`ELEMENTS`: Name, Gruppe, Aufhängung), `LevelElement`, Prüfung beim Laden |
| `game/rules.ts` | `Setting` (Regler mit Grenzen) und die Spieleinstellungen `RoomMap.rules` |
| `game/level.ts` | `buildLevel`: feste Möbel, Bretter, Spielfeld, ergänzte Stufen, Erreichbarkeit; `snap` und `placeElements` |
| `game/machines.ts` | Verhalten der Elemente (`Machines.run`), Fähigkeiten (`POWERS`), Geschosse der Gegner |
| `game/gear.ts` | Zeichnet Elemente, auf der Wand, in der Vorschau und als Symbol |
| `game/style.ts` | Look aller Spiele: Farben (`STYLE`) und Bausteine (`plate`, `neon`, `lamp`, `flame`, `smoke`) |
| `game/suggest.ts` | Der Knopf „Level erstellen“ |
| `game/hud.ts` | Verschiebbare Anzeigen: Leben, Wind, Countdown, QR-Code |

## Daten

Alles steckt in `RoomMap` und ist reines JSON, damit später auch das Handy es ändern kann: `surfaces` (mit `role` und `group`), `elements`, `field` (Umriss, Unterkanten sind Boden), `autoSteps`, `panels`, `rules`.

- Elemente hängen über `host` an Fläche, Kantennummer und Anteil. So wandern sie mit, wenn das Möbel verschoben wird.
- `LevelElement.set` speichert nur Abweichungen von den Werten in `ELEMENTS[…].set`; `Placed.set` ist vollständig. Regler, Rechtsklick-Menü und Prüfung entstehen daraus von selbst.
- `role`: `solid` und `ceiling` halten alles auf, `platform` lässt von unten durch, `step` ist eine Hilfslinie (nur im Spiel sichtbar, Schüsse gehen durch).
- Eine `line` wird zu einem 18 Pixel schmalen Umriss und danach wie jedes Möbel behandelt.
- Räume ohne `elements` sind älter; `parseMap` macht dort aus `platform` feste Möbel.

## Rechnen

- Das Spielfeld ist ein umgekehrtes Möbel (`Solid.field`): fest ist außen.
- Boden (`Platform.floor`) ist die Unterkante des Spielfelds und jedes flache Möbel darauf. Dort starten Figuren und Erreichbarkeit, Sterne liegen woanders.
- Oberkanten übernimmt die Standprüfung in `Arena.movePlayer`, alle anderen Kanten `Arena.collide`.
- `hop` prüft einen Sprung samt Hindernissen. Darauf bauen Erreichbarkeit, ergänzte Stufen und der Weg des Computergegners.
- `addHelpers` läuft erst grob, dann nur bei Bedarf fein. `rooms` erkennt, was für die Figurengröße abgetrennt ist (`lost.sealed`), dort hilft keine Stufe. Den Haken `autoSteps` ändert nur der Nutzer selbst, außer bei „Alles leeren“.
- `level.lost` ist alles Unerreichbare. Aufzug, Trampolin, Geysir und Windkanal zählen dabei als Weg nach oben (`boosts`).
- Wandsprung: `collide` merkt sich `p.wall`; dieselbe Seite zählt erst nach der Gegenseite oder dem Boden wieder. `shafts` rechnet ihn in `lost` ein. Ergänzte Stufen und der Computergegner kennen ihn nicht.
- In der Panzerschlacht spielen Elemente nicht mit (`withMachines = false`).

## Neues Element

1. Eintrag in `ELEMENTS` samt Farbe und Einstellungen, 2. Fall in `Machines.run`, 3. Fall in `drawMachine`, 4. bei zerstörbaren Einstellung `hp` und `SIZE`, 5. Test in `test/level.test.ts`. Auswahl und Level-Knopf nehmen es von selbst auf.
