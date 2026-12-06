# Afterpay Arena Seat View

Pick a seat at Afterpay Arena (Sydney Kings basketball layout) and fly to its view in 3D.

- Pick a section on the 2D map, then a seat on that section's seat chart, or use the dropdowns or click a seat in 3D.
- Once seated, drag to look around and scroll to zoom.

Static site: `index.html` + `main.js` (three.js from unpkg). `seats.js` holds the seat positions, row letters and seat numbers. `mapShapes.js` holds the 2D map outlines.
`tools/` has the scripts that built that data; it is not deployed.

Run locally with any static server, e.g. `npx serve .`
