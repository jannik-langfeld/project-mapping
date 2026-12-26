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

Räume speichert der Browser automatisch. **Als Datei sichern** legt eine Kopie an.

## Entwicklung

```
npm install
npm run dev
npm test
npm run build   # dist/index.html, eine einzelne Datei, läuft auch per Doppelklick
```

Neue Animationen kommen als Eintrag in `src/effects.ts` dazu.
