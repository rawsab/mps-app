# 0087 — Services card stacked bar

Date: 2026-12-04 · Status: implemented on `feat/mps-workspace-redesign`, owner visual review pending · FR-02, NFR-06

The owner asked for a visual in the Clients overview's Services card. A bar per service was tried first; the owner then chose one stacked bar under the list. The bar splits **enrollments**, not clients, so its parts do add up to its whole. The footnote names both totals ("8 enrollments · 7 clients").

- Each service row has a colour dot, its name, and its count of clients with a live (active or paused) enrollment. The rows are the bar's legend.
- Service colours are tokens (`--color-service-pt`, `-meso`, `-nutrition`): gold, grey and steel, the owner's choice over amber, violet and teal. They are spread in lightness so neighbouring segments stay apart. The dataviz validator passes colour-blind and normal-vision separation and 3:1 against the surface in both themes. It flags the lightness band and chroma floor, which a grey and a muted gold can't meet, so the legend dots and labels carry identity as well. A service keeps its colour wherever it is charted.
- The rows sit close together at the top, and the bar and footnote are pinned to the card's bottom.
- Segments have 2px gaps and the track's rounded ends. Hovering a segment shows its count and share; screen readers get the counts from the rows and a summary on the bar.
- "1 paused" appears in grey when clients in that service have only paused enrollments in it. `clientOverview` gains `pausedServices`.
- The rows spread over the card's height, so the card has no empty space.
- Selecting a row filters **All clients** by that service and scrolls to it. It clears search and status filters so the list matches the count. The roster's filter state moved back up to the page for this.

## Manual review

- [ ] Clients, dark and light: the dots match the bar's segments, the segments' sizes match the counts, and a paused note shows (pause a service on a client to see one).
- [ ] Select a service: All clients shows only that service, the Services filter shows it, and the page scrolls to the roster.
- [ ] At phone width the card stacks and the bar keeps its full width.
