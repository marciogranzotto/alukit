import { computed } from "@preact/signals";
import { idList } from "#core/commands/words.ts";
import type { V3 } from "../../../mesh/model.ts";
import type { GizmoPart, GizmoSpec } from "../../../viewer/gizmo.ts";
import type { Grab, Hit, ToolHandler, ToolPointer, Viewer } from "../../../viewer/scene.ts";
import type { Snap } from "../../../viewer/snap.ts";
import { rayPlane } from "../../../viewer/workplane.ts";
import { rotateBatch } from "../../edit/batches.ts";
import { type Axis, centreOf, ghostsOf, snapAngle, turn, typedAngle } from "../../edit/geometry.ts";
import { select, selection } from "../../focus.ts";
import { chord, describeKeys, onKey } from "../../keys.ts";
import type { Model } from "../../model.ts";
import { modifierWord } from "../../platform.ts";
import { model } from "../../store.ts";
import { checkPointer } from "../../viewport/pointer-label.ts";
import type { GestureSpec, Gestures } from "../drag.ts";
import { type MoveSet, moveSet, moveWords } from "../moves.ts";
import { createPreviewer } from "../preview.ts";
import {
  activeTool,
  drawOptions,
  fieldDone,
  gesture,
  hint,
  lastResult,
  typed,
  workPlane,
} from "../state.ts";
import { VALUE_START } from "./common.ts";

/**
 * The Rotate tool, `Q` (docs/ux/editing-audit.md E3.1, E-UX-5, E-UX-24; docs/ux/e3-decisions.md):
 * the selection turns about a world axis through a centre, as one `transform` step. The rings
 * of the gizmo stand at the selection's centre; a click on a snap (an end, a face, a groove, a
 * part's point) is the centre instead (point to point, E3.5), and Enter takes the selection's
 * centre. X, Y or Z (or → ← ↑, as Move locks) choose the axis, Z at first; the angle is typed
 * (`90`, `-45`, `=A / 2`) and Enter commits it, or a ring is dragged, in 15° steps, and the
 * release commits. The selection is drawn turned where it would go; after a typed angle or a
 * rest a dry run says what follows, frees or joins, as Move's preview does. Joined ends follow
 * (`transform`'s default); Alt frees them. Owner: E3.
 */

const RINGS: readonly GizmoPart[] = ["ring-x", "ring-y", "ring-z"];
const AXIS_KEYS: Readonly<Record<string, Axis>> = {
  x: "x",
  y: "y",
  z: "z",
  ArrowRight: "x",
  ArrowLeft: "y",
  ArrowUp: "z",
};
const num = (x: number) => String(Math.round(x * 100) / 100);
const q2 = (p: V3): V3 => p.map((x) => Math.round(x * 100) / 100 || 0) as unknown as V3;

export interface RotateDeps {
  /** The snap under the pointer, passing over what the view hides. */
  snap(e: ToolPointer): Snap | undefined;
  /** The body under the pointer, passing over what the view hides. */
  pick(e: ToolPointer): Hit | undefined;
}

export interface RotateTool {
  handler: ToolHandler;
  grab: Grab;
  /** Enter with no turn on: the centre is the selection's. */
  enter(): boolean;
  dispose(): void;
}

/** A turn on: the gesture, and what the rings and the module tell it. */
interface TurnSpec extends GestureSpec {
  /** A ring dragged: its axis and the angle so far. */
  ring(axis: Axis, deg: number): void;
}

