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
  /** The last look that came to it (`BoxIndex.near`), so that a box in many cells is read once. */
  look: number;
}

const cell = (v: number) => Math.min(SPAN - 1, Math.max(0, Math.floor(v / CELL) + SPAN / 2));

/**
 * The cells a box covers, as the first and last along each axis (x0, x1, y0, y1, z0, z1), or
 * undefined when that is more than MOST_CELLS, or it isn't finite. The cells are only gone through
 * once they are counted, so a long diagonal bar never fills the grid.
 */
function rangeOf(lo: V3, hi: V3): readonly number[] | undefined {
  const [x0, y0, z0] = [cell(lo[0]), cell(lo[1]), cell(lo[2])];
  const [x1, y1, z1] = [cell(hi[0]), cell(hi[1]), cell(hi[2])];
  const count = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
  // Written so that a count that isn't a number is one too many.
  if (!(count <= MOST_CELLS)) return undefined;
  for (let a = 0; a < 3; a++) {
    if (!Number.isFinite(lo[a]) || !Number.isFinite(hi[a])) return undefined;
  }
  return [x0, x1, y0, y1, z0, z1];
}

const key = (x: number, y: number, z: number) => (x * SPAN + y) * SPAN + z;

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
  /** How many looks there have been (`near`). */
  #looks = 0;

  add(id: number, lo: V3, hi: V3): void {
    const e = { id, lo, hi, look: 0 };
    this.#all.push(e);
    const r = rangeOf(lo, hi);
    if (!r) {
      this.#apart.push(e);
      return;
    }
    const [x0, x1, y0, y1, z0, z1] = r as [number, number, number, number, number, number];
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const c = key(x, y, z);
          const here = this.#cells.get(c);
          if (here) here.push(e);
          else this.#cells.set(c, [e]);
        }
      }
    }
  }

  /**
   * The boxes that overlap or touch one, each once, in id order. A box in several cells is
   * checked once: each look marks what it has read, so nothing is gathered in a set.
   */
  near(lo: V3, hi: V3): number[] {
    const look = ++this.#looks;
    const found: number[] = [];
    const read = (entries: readonly Entry[]) => {
      for (const e of entries) {
        if (e.look === look) continue;
        e.look = look;
        if (!clear(e, lo, hi)) found.push(e.id);
      }
    };
    const r = rangeOf(lo, hi);
    if (r) {
      read(this.#apart);
      const [x0, x1, y0, y1, z0, z1] = r as [number, number, number, number, number, number];
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          for (let z = z0; z <= z1; z++) {
            const here = this.#cells.get(key(x, y, z));
            if (here) read(here);
          }
        }
      }
    } else read(this.#all);
    found.sort((a, b) => a - b);
    // Two boxes added with one id are one, as they are to a scan.
    return found.filter((id, i) => i === 0 || id !== found[i - 1]);
  }
}
