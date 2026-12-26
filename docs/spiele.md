# Spiele

| Datei | Inhalt |
| --- | --- |
| `game/session.ts` | Laufendes Spiel im Beamerfenster: verbindet Handys, Spiel, Tastatur, Partikel, Texte ans Handy, Zeichnen |
| `game/arena.ts` | Grundklasse `Arena<P>`: Beitritt, Laufen, Springen, Plattformen, Portale, Lava, Rundenablauf |
| `game/level.ts` | Macht aus Flächen ein Level und ergänzt Stufen, bis alles erreichbar ist |
| `game/climb.ts` | Regalklettern: fünf Sterne gewinnen |
| `game/brawl.ts` | Möbelkrieg: 3 Leben, je 100 Energie, 6 Waffen (`WEAPONS`), Kisten, Computergegner |
| `game/tanks.ts` | Panzerschlacht: reihum, 4 Leben, 4 Geschosse (`SHELLS`), Wind, 30 Sekunden je Zug |
| `game/draw.ts` | Zeichnet alles auf ein 2D-Canvas über den Animationen |

## Ablauf

`lobby` (aufwärmen) → `countdown` → `play` → `won` → `lobby`. `update` rechnet in festen kleinen Schritten, damit Sprünge bei jeder Bildrate gleich sind. Spiele melden Ereignisse über `emit`, `GameSession.react` macht daraus Partikel und Vibration.

## Rollen der Flächen

`platform` (Oberkanten tragen, von unten springt man hindurch), `portal`, `lava`, `deco`. Kreise sind von sich aus Portale. Ergänzte Stufen haben `helper: true`. Wo Figuren etwas treffen oder festhalten (Enterhaken), gehen echte Möbel vor.

## Neues Spiel

1. Klasse von `Arena` ableiten: `id`, `create`, `prepare`, `tick`, `burn`, nach Bedarf `fire`, `pressed`, `steering`, `carried`, `reset`.
2. In `session.ts`: `GameId`, `create`, `progress`, `tellPhones` (Beschriftung am Handy) und `draw`.
3. In `editor.ts` in `GAMES` eintragen, Zeichnen in `draw.ts`.
4. Regeln in `test/game.test.ts` prüfen (`random` lässt sich festlegen), Ablauf in `test/e2e/run.mjs`.

## Wissenswert

- Sprünge und Schüsse sind Zähler, nur eine Erhöhung löst aus (`Arena.input`). Der erste Wert nach dem Beitritt zählt nicht.
- `Controls.dir` (Controller 2 und 3) geht vor `aim` (Controller 1). `moveLook` in `brawl.ts` glättet nur die neuen Controller.
- Größen und Geschwindigkeiten mit `size` malnehmen, die Figurengröße ist einstellbar.
- Allein spielt nur Möbelkrieg und Panzerschlacht gegen den Computer (`withBot`).
- Im Spiel laufen die Animationen mit 40 Prozent Helligkeit, damit Figuren auffallen.
