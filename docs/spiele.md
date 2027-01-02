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
| `game/wave.ts` | Welle: gemeinsam gegen Maschinen, Bauzeit und Kampf im Wechsel (`stage`), Laden, Fallen, Bosse |
| `game/foes.ts` | Gegner und Zusammenstellung der Wellen, alle Zahlen zur Schwierigkeit |
| `game/goods.ts` | Waffen, Fallen und Preise, auch für den Laden am Handy (`net/shop.ts`) |
| `game/paths.ts` | Wege der Gegner über Möbel (`hop`) und durch die Luft, einmal je Level berechnet |
| `game/wave-draw.ts`, `game/wave-hud.ts` | Aussehen und Anzeigen von Welle |
| `game/bash.ts` | Abrissparty: Schläge (`BLOWS`), Flug, Greifhaken, Pakete (`DROPS`), Rauswurf, Schlussphase |
| `game/bash-stage.ts` | Macht aus dem Level eine Arena: Abgrund statt Boden, Stege in großen Lücken, Startplätze |
| `game/bash-bot.ts` | Computergegner von Abrissparty |
| `game/bash-draw.ts`, `game/bash-hud.ts` | Aussehen und Anzeigen von Abrissparty |
| `game/skins.ts`, `game/figures.ts` | Wählbare Figuren: Kennung und Name, dazu das Aussehen |
| `game/draw.ts` | Zeichnet alles auf ein 2D-Canvas über den Animationen |

## Ablauf

`lobby` (aufwärmen) → `countdown` → `play` → `won` → `lobby`. `update` rechnet in festen kleinen Schritten, damit Sprünge bei jeder Bildrate gleich sind. Spiele melden Ereignisse über `emit`, `GameSession.react` macht daraus Partikel und Vibration.

`Arena.pause` hält alles an, auch die Uhren. `toLobby` beendet eine Runde ohne Sieger.

Tafeln in `screens.ts` sind vorgezeichnete Bilder (`Sprite`), die nur bei neuem Inhalt entstehen. Leuchten und Schatten gehören deshalb dort hinein, je Bild bewegt sich nur wenig darüber. `draw.test.ts` prüft, dass während des Spiels nichts neu entsteht.

## Statistik

Eine Person ist ihr Name, ohne Groß- und Kleinschreibung. Gleichzeitig gleiche Namen bekommen eine Nummer, die sich das Handy merkt. `GameSession` sammelt je Runde und schreibt erst beim Sieg, abgebrochene Runden zählen nicht. Allein ohne Gegner zählen nur die Punkte. Ein Abschuss gehört dem, der in den letzten vier Sekunden zuletzt getroffen hat.

Spiele melden ihre Werte mit `Arena.mark(p, key)`. Welche zählen, wie (Summe, beste Runde, kleinster Wert) und unter welcher Überschrift, steht nur in `GAME_STATS` (`protocol.ts`). Speichern, Rangliste je Spiel, Gesamtliste und Rekorde am Handy (`net/hall.ts`) und auf der Wand (`Screens.drawHall`) entstehen daraus. Ranglistenpunkte über alle Spiele vergibt `scoreOf`: 1 fürs Mitspielen, bei Sieg 2 je menschlichem Gegner dazu, gegen den Computer 1 nur für den Sieg. Gemeinsame Spiele (`Arena.coop`) geben 1, bei Erfolg 3.

## Figuren

Eine Figur (`Player.skin`) ändert nur das Aussehen, nie Werte oder Trefferfläche. Der Laptop merkt sie sich zum Namen (`Stats.wear`), das Handy zusätzlich bei sich; eine eigene Wahl am Handy gilt vor dem Gemerkten (`sure`).

Neue Figur: Eintrag in `SKINS` und in `LOOKS`, Auswahl und Bestenliste folgen von selbst. `body` wird einmal vorgemalt und darf aufwändig sein, `behind` (Schal, Schweif) läuft je Bild und bleibt bei wenigen Strichen. Kanten und Augen tragen die Spielerfarbe, der Umriss muss auch klein an der Wand erkennbar sein. In der Panzerschlacht schaut die Figur aus der Luke.

