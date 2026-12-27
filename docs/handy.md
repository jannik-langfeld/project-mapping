# Handy und Verbindung

| Datei | Inhalt |
| --- | --- |
| `net/protocol.ts` | Nachrichten, Prüfung (`readPhone`), Kanal, Adresse für den QR-Code |
| `net/host.ts` | Beamerseite: nimmt Handys an, wirft stille nach 8 Sekunden hinaus |
| `net/phone.ts` | Handyseite: Verbindung, Controller 1, Umschalter |
| `net/pads.ts` | Controller 2 und 3 (`createDeck`), Sprunggeste (`Lift`), Neigung (`leanOf`) |
| `net/qr.ts` | QR-Code |

## Verbindung

Der öffentliche PeerJS-Dienst vermittelt nur den ersten Kontakt, danach läuft WebRTC direkt. Eingaben nutzen einen eigenen Kanal ohne Reihenfolge und ohne Wiederholung (`INPUT_CHANNEL`). Deshalb steckt in jeder Nachricht der ganze Zustand, und Sprünge und Schüsse sind Zähler: Ein verlorenes Paket schadet nicht. Der Code liegt in `sessionStorage`, Handys finden nach dem Neuladen des Beamerfensters zurück. Das Handy hat eine feste Kennung und behält seine Farbe.

Der Handy-Scan nutzt denselben `Host` mit eigenem Code und eigener Handyseite, siehe `docs/scan.md`.

## Controller

| | Laufen | Springen | Zielen | Schießen |
| --- | --- | --- | --- | --- |
| 1 | Joystick links | Knopf rechts unten | Joystick hoch und runter, gleitend | Knopf rechts oben |
| 2 | Joystick links | Joystick hochschieben | Joystick rechts, frei | rechts weit nach außen |
| 3 | Handy kippen | großes Feld links | Joystick rechts, frei | rechts weit nach außen |

- Umschalten geht nur in Spielen mit `pad: 'shoot'`, die Wahl liegt in `localStorage.controller`. Regalklettern hat die eigene Aufteilung `jump`.
- In der Panzerschlacht lädt der rechte Joystick außen die Kraft, erst Loslassen feuert.
- Bei Controller 1 sind beide Achsen getrennt begrenzt, damit hohes Zielen das Laufen nicht bremst.
- Laufen und Springen sowie Zielen und Schießen müssen immer gleichzeitig gehen.
- Empfindlichkeit: Controller 1 `REACH`, `REACH_AIM` und `aimCurve` in `phone.ts`; Controller 2 und 3 `BASE` (Joystickweg), `LEAN_START` und `LEAN_FULL` (Grad beim Kippen), Schwelle zum Schießen in `track(right.zone, …)`.

## Fallen

- Hochkant wird die Seite per CSS um 90 Grad gedreht. Fingerpunkte deshalb nur über `localPoint` lesen.
- Sensoren gibt es nur nach einem Tipp und nur über https. `requestPermission` gibt es auf dem iPhone und in neuerem Chrome, eine Ablehnung zeigt „Kippen erlauben“.
- Das iPhone vibriert im Browser nicht, dort blitzt der Rand.
- Lautstärketasten kann eine Webseite nicht zuverlässig lesen.
- Neue Felder in `PhoneInput` müssen auch durch `readPhone` und in `session.ts` übernommen werden.
