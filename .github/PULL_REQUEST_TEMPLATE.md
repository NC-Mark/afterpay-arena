## What this changes

## How I checked it

- [ ] `seats.html?event=basketball` and `?event=concert` load with no console errors
- [ ] Picking a seat (map, seat chart, 3D view) flies there and updates the seat card and address
- [ ] Arrow keys and Esc work; a shared seat link opens the same seat
- [ ] Looked fine at a phone width (375 px)
- [ ] If I touched seat data: I regenerated it with `tools/` and `python tools/check_data.py` passes

Screenshots (for UI changes):

I haven't added any third-party images, maps or secrets.
