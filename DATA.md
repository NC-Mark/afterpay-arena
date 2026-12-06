# About the seat data

The seats in this app are real: each one has the section, row and seat number it is sold under. This page explains where that information comes from, how accurate it is, and what you should know before reusing it.

## Where it comes from

| What | Source | Used for |
|---|---|---|
| Sections, rows, seat numbers and the layout of each section | Ticketek's public seat maps for Afterpay Arena: a Sydney Kings home game (basketball) and a concert with a seated floor | `seats.js`, `seats_concert.js` |
| True position and shape of the bowl | The seat map on the arena's own website (afterpayarena.com.au/venue-information/venue-map) | Placing Ticketek's schematic maps onto real metre coordinates (`tools/data/venue_seats.js`) |
| Cross-check of seat numbering | A public concert seat-number chart (mapaplan.com) | Validating the numbering during development (`tools/chart_rows.txt`) |

Everything else is modelled by this project: row heights (a sightline rule), the court, the stage, the crowd and the lighting.

## How it's put together

Ticketek's maps are *schematics*: they have the right rows and numbers but aren't drawn to scale, and some stands are squashed. So `tools/tk_build.py` fits each section onto the venue's real seat positions (iteratively, section by section), then writes the result as metres from centre court. Where the venue map doesn't show a stand for a given layout (the south end for basketball), the stand is mirrored from the opposite end. Courtside sections are slid in to sit just off the court lines.

## Accuracy

- Most sections line up with the venue map to within about 0.25 m. `tools/tk_report.txt` and `tools/tk_report_concert.txt` list the fit for every section, including the weaker ones.
- Seat numbers and row letters are taken straight from Ticketek, so they match what is sold *at the time of capture* (December 2026). Ticketek may change a layout at any time.
- Seat heights and the views from them are approximations.

## Reuse and notices

- The **code** is MIT licensed (see [LICENSE](LICENSE)).
- The seat labels and layout are factual information about a public venue, collected from publicly viewable seat maps and included here as reference data. This project has not been given permission by Ticketek, the venue, the Sydney Kings or the NBL, and does not claim any rights in their information. If you plan to reuse the data in a commercial product, check with the sources first.
- "Afterpay Arena", "Sydney Kings", "NBL", "Ticketek" and related names and marks belong to their owners and are used only to say what this project shows.
- No live availability, pricing or account data is collected or included.
- If you are a rights holder and would like something changed or removed, please [open an issue](../../issues) and it will be dealt with promptly.
