import { computed, signal } from "@preact/signals";
import type { Projection, SectionPlane, ToolPointer, Viewer } from "../../viewer/scene.ts";
import type { Corner } from "../corners.ts";
import type { Hover, Shown } from "../focus.ts";

/**
 * The viewport's state, which other regions read: the viewer once the viewport has made it (the
 * tools wire themselves to it; the view controls drive its camera), the projection, the section
 * plane, and the display toggles (joint markers, problem badges, colour by). Owner: S3.
 */

export const viewer = signal<Viewer | undefined>(undefined);
/**
 * Whether a frame has drawn a model since the page opened (the viewer's `modelFrame`), not only
 * been given one. What must not delay the first draw waits for it.
 */
export const modelDrawn = signal(false);
export const projection = signal<Projection>("perspective");
/** The section clipping plane (§8), when it is on. */
export const sectionPlane = signal<SectionPlane | undefined>(undefined);

/**
 * The joint markers (D-UX-23; review m8): `problems`, the default, draws the open and failed
 * corners, and a joined one while it is hovered or selected; `all` draws every corner; `off`
 * none. The Joints button steps through them in that order, so its first press still hides them.
 */
export type JointMarkers = "problems" | "off" | "all";
export const jointMarkers = signal<JointMarkers>("problems");
/** Whether the view draws joint markers at all. */
export const showJoints = computed(() => jointMarkers.value !== "off");
/**
 * Whether the view draws the butts' connectors (bc), for this tab: their drawing, their picking
 * in Select, and their part of a selection's box. It changes nothing else, and hides nothing:
 * what is hidden of them (`hidden`) stays so when they are shown again.
 */
export const showConnectors = signal(true);
/** Whether the view draws the problems on their entities (S3.7). */
export const showProblems = signal(true);
/** What colours the bodies: their finish (the default), or their item, with a legend (S3.10). */
export const colourBy = signal<"finish" | "item">("finish");

/** The pointer over the 3D view's canvas: its last event, and whether a button is down. */
export interface ViewPointer {
  e: ToolPointer;
  pressed: boolean;
}

/**
 * Where the pointer is on the canvas now, undefined while it is anywhere else. What a tool
 * remembers of it stays after it leaves; this doesn't (`trackPointer`, pointer-label.ts).
 */
export const viewPointer = signal<ViewPointer | undefined>(undefined);

/** The drawn revision's corners (src/ui/corners.ts), as the joint markers show them. */
export const drawnCorners = signal<readonly Corner[]>([]);

/**
 * What the view's pointer is on, as the hover holds it. Always a new value, with a connector's
 * record (bc) only when this hover is on one, so none is left from the last.
 */
export function viewHover(id: string, connector?: string): Hover {
  return { ids: [id], from: "view", ...(connector === undefined ? {} : { connector }) };
}

/**
 * Whether a Show dims the rest of the model: when its caller asks (`isolate`, as the legend
 * does), and always for a problem, which B §5.3 shows with "others dimmed" until Esc.
 */
export function ghostsRest(s: Pick<Shown, "isolate" | "problem">): boolean {
  return s.isolate || s.problem !== undefined;
}
