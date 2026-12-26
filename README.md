# Project Mapping

Projection Mapping für zuhause: Flächen im Raum markieren und mit dem Beamer animieren. Läuft im Browser (Chrome oder Edge).

**Öffnen:** https://jannik-langfeld.github.io/project-mapping/

## Loslegen

1. Beamer per HDMI anschließen, **Windows+P** drücken und **Erweitern** wählen.
2. Die Seite öffnen und auf **Beamer starten** klicken. Falls der Browser nach Fensterverwaltung fragt, erlauben.
3. Einmal in das Beamerfenster klicken, damit es das ganze Bild füllt.
4. Fläche aufziehen und die Ecken schieben, während du auf die Wand schaust.
5. Animation aussuchen oder mit einer Stimmung alles auf einmal einrichten.

| Taste | Wirkung |
| --- | --- |
| Pfeiltasten | Ecke oder Fläche genau verschieben, mit Umschalt in größeren Schritten |
| Umschalt beim Ziehen | feine Bewegung |
| Strg+Z / Strg+Y | rückgängig / wiederholen |
| Strg+D | duplizieren |
| Entf | löschen |
| B | Beamerbild schwarz |

Räume speichert der Browser automatisch. **Sichern** legt eine Kopie an.

## Spielen

1. Oben auf **Spiel** umschalten und **Beamer starten**.
2. QR-Code mit dem Handy scannen, bis zu vier Leute im selben WLAN.
3. Spiel wählen und **Runde starten**.

- **Regalklettern:** Links laufen, rechts oder mit Wischen nach oben springen. Wer zuerst fünf Sterne holt, gewinnt.
- **Möbelkrieg:** Handy quer halten. Links ist ein Joystick zum Laufen und Hoch- und Runterzielen, rechts unten springen, darüber schießen. Kisten bringen neue Waffen. Jeder hat drei Leben, allein spielt man gegen den Computer.
- **Panzerschlacht:** Reihum. Joystick links und rechts fährt, hoch und runter stellt das Rohr. Schießen halten lädt die Kraft auf, loslassen feuert. Der andere Knopf wechselt das Geschoss. Volltreffer kosten zwei von vier Leben, nahe Einschläge eins.

In Möbelkrieg und Panzerschlacht wechselt der Knopf **Steuerung** am Handy zwischen drei Controllern: klassisch, zwei Joysticks, Kippen zum Laufen.

Oberkanten von Flächen sind Plattformen, Kreise sind Portale. Rechts lässt sich das je Fläche ändern. Blaue Stufen ergänzt das Spiel selbst, damit alles erreichbar ist.

Das Handy verbindet sich direkt mit dem Beamerfenster. Nur für den ersten Kontakt vermittelt der öffentliche Dienst von [PeerJS](https://peerjs.com).

## Entwicklung

```
npm install
npm run dev
npm test
npm run build   # dist/index.html, eine einzelne Datei, läuft auch per Doppelklick
```

Handys lokal testen: `npx peerjs --host 127.0.0.1 --port 9000 --path /` starten und die Seite mit `?broker=127.0.0.1:9000` öffnen.

Neue Animationen kommen als Eintrag in `src/effects.ts` dazu.
