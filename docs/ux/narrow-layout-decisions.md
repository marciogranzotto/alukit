# Narrow windows and large text: decisions

Follow-ups from the connectors' designer review ("The phone", "The inspector at large text" in
`docs/notes/butt-connectors-3d.md`).

## Findings (measured on the build before)

- At 390 × 844 the page was 501 px wide; at 200 % zoom (640 px) the inspector's value column began
  at x 631.8. Cause (read from `shell.css`): `.main` is a grid whose columns keep least widths,
  `minmax(180px, …)`, `minmax(320px, 1fr)` and `minmax(240px, …)`, plus two 6 px splitters, so the
  least width is 752 px; `.app` clips (`overflow: hidden`), so the excess was cut off, not scrolled.
- With the text tokens doubled the inspector's value column was about 70 px wide.

## Decisions

1. **Under 800 px the columns stack** (`@media (max-width: 799px)` in `shell.css`): the 3D view
   first (60 % of the work area, at least 260 px), then the inspector, then the parts and outline,
   in one column that scrolls up and down (`.main`). The splitters are hidden, as there is nothing
   to resize. The catalog overlay takes the full width; the top bar wraps. The sheets are unchanged
   (they already are a panel at the foot). 800 px is where the three columns' least widths fit.
   The desktop layout (1280 × 800) has no rule changed.
2. **A value goes under its label where the inspector is narrow** (`@container insp (max-width:
   16em)` in `inspector.css`). The inspector (`.props`) is a size container; `em` there is the
   body's size, so doubled text halves the room in `em` and the same rule serves a narrow column
   and large text. At 1× the column is about 21 em (17 em at its least width), so nothing stacks at
   the usual size. Container queries were already used (`tables.css`, the problems list; the
   command row).
3. **Scrolling into view stays inside one scroller.** `scrollIntoView` scrolls every ancestor and
   so moved the clipped app sideways. `revealNearest` (`src/ui/reveal.ts`, with `revealIn` and
   `scrollerOf`, moved out of `inspector/`) sets `scrollTop` of the nearest vertical scroller only.
   Used by Fields, Joints, OtherFields, the parameters' rows and the outline. With the stacked
   layout that scroller is `.main`.
