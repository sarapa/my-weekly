# Sticky Dailies

Eine deutsche, mobile-first PWA für ein 10-Wochen-Programm mit sechs Daily-Sitzungen und zwei Core-Sitzungen pro Woche.

## Lokal starten

```bash
python3 -m http.server 4173
```

Danach `http://localhost:4173/` öffnen.

## GitHub Pages

Die App kann direkt als statische GitHub-Pages-Seite veröffentlicht werden. Alle Pfade sind relativ zum Repository-Namen aufgebaut. Die Datei `sample-program.json` enthält ausschließlich erfundene Beispieldaten.

## Daten

Der Fortschritt wird ausschließlich im lokalen `localStorage` des Geräts unter dem Schlüssel `sticky-dailies` gespeichert. Das Löschen der Seitendaten entfernt das Programm und den Fortschritt.
