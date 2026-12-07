<p align="center"><img src="images/cover.png" alt="Afterpay Arena Seat View: see the view from your seat before you buy" width="860"></p>

# Afterpay Arena Seat View

**See the view from your seat before you buy.** Pick any seat at Afterpay Arena (Sydney Olympic Park) and fly into it in 3D, for a Sydney Kings game or a seated-floor concert. Every seat has its real section, row and seat number.

### 👉 [afterpay-arena.vercel.app](https://afterpay-arena.vercel.app)

> An independent, unofficial hobby project. It is not affiliated with or endorsed by Afterpay Arena, the Sydney Kings, the NBL or Ticketek. See [DATA.md](DATA.md).

<p align="center">
  <img src="images/card-kings.webp" alt="View from Club Level section 26 at a Sydney Kings game" width="48%">
  <img src="images/card-concert.webp" alt="View of the stage from Club Level section 34 at a concert" width="48%">
</p>

## What it does

- **Two layouts.** Basketball (court in the middle, courtside sections, full retractable end stands) and a seated-floor concert (end stage, floor sections A–J).
- **17,000+ real seats.** Sections, rows and seat numbers come from the arena's published seat maps, so "Section 20, Row G, Seat 443" is the seat you'd actually buy.
- **Pick a seat three ways.** Click a section on the map and then a seat on its seat chart, click a seat in the 3D view, or look one up by number.
- **See the view.** The camera flies to the seat. Drag to look around, scroll to zoom, use the arrow keys to move along the row or between rows.
- **Shareable links.** The address bar always holds the current seat, so a link opens the exact same seat.
- **Phone friendly.** The 3D view sits on top and the seat picker scrolls below it.

## Run it locally

There is no build step and nothing to install. It is plain HTML and ES modules, and three.js is loaded from a CDN, so you need an internet connection.

```bash
git clone https://github.com/NC-Mark/afterpay-arena.git
cd afterpay-arena
python -m http.server 8000      # or: npx serve .
```

Then open <http://localhost:8000>. (ES modules don't load from `file://`, so use a local server.)

## Links to a seat

`seats.html` takes these URL parameters, and updates them as you pick seats:

| Parameter | Values | Example |
|---|---|---|
| `event` | `basketball` (default) or `concert` | `event=concert` |
| `level` | `courtside`, `floor` (concert), `lower`, `club`, `upper` | `level=lower` |
| `sec` | section number, or letter on the concert floor | `sec=20` |
| `row` | row label as sold | `row=F` |
| `seat` | seat number | `seat=442` |

For example: [`seats.html?event=basketball&level=lower&sec=20&row=F&seat=442`](https://afterpay-arena.vercel.app/seats.html?event=basketball&level=lower&sec=20&row=F&seat=442).

## How it's built

| File | What it is |
|---|---|
| `index.html` | The landing page (static, no JavaScript). |
| `seats.html` | The viewer page: the side panel and its styles. |
| `main.js` | Everything else: bowl geometry, the three.js scene, seats and crowd, camera, the 2D map, the seat chart and the UI. |
| `crowd.js` | The animated crowd: instanced people with two levels of detail. |
| `game.js` | The basketball game on court: players, referees, benches, cheer squads. |
| `seats.js`, `seats_concert.js` | The seat data for each layout (see below). |
| `mapShapes.js` | Outlines for the 2D section map. |
| `images/`, `favicon.svg` | Renders used on the landing page, and the icon. |
| `tools/` | Python scripts that build the seat data. Not deployed. See [tools/README.md](tools/README.md). |

A few things worth knowing before you dive into `main.js`:

- **Coordinates** are metres from centre court: `x` points to the north end, `z` to the east side, `y` is up.
- **Seat data** is a list of sections, each with its rows, front to back. A seat is `[x, z, number, facing]`, where `facing` is a heading in radians. Basketball is `REAL_SEATS` in `seats.js`; the concert is `REAL_SEATS_CONCERT` and `STAGE` in `seats_concert.js`.
- **Heights are modelled, not measured.** No section drawing of the bowl is public, so row heights come from a standard sightline rule (each eye sees the near sideline over the head in front).
- **The layout is chosen once per page load** from `?event=`, then the matching data module is imported. Switching layouts reloads the page.
- **Rendering** is three.js 0.170 (pulled in with an import map), with instanced meshes for the 17,000 seats and crowd, plus bloom for the LED ribbons.

## Known limitations

- Row heights and sightlines are modelled (see above), so treat views as a close guide, not a photo.
- The seat maps are schematics. They are laid onto the arena's true shape by fitting, typically within a quarter of a metre, but a few sections fit less well. `tools/tk_report.txt` lists how well each section matched.
- The south stand is built as a mirror of the north stand, because the venue's own map doesn't show it for basketball.
- The floor between the court and the first rows is wider than in the real arena (the bowl was calibrated from the concert layout).
- The crowd is random. There is no live availability or pricing.
- Only two layouts so far, and most concerts at the arena actually sell a standing floor.

## Help wanted

If you'd like to improve it, here are good places to start:

- **A standing-floor concert layout.** Most concerts have a general-admission floor (Ticketek's maps have a single `SFLOOR` section). It needs a floor model without seats, plus a way to pick a spot on the floor.
- **More event layouts.** UFC and other combat events, family shows and others use different floors and stage positions.
- **Better sightlines.** Replace the modelled heights with real measurements, or fix the court-to-first-row gap.
- **Accessibility.** Keyboard and screen-reader support for the section map and seat chart, and showing accessible seating.
- **Mobile.** Gyroscope look-around, pinch-to-zoom on the seat chart, even WebXR.
- **Tests and tooling.** Automated checks for the 3D page, and a script that refreshes the seat data when Ticketek changes a map.
- **Data corrections.** If a seat, row or number looks wrong, open an issue with the share link (🔗 button).

## Contributing

Pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first; it covers how to test a change, how to handle seat data, and what not to commit.

## License

The code is released under the [MIT License](LICENSE). The licence covers the code and the renders in `images/`; it doesn't cover third-party names, logos or venue information. [DATA.md](DATA.md) explains where the seat data comes from and what that means for reuse.
