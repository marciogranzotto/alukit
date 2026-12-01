import { type Drawing, figureDrawing } from "../../mesh/drawing.ts";
import type { Figure } from "../../mesh/figure.ts";

/**
 * Drawings already made, by the figure's own content: each answer from the server brings its
 * figures anew, and a drawing depends on nothing else, not even the theme, which colours it. The
 * least recently shown go first. The limit holds more than a list shows at once.
 */
const KEPT = 200;
const made = new Map<string, Drawing>();

export function drawingOf(f: Figure): Drawing {
  const key = JSON.stringify(f);
  const d = made.get(key) ?? figureDrawing(f);
  made.delete(key);
  made.set(key, d);
  if (made.size > KEPT) made.delete(made.keys().next().value as string);
  return d;
}