export function createRotateTool(viewer: Viewer, gestures: Gestures, deps: RotateDeps): RotateTool {
  const preview = createPreviewer(
    viewer,
    () => gesture.peek()?.kind === "rotate",
    () => drawOptions.peek().prefer,
  );
  /** The turn on now, while its gesture is. */
  let live: TurnSpec | undefined;
  /** The rings this tool showed, to take away only those. */
  let shown: GizmoSpec | undefined;

  function showRings(at: V3): void {
    shown = { at, parts: RINGS };
    viewer.setGizmo(shown);
  }
  function hideRings(): void {
    if (shown && viewer.gizmo() === shown) viewer.setGizmo(undefined);
    shown = undefined;
  }

  /** What the selection turns, or why it cannot. */
  function setOf(m: Model, ids: Iterable<string>): MoveSet | { why: string } {
    const set = moveSet(m, ids);
    return "why" in set ? { why: set.why.replace("to move", "to turn") } : set;
  }

  /** A centre a press would take: the point, the gesture's label for it, and it in words. */
  interface Centre {
    p: V3;
    label: string;
    words: string;
    /** The snap's own label, when it is on one. */
    snap?: string;
  }

  /** The centre a press takes from what is there: the snap, else the body. */
  function centreAt(e: ToolPointer): Centre | undefined {
    const sn = deps.snap(e);
    if (sn) return { p: sn.p, label: sn.label, words: sn.tip ?? sn.label, snap: sn.label };
    const hit = deps.pick(e);
    return hit && { p: hit.p, label: `on ${hit.id}`, words: `on ${hit.id}` };
  }

  /**
   * What a press does with no turn on. With nothing selected it selects the body there
   * (`selects`), or nothing. With a selection it starts a turn about a centre: what is there,
   * else a point on the work plane, if there is one. The press and the label each ask it, at
   * their own place.
   */
  function pressAt(e: ToolPointer): { selects?: string } | { centre: Centre | undefined } {
    if (selection.peek().size === 0) {
      const hit = deps.pick(e);
      return hit ? { selects: hit.id } : {};
    }
    const there = centreAt(e);
    if (there) return { centre: there };
    const p = rayPlane(viewer.ray(e.clientX, e.clientY), workPlane.peek());
    return { centre: p && { p, label: "free", words: "on the work plane" } };
  }

  /** The words of a press with no turn on. */
  function pressWords(m: Model, at: ReturnType<typeof pressAt>): string {
    if (!("centre" in at)) {
      return at.selects === undefined
        ? "nothing here to turn · click a bar or a part to turn it"
        : `selects ${at.selects}, to turn it · click`;
    }
    const other = "Enter for the selection's centre, or drag a ring";
    if (!at.centre) return `nothing here for a centre · ${other}`;
    const set = setOf(m, selection.peek());
    if ("why" in set) return `can't turn it: ${set.why}`;
    return `centre: ${at.centre.words} · click it, ${other}`;
  }

  /** At rest (no turn on): the rings at the selection's centre, in Rotate, with a selection. */
  function rest(): void {
    if (live) return;
    const m = model.peek();
    const sel = selection.peek();
    if (activeTool.peek() !== "rotate" || !m || sel.size === 0) {
      hideRings();
      return;
    }
    const set = setOf(m, sel);
    if ("why" in set) hideRings();
    else showRings(centreOf(m, set));
  }

  function spec(m: Model, set: MoveSet, start: V3, startLabel: string): TurnSpec {
    let centre = start;
    let label = startLabel;
    let axis: Axis = "z";
    let ringDeg = 0;
    let now = 0;
    let why: string | undefined;
    let detach = false;
    const title = `Rotate ${idList(set.ids)}`;
    const rule = () => preview.flipped ?? drawOptions.peek().prefer;
    const about = () => q2(centre);

    function draw(): void {
      why = undefined;
      now = ringDeg;
      const text = typed.peek();
      if (text.trim() !== "") {
        const t = typedAngle(text, m.derived.params);
        if (t && "why" in t) why = t.why;
        else if (t) now = t.deg;
      }
      showRings(centre);
      viewer.setOverlay({
        ghosts: ghostsOf(m, set.bars, turn(axis, now, centre)),
        marker: { p: centre, kind: "point" },
        guide: { through: centre, axis },
      });
      const where = `about ${axis.toUpperCase()} through [${about().map(num).join(", ")}]`;
      gesture.value = {
        kind: "rotate",
        title,
        prompt:
          "type the angle, or drag a ring; X, Y or Z for the axis; click a snap to move the centre",
        reading: `${why ?? `${num(now)}° ${where}`}${detach ? ` · detached (${modifierWord("alt")})` : ""}`,
        snap: label,
      };
      if (why || now === 0) {
        preview.ask(undefined);
        return;
      }
      preview.ask({
        commands: (prefer) =>
          rotateBatch(set, { axis, deg: now, about: about() }, detach, prefer ?? rule()),
        at: centre,
        soon: text.trim() !== "",
        words: (r) => moveWords(r, detach),
      });
    }

    return {
      kind: "rotate",
      update(e) {
        if (e) detach = e.altKey;
        draw();
      },
      commit() {
        if (why) return { why };
        if (now === 0) return { why: "type the angle, or drag a ring" };
        return {
          commands: rotateBatch(set, { axis, deg: now, about: about() }, detach, rule()),
          what: `turn ${idList(set.ids)}`,
        };
      },
      key(e) {
        if (chord(e)) return false;
        const k = AXIS_KEYS[e.key];
        if (!k) return false;
        axis = k;
        draw();
        return true;
      },
      press(e) {
        // A click on a snap or a body moves the centre there; the rings take their own presses.
        const there = centreAt(e);
        if (there) {
          centre = there.p;
          label = there.label;
        }
        return "taken";
      },
      flip() {
        void preview.flip();
      },
      ring(k, deg) {
        axis = k;
        ringDeg = deg;
        if (typed.peek()) {
          typed.value = "";
          fieldDone.value++;
        }
        draw();
      },
      stop() {
        preview.reset();
        viewer.setOverlay({});
        hint.value = undefined;
        live = undefined;
        rest();
      },
    };
  }

  /** Starts a turn of the selection about `centre`. */
  function begin(centre: V3 | undefined, label: string): boolean {
    const m = model.peek();
    if (!m) return false;
    const set = setOf(m, selection.peek());
    if ("why" in set) {
      lastResult.value = { rev: m.rev, created: [], error: set.why };
      return false;
    }
    hint.value = undefined;
    const s = spec(m, set, centre ?? centreOf(m, set), centre ? label : "the selection's centre");
    live = s;
    gestures.start(s, undefined, false);
    return true;
  }

  const offGizmo = viewer.onGizmoDrag((g) => {
    if (activeTool.peek() !== "rotate" || !g.part.startsWith("ring-")) return;
    const k = g.part.slice(5) as Axis;
    const deg = snapAngle(g.angle ?? 0);
    if (g.phase === "start") {
      const at = shown && "at" in shown ? shown.at : undefined;
      if (!live && !begin(at, "the selection's centre")) return;
      live?.ring(k, 0);
      return;
    }
    // The view lost the pointer without a release: the turn ends with no step, as Esc ends a drag.
    if (g.phase === "cancel") {
      gestures.cancel();
      return;
    }
    live?.ring(k, deg);
    // The release commits a turn; a ring clicked without a turn leaves it on, to type the angle.
    if (g.phase === "end" && deg !== 0) gestures.enter();
  });

  const grab: Grab = {
    press(e) {
      if (gestures.live()) return gestures.press(e);
      const at = pressAt(e);
      if ("centre" in at) return at.centre ? begin(at.centre.p, at.centre.label) : false;
      // Nothing to turn yet: a click on a body selects it.
      if (at.selects === undefined) return false;
      select([at.selects], "replace");
      return true;
    },
    move(e, held) {
      if (gestures.live()) gestures.pointer(e, held);
    },
    release(e) {
      gestures.release(e);
    },
    cancel: () => gestures.cancel(),
    busy: () => gestures.live(),
  };

  // What a press would do, by the pointer, with a turn on or not. A ring takes a press first.
  const turning = computed(() => gesture.value?.kind);
  const offLabel = checkPointer(viewer, {
    on: () =>
      activeTool.value === "rotate" && (turning.value === undefined || turning.value === "rotate"),
    check(e) {
      const m = model.peek();
      if (!m) return;
      const say = (text: string, snap?: string) => {
        hint.value = {
          x: e.clientX,
          y: e.clientY,
          text,
          ...(snap !== undefined ? { snap } : {}),
        };
      };
      const part = viewer.gizmoPartAt(e.clientX, e.clientY);
      if (part?.startsWith("ring-")) {
        const axis = part.slice("ring-".length).toUpperCase();
        say(`drag the ring to turn about ${axis}, or click it and type the angle`);
        return;
      }
      if (live) {
        const there = centreAt(e);
        say(
          there
            ? `moves the centre: ${there.words} · click`
            : "nothing here: the centre stays · click a snap or a body to move it",
          there?.snap,
        );
        return;
      }
      const at = pressAt(e);
      say(pressWords(m, at), "centre" in at ? at.centre?.snap : undefined);
    },
    clear() {
      hint.value = undefined;
    },
  });

  // Rotate draws nothing at the pointer, so its moves are its label's alone.
  const handler: ToolHandler = {};

  const startKey = (e: KeyboardEvent): boolean =>
    !chord(e) &&
    activeTool.peek() === "rotate" &&
    !gestures.live() &&
    ((e.key.length === 1 && VALUE_START.test(e.key)) || AXIS_KEYS[e.key] !== undefined) &&
    selection.peek().size > 0 &&
    begin(undefined, "") &&
    gestures.key(e);

  const offs = [
    selection.subscribe(rest),
    model.subscribe(rest),
    activeTool.subscribe(rest),
    // Rotate with a selection and no turn on: a value typed, or an axis's key, starts a turn
    // about the selection's centre (so Q, X, 90, Enter turns 90° about X, as Blender's R X 90),
    // with the focus on an element too, whose own keys (the outline's arrows) come after.
    onKey("tool", startKey, 51),
    gestures.starting(startKey),
    describeKeys({
      id: "rotating",
      title: "While rotating (Q)",
      order: 16,
      rows: [
        {
          keys: ["Q"],
          does: "Rotate: click the centre, or Enter for the selection's centre; then type the angle or drag a ring",
        },
        {
          keys: ["X", "Y", "Z"],
          or: [["→"], ["←"], ["↑"]],
          does: "Turn about X, Y or Z (Z at first)",
        },
        {
          keys: ["0–9", "Enter"],
          does: "Type the angle in degrees, counter-clockwise looking down the axis",
        },
        { keys: ["Alt"], does: "Hold to free what joins the selection to the rest" },
        { keys: ["Tab"], does: "Flip the previewed joint where a turned end lands on a bar" },
      ],
    }),
  ];

  return {
    handler,
    grab,
    enter: () => !gestures.live() && selection.peek().size > 0 && begin(undefined, ""),
    dispose() {
      offLabel();
      offGizmo();
      for (const off of offs) off();
      preview.reset();
      hideRings();
    },
  };
}
