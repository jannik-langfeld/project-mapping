# Handy-Scan

| Datei | Inhalt |
| --- | --- |
| `scan/stripes.ts` | Streifenmuster, Auswertung (`Decoder` → `ScanMap`), Wackelprüfung |
| `scan/place.ts` | Ebenen finden, Ecken vom Foto ins Beamerbild rechnen (`Room`) |
| `scan/outline.ts` | Umriss zum angetippten Punkt (`Finder`) |
| `scan/session.ts` | Beamerseite: Muster und Umriss zeigen |
| `scan/phone.ts` | Handyseite (`#scan=<code>`): Kamera, Ablauf, Foto mit Ecken |

## Ablauf

Das Handy gibt den Takt vor: Es fordert ein Muster an (`pattern`), wartet auf `shown`, dann die gemessene Verzögerung bis zur Kamera, und nimmt auf. Alles wird auf dem Handy gerechnet, zum Beamer gehen nur vier Ecken (`outline` zum Zeigen, `surface` zum Übernehmen). Das Beamerfenster reicht die Fläche als `scanned` ans Bedienfenster weiter.

## Wissenswert

- Zu jedem Muster kommt sein Gegenteil. So spielen Möbelfarbe und Belichtung kaum eine Rolle, und Schwarz und Weiß dienen nur zum Messen der Verzögerung und für das Foto.
- Vor der Wand stehende Möbel erkennt der Scan nur, wenn das Handy seitlich vom Beamer steht. Direkt daneben springen die Streifen nicht, dann helfen nur Farbkanten.
- Die Ecken eines Möbels werden mit dessen eigener Ebene umgerechnet, nicht mit der Wand. Bei offenen Regalen zählt zuerst der Rand, weil nur er vorne liegt.
- Ohne klaren Umriss erscheint ein Viereck zum Zurechtziehen.
- Der Scan gilt nur, solange Beamer und Beamerfenster gleich bleiben. Auch der Wechsel ins Vollbild macht ihn ungültig.
