# Tools

Python scripts that build the seat data (`seats.js`, `seats_concert.js`) and the 2D map outlines (`mapShapes.js`). They are **not deployed** with the site. You need Python 3 and Pillow; `trace_map.py` also needs NumPy.

## Rebuilding the seat data (current pipeline)

`tk_build.py` turns Ticketek's seat-map JSON into the app's seat files. It fits each Ticketek section onto the venue's real seat positions, which are checked in at `tools/data/venue_seats.js`.

### 1. Get the inputs

Open an event's ticket page on Ticketek (for example <https://premier.ticketek.com.au/events/KINGSH27/venues/SSD/performances/EKIN0000027H/tickets>), open your browser's developer tools, and in the **Network** tab find the request to:

```
https://sbs-seat-maps.ticketek.com.au/venueseatmaps/SSD_<id>.json
```

Save it as `ssd.json`. Do this once for a basketball event and once for a concert that sells **reserved** floor seats (not a standing floor); the second is `ssd_concert.json`.

For the concert stage you also need a small summary of the section outlines. While on that concert's ticket page, run this in the browser console, replacing `<PERFORMANCE_ID>` with the id in the page's address (for example `ESSD2027652SM`), and save what it copies as `concert_summary.json`:

```js
const j = await (await fetch('/api/seatmaps/products/<PERFORMANCE_ID>/summary')).json();
const c = s => { const p = s.polygon.flat(); return [+(p.reduce((a, q) => a + q.x, 0) / p.length).toFixed(1), +(p.reduce((a, q) => a + q.y, 0) / p.length).toFixed(1)]; };
copy(JSON.stringify({ sections: Object.fromEntries(j.section.map(s => [s.code, c(s)])), stage: j.mapItem[0].polygon[0].map(p => [+p.x.toFixed(1), +p.y.toFixed(1)]) }));
```

These files describe the map layout only, with no availability or pricing. Please don't commit them (see [CONTRIBUTING.md](../CONTRIBUTING.md)).

### 2. Build

From the repository root:

```bash
# basketball
python -I tools/tk_build.py ssd.json tools/data/venue_seats.js seats.js tools/tk_report.txt

# seated concert
python -I tools/tk_build.py ssd_concert.json tools/data/venue_seats.js seats_concert.js tools/tk_report_concert.txt concert concert_summary.json
```

Read the report afterwards: each section gets a line with how many Ticketek seats landed within 0.3 m of the venue's seat and the median distance.

### 3. Check

```bash
python tools/check_data.py
```

This checks the structure of both seat files (no duplicate seats, sensible positions and headings). CI runs it on every push and pull request.

## Older scripts (kept for reference)

These produced `tools/data/venue_seats.js` and `mapShapes.js` before Ticketek's data was used. You shouldn't need them to rebuild the seat files.

| Script | What it did |
|---|---|
| `rows.py` | Grouped the seat positions extracted from the venue's own map into rows. |
| `build_seats.py` | Numbered those rows from a public seat-number chart (`chart_rows.txt`); `seat_report.txt` compares the result with the chart. |
| `trace_map.py`, `labels.json` | Traced the 2D map outlines (`mapShapes.js`) from a screenshot of the Sydney Kings ticket map. The screenshot isn't included because it is Ticketek's artwork. |