## Ruckelfrei

Ein flüssiges Spiel geht vor Aussehen. Engpass ist die Grafik, nicht die Spiellogik (unter 0,1 ms je Bild). Vorher und nachher mit `npm run e2e -- tempo` messen.

- Unbewegtes malt `paintLevel` einmal vor, Lichtschein kommt als fertiges Bild aus `glow`. Keine Verläufe, Filter oder Schatten je Bild auf großen Flächen.
- Im Spiel laufen die Animationen in halber Auflösung und jedes zweite Bild (`output.ts`).
- Beide Fenster teilen sich Prozessor und Grafik. Das Bedienfenster zeichnet im Spiel nur etwa zehnmal je Sekunde, solange niemand die Maus bewegt.
- `pace.ts` zeichnet gröber, wenn trotzdem Bilder fehlen. Die Bildrate steht oben im Bedienfenster.
- Der Takt kommt aus `requestAnimationFrame`, nicht aus `performance.now()`.

## Welle

- Je Welle zählt ein Budget (`planWave`), jeder Gegner kostet davon. Mehr Spieler heißt mehr Gegner (`crowd`), dafür gibt jeder Abschuss weniger Schrott. Alle bekommen dasselbe.
- Läufer rechnen keine Physik: Sie laufen zum Absprung aus `Paths` und fliegen im Bogen. Neue Gegner nutzen `runWalker` oder `glide`.
- Gegner sind vorgemalte Bilder (`image`), je Schritt eines. Die Lobby malt sie vor. `npm run e2e -- schwarm` misst eine volle Welle.
- Verloren ist nur, wenn der Reaktor leer ist. Liegen alle am Boden, holt er sie für ein Viertel seiner Energie zurück.
- Zieht sich eine Welle hin (`late`), stürmen die letzten Gegner los, damit keine Runde hängen bleibt.
- Der Reaktor steht auf dem Boden in der Mitte oder auf dem Element `reactor`.
- Figuren mit eigenen Fähigkeiten: Startwerte stehen in `create` und `prepare`, Energie in `maxHp`.

## Abrissparty

- Raus ist, wer unter `abyss` fällt oder im Flug schneller als `BREAK` gegen Seite oder Decke kommt. Langsamer prallt man ab, deshalb wirft ein Treffer ohne Schaden niemanden durch die Wand.
- Die Flugwucht ist `power + growth × heat`, dazu Hammer, Körperbau und Schlussphase (`boost`). Nach jedem Umstellen dieser Zahlen vier Computer gegeneinander spielen lassen: Eine Runde soll meist 1,5 bis 2,5 Minuten dauern.
- Treffer halten beide kurz an (`freeze`), danach fliegt der Getroffene mit eigener Physik (`fly` in `carried`). Das ganze Bild wackelt nie, sonst passte es nicht mehr auf die Möbel.
- Zwei Knöpfe reichen: Schlag tippen schlägt sofort, länger als `HOLD` halten wirft den Haken. Anlauf macht aus dem Schlag eine Ramme, hoch und runter Heber und Stampfer, runter und springen lässt durch dünne Bretter fallen.
- Die üblichen Stufen (`made`) entfallen, `fillGaps` setzt eigene Stege. Nur Stege brechen, echte Möbel nie, und zwei Plätze bleiben immer. `scene` ist das Hintergrundbild ohne Stege.
- Weiten in Metern rechnen mit einer 1,80 m großen Figur (`METER`).
- `npm run e2e -- getuemmel` misst einen Kampf zu viert.
- Figuren mit eigenen Fähigkeiten: neuer Eintrag in `BUILDS` (Gewicht, Kraft, Tempo, Haken), zugewiesen in `create`.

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
- Allein spielt man in Möbelkrieg, Panzerschlacht und Abrissparty gegen den Computer (`withBot`).
- Im Spiel laufen die Animationen mit 40 Prozent Helligkeit, damit Figuren auffallen.
