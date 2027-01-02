# Handy und Verbindung

| Datei | Inhalt |
| --- | --- |
| `net/protocol.ts` | Nachrichten, Prüfung (`readPhone`), Kanal, Adresse für den QR-Code |
| `net/host.ts` | Beamerseite: nimmt Handys an, wirft stille nach 8 Sekunden hinaus |
| `net/phone.ts` | Handyseite: Verbindung, Controller 1, Vollbild |
| `net/phone.css`, `net/art.ts` | Look am Handy: Farben, Formen, Animationen; Symbole, Figuren, Hintergrund |
| `net/hall.ts` | Bestenliste: Treppchen, Ranglisten, Rekorde |
| `net/menu.ts` | Menü am Handy (Pause, Ende, Statistik, Spiel, Steuerung) und Namenseingabe |
| `net/shop.ts` | Laden in der Bauzeit von Welle; das Handy schickt nur die Kennung der Ware, geprüft wird im Beamerfenster |
| `net/pads.ts` | Controller 2 und 3 (`createDeck`), Sprunggeste (`Lift`), Neigung (`leanOf`) |
| `net/qr.ts` | QR-Code |

## Verbindung

Der öffentliche PeerJS-Dienst vermittelt nur den ersten Kontakt, danach läuft WebRTC direkt. Eingaben nutzen einen eigenen Kanal ohne Reihenfolge und ohne Wiederholung (`INPUT_CHANNEL`). Deshalb steckt in jeder Nachricht der ganze Zustand, und Sprünge und Schüsse sind Zähler: Ein verlorenes Paket schadet nicht. Der Code liegt in `sessionStorage`, Handys finden nach dem Neuladen des Beamerfensters zurück. Das Handy hat eine feste Kennung in `localStorage` und behält auch in einem neuen Tab seine Farbe. Öffnet dieselbe Kennung einen zweiten Tab, gibt der alte ab (`replaced`), sonst nähmen sich beide endlos den Platz weg.

## Name und Menü

- Der Name geht erst über die direkte Verbindung (`name`), nie über den Vermittler. Wer seinen Namen schon einmal eingegeben hat, ist sofort im Spiel; der Tipp auf „Mitspielen“ holt nur noch das Vollbild.
- Die Figur kommt mit dem Namen (`name`) oder später aus dem Menü (`skin`, auch mitten in der Runde). Beim ersten Mal schlägt das Handy eine zufällige vor.
- Menübefehle (`PhoneAction`) laufen über den verlässlichen Kanal. Jeder Mitspieler darf pausieren und beenden, damit niemand auf ein ausgeschaltetes Handy warten muss.
- Das Spiel wechselt am Handy nur in der Lobby. `output.ts` übernimmt es sofort und meldet es dem Bedienfenster (`choose`).

Der Handy-Scan nutzt denselben `Host` mit eigenem Code und eigener Handyseite, siehe `docs/scan.md`.

## Look

Tafeln mit abgeschrägten Ecken: Die Fläche selbst ist die leuchtende Kante (`--edge`), `::before` das Innere (`--fill`), `::after` das Licht beim Drücken. Animiert werden nur `transform` und `opacity`. Daueranimationen stehen nur in `.join` und `.sheet`, während des Spielens läuft keine (`e2e -- menue` prüft das). Die Schrift Oxanium steckt in der HTML-Datei.

## Controller

| | Laufen | Springen | Zielen | Schießen |
| --- | --- | --- | --- | --- |
| 1 | Joystick links | Knopf rechts unten | Joystick hoch und runter, gleitend | Knopf rechts oben |
| 2 | Joystick links | Joystick hochschieben | Joystick rechts, frei | rechts weit nach außen |
| 3 | Handy kippen | großes Feld links | Joystick rechts, frei | rechts weit nach außen |

- Umschalten (Menü, „Steuerung“) geht nur in Spielen mit `pad: 'shoot'`, die Wahl liegt in `localStorage.controller`. Regalklettern hat die eigene Aufteilung `jump`.
- In der Panzerschlacht lädt der rechte Joystick außen die Kraft, erst Loslassen feuert.
- Bei Controller 1 sind beide Achsen getrennt begrenzt, damit hohes Zielen das Laufen nicht bremst.
- Laufen und Springen sowie Zielen und Schießen müssen immer gleichzeitig gehen.
- Empfindlichkeit: Controller 1 `REACH`, `REACH_AIM` und `aimCurve` in `phone.ts`; Controller 2 und 3 `BASE` (Joystickweg), `LEAN_START` und `LEAN_FULL` (Grad beim Kippen), Schwelle zum Schießen in `track(right.zone, …)`.

## Fallen

- Hochkant wird die Seite per CSS um 90 Grad gedreht. Fingerpunkte deshalb nur über `localPoint` lesen.
- Vollbild geht nur nach einem Tipp und wird nach jedem Verlassen mit dem nächsten Tipp wiederholt. Safari auf dem iPhone kann es für Webseiten nicht (Stand Dezember 2026, WebKit-Fehler 206854).
- Während der Namenseingabe (`body.naming`) dreht sich die Seite hochkant nicht, sonst läge die Tastatur quer dazu.
- Sensoren gibt es nur nach einem Tipp und nur über https. `requestPermission` gibt es auf dem iPhone und in neuerem Chrome, eine Ablehnung zeigt „Kippen erlauben“.
- Das iPhone vibriert im Browser nicht, dort blitzt der Rand.
- Lautstärketasten kann eine Webseite nicht zuverlässig lesen.
- Neue Felder in `PhoneInput` müssen auch durch `readPhone` und in `session.ts` übernommen werden.
