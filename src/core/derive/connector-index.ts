import type { V3 } from "../vec.ts";

/**
 * Which boxes are near a box, from a grid of cells, for placing connectors (bc;
 * docs/notes/butt-connectors-3d-plan.md §6). It only saves time: it returns exactly the boxes that
 * a scan of them all would, however large or far away they are.
 */

/** A cell's side, in mm. */
const CELL = 250;
/**
 * Cells along each axis, so a cell's key is one number below 2^51. A coordinate outside them
 * counts as the nearest cell, for a stored box and for one asked about alike: ranges that overlap
 * still do once both are clamped, so no box is ever hidden.
 */
const SPAN = 2 ** 17;
/** A box over more cells than this is kept apart, and checked each time. */
const MOST_CELLS = 4096;

interface Entry {
  id: number;
  lo: V3;
  hi: V3;
}

const cell = (v: number) => Math.min(SPAN - 1, Math.max(0, Math.floor(v / CELL) + SPAN / 2));

/**
 * Every cell a box covers, or undefined when that is more than MOST_CELLS, or it isn't finite. The
 * cells are only listed once they are counted, so a long diagonal bar never fills the grid.
 */
function cellsOf(lo: V3, hi: V3): number[] | undefined {
  const [x0, y0, z0] = lo.map(cell) as [number, number, number];
  const [x1, y1, z1] = hi.map(cell) as [number, number, number];
  const count = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
  // Written so that a count that isn't a number is one too many.
  if (!(count <= MOST_CELLS) || ![...lo, ...hi].every(Number.isFinite)) return undefined;
  const out: number[] = [];
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) out.push((x * SPAN + y) * SPAN + z);
    }
  }
  return out;
}

/** Whether a gap shows between two boxes. Nothing shows beside a number that isn't one. */
function clear(e: Entry, lo: V3, hi: V3): boolean {
  for (let a = 0; a < 3; a++) {
    if ((e.lo[a] as number) > (hi[a] as number)) return true;
    if ((e.hi[a] as number) < (lo[a] as number)) return true;
  }
  return false;
}

export class BoxIndex {
  readonly #all: Entry[] = [];
  readonly #cells = new Map<number, Entry[]>();
  /** The boxes kept out of the grid: too large for it, or not finite. */
  readonly #apart: Entry[] = [];

  add(id: number, lo: V3, hi: V3): void {
    const e = { id, lo, hi };
    this.#all.push(e);
    const cells = cellsOf(lo, hi);
    if (!cells) {
      this.#apart.push(e);
      return;
    }
    for (const c of cells) {
      const here = this.#cells.get(c);
      if (here) here.push(e);
      else this.#cells.set(c, [e]);
    }
  }

  /** The boxes that overlap or touch one, each once, in id order. */
  near(lo: V3, hi: V3): number[] {
    const cells = cellsOf(lo, hi);
    const found = new Set<number>();
    const look = (entries: readonly Entry[]) => {
      for (const e of entries) if (!found.has(e.id) && !clear(e, lo, hi)) found.add(e.id);
    };
    if (cells) {
      look(this.#apart);
      for (const c of cells) look(this.#cells.get(c) ?? []);
    } else look(this.#all);
    return [...found].sort((a, b) => a - b);
  }
}
