# Contributing

Thanks for wanting to improve Afterpay Arena Seat View. This is a small, dependency-free project, and the aim is to keep it easy to read and easy to run.

## Ground rules

- **No build step, no framework.** Plain HTML, CSS and ES modules. three.js comes from a CDN via the import map in `seats.html`. Please don't add a bundler or npm dependencies without opening an issue first.
- **Keep it readable.** Match the existing style (2-space indent, short comments that explain *why*). `main.js` is long but sectioned with `/* ---------- ... ---------- */` headings.
- **Be kind.** Be respectful in issues and pull requests, and assume good faith.

## Running it

```bash
python -m http.server 8000      # or: npx serve .
```

Open <http://localhost:8000>. Use a server rather than opening the file, because ES modules don't load from `file://`.

## Before you open a pull request

There's no automated UI test suite yet (adding one would be a welcome contribution). Please check by hand:

1. **Both layouts load.** Open `seats.html?event=basketball` and `seats.html?event=concert`. The browser console should have no errors.
2. **Pick a seat** from the map, the seat chart and the 3D view. The camera should fly there, and the seat card and address bar should update.
3. **Move around.** Left/right arrow keys change seat, up/down change row, Esc returns to the overview.
4. **Share links work.** Copy the address of a seat, open it in a new tab, and check it lands in the same seat.
5. **Phone width.** Try a 375 px wide window: the 3D view is on top and the panel scrolls below.
6. If you changed seat data, run `python tools/check_data.py` (CI runs it too).

Please describe what you checked in the pull request. Screenshots of UI changes help a lot.

## Seat data

`seats.js` and `seats_concert.js` are **generated**. Please don't hand-edit them; change the scripts in `tools/` (see [tools/README.md](tools/README.md)) and regenerate, so the next person can reproduce the result. In your pull request, include the section-fit report (`tools/tk_report*.txt`) before and after.

Found a wrong seat, row, number or position? [Open a "Seat data" issue](../../issues/new/choose) and include the share link from the 🔗 button.

## What not to commit

- **Third-party images or maps.** Don't add screenshots, seat maps or logos copied from Ticketek, the venue, the Sydney Kings or anyone else, even as tool inputs. Describe how to obtain them instead.
- **Bulk-scraped data.** Seat labels and layout are fine; please don't commit large dumps of anything else, and never anything that includes live availability, prices, accounts or tokens.
- **Secrets.** There shouldn't be any, but check before you push.
- **Large binaries.** Keep images small (WebP is good); put videos in a release instead of the repository.

## Out of scope

This tool shows views; it doesn't sell, hold or buy tickets, and it shouldn't automate Ticketek's checkout or queue. Pull requests that do that will be declined.

## Licence

By contributing you agree that your contribution is released under the [MIT License](LICENSE).
