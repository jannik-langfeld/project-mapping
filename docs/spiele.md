# Spiele

| Datei | Inhalt |
| --- | --- |
| `game/session.ts` | Laufendes Spiel im Beamerfenster: verbindet Handys, Spiel, Tastatur, Partikel, Texte ans Handy, Zeichnen |
| `game/arena.ts` | Grundklasse `Arena<P>`: Beitritt, Laufen, Springen, Plattformen, Portale, Lava, Rundenablauf |
| `game/screens.ts` | Lobby, Punkte und Leben, Wer-ist-dran, Countdown, Pause, Sieger |
| `game/stats.ts` | Statistik je Name, im `localStorage` des Laptops |
| Level, Elemente, Anzeigen | siehe `docs/level.md` |
| `game/climb.ts` | Regalklettern: fünf Sterne gewinnen |
| `game/brawl.ts` | Möbelkrieg: 3 Leben, je 100 Energie, 6 Waffen (`WEAPONS`), Kisten, Computergegner |
| `game/tanks.ts` | Panzerschlacht: reihum, 4 Leben, 4 Geschosse (`SHELLS`), Wind, 30 Sekunden je Zug |
| `game/draw.ts` | Zeichnet alles auf ein 2D-Canvas über den Animationen |

## Ablauf

`lobby` (aufwärmen) → `countdown` → `play` → `won` → `lobby`. `update` rechnet in festen kleinen Schritten, damit Sprünge bei jeder Bildrate gleich sind. Spiele melden Ereignisse über `emit`, `GameSession.react` macht daraus Partikel und Vibration.

`Arena.pause` hält alles an, auch die Uhren. `toLobby` beendet eine Runde ohne Sieger.

Tafeln in `screens.ts` sind vorgezeichnete Bilder (`Sprite`), die nur bei neuem Inhalt entstehen. Leuchten und Schatten gehören deshalb dort hinein, je Bild bewegt sich nur wenig darüber. `draw.test.ts` prüft, dass während des Spiels nichts neu entsteht.

## Statistik

Eine Person ist ihr Name, ohne Groß- und Kleinschreibung. Gleichzeitig gleiche Namen bekommen eine Nummer, die sich das Handy merkt. `GameSession` sammelt je Runde und schreibt erst beim Sieg, abgebrochene Runden zählen nicht. Allein ohne Gegner zählen nur die Punkte. Ein Abschuss gehört dem, der in den letzten vier Sekunden zuletzt getroffen hat.

Spiele melden ihre Werte mit `Arena.mark(p, key)`. Welche zählen, wie (Summe, beste Runde, kleinster Wert) und unter welcher Überschrift, steht nur in `GAME_STATS` (`protocol.ts`). Speichern, Rangliste je Spiel, Gesamtliste und Rekorde am Handy (`net/hall.ts`) und auf der Wand (`Screens.drawHall`) entstehen daraus. Ranglistenpunkte über alle Spiele vergibt `scoreOf`: 1 fürs Mitspielen, bei Sieg 2 je menschlichem Gegner dazu, gegen den Computer 1 nur für den Sieg. Gemeinsame Spiele (`Arena.coop`) geben 1, bei Erfolg 3.

## Ruckelfrei

Ein flüssiges Spiel geht vor Aussehen. Engpass ist die Grafik, nicht die Spiellogik (unter 0,1 ms je Bild). Vorher und nachher mit `npm run e2e -- tempo` messen.

- Unbewegtes malt `paintLevel` einmal vor, Lichtschein kommt als fertiges Bild aus `glow`. Keine Verläufe, Filter oder Schatten je Bild auf großen Flächen.
- Im Spiel laufen die Animationen in halber Auflösung und jedes zweite Bild (`output.ts`).
- Beide Fenster teilen sich Prozessor und Grafik. Das Bedienfenster zeichnet im Spiel nur etwa zehnmal je Sekunde, solange niemand die Maus bewegt.
- `pace.ts` zeichnet gröber, wenn trotzdem Bilder fehlen. Die Bildrate steht oben im Bedienfenster.
- Der Takt kommt aus `requestAnimationFrame`, nicht aus `performance.now()`.

## Neues Spiel

1. Klasse von `Arena` ableiten: `id`, `create`, `prepare`, `tick`, `burn`, `harm`, nach Bedarf `fire`, `pressed`, `steering`, `carried`, `reset`.
2. In `protocol.ts` `GAME_IDS`, `GAME_NAMES` und `GAME_STATS`, in `net/art.ts` ein Symbol, in `session.ts` `create`, `progress`, `tellPhones` (Beschriftung am Handy) und `draw`.
3. In `editor.ts` in `GAMES` eintragen, Zeichnen in `draw.ts`.
4. Regeln in `test/game.test.ts` prüfen (`random` lässt sich festlegen), Ablauf in `test/e2e/run.mjs`.

## Wissenswert

- Sprünge und Schüsse sind Zähler, nur eine Erhöhung löst aus (`Arena.input`). Der erste Wert nach dem Beitritt zählt nicht.
- `Controls.dir` (Controller 2 und 3) geht vor `aim` (Controller 1). `moveLook` in `brawl.ts` glättet das Zielen.
- Größen und Geschwindigkeiten mit `size` malnehmen, die Figurengröße ist einstellbar.
- Figuren, Schüsse und Explosionen gehen nie durch feste Möbel. Sicht prüft `Arena.sees`, Explosionen `Arena.blast`.
- Allein spielt nur Möbelkrieg und Panzerschlacht gegen den Computer (`withBot`).
- Im Spiel laufen die Animationen mit 40 Prozent Helligkeit, damit Figuren auffallen.
