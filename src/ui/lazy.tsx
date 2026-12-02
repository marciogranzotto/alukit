import { batch, computed, type ReadonlySignal, signal } from "@preact/signals";
import { type ComponentType, createContext } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { isTabStop } from "./tab-stop.ts";

/** What `lazy` gives its component besides rendering it. */
export interface LazyPart {
  /**
   * Asks for the chunk before anything shows the part. A failure then shows nothing, since nobody
   * needs it yet, and the part asks again when it is shown.
   */
  preload(): Promise<void>;
  /**
   * Whether the part is still on its way: not loaded, and with no failure in its place. For the
   * region around it to say so (`aria-busy`), since the part itself renders nothing until then.
   */
  readonly loading: ReadonlySignal<boolean>;
}

/**
 * What came of the last request that a Try again press asked for, in any part; `n` tells the same
 * words said twice apart.
 */
const outcome = signal<{ text: string; n: number } | undefined>(undefined);
function announce(text: string): void {
  outcome.value = { text, n: (outcome.peek()?.n ?? 0) + 1 };
}

/**
 * The live region that says what came of a Try again press, in every part, and nothing else:
 * rendered once, with the app (shell/StatusBar.tsx). It is on the page before it has anything to
 * say, as a region that comes with its words may not be announced, and takes neither room nor the
 * focus. It is not the toasts' region: there, a toast on show would keep these words out, or be
 * said again after them.
 */
export function LazyStatus() {
  const said = outcome.value;
  return (
    <div class="sr-only" role="status" data-testid="lazy-status">
      {said && <span key={said.n}>{said.text}</span>}
    </div>
  );
}

/**
 * In a part that takes the place of a Try again that has the focus: what had the focus when the
 * part was first shown, which a dialog in it gives the focus back to when it closes. By the time
 * the dialog opens, Try again has gone, and nothing has the focus. Otherwise there is none.
 */
export const ShownFrom = createContext<{ readonly current: Element | null } | undefined>(undefined);

/** Whether an element is a heading that shows and could have the focus. */
const isHeading = (el: HTMLElement) =>
  /^H[1-6]$/.test(el.tagName) &&
  el.offsetHeight > 0 &&
  el.checkVisibility({ visibilityProperty: true }) &&
  el.closest("[inert]") === null;

/** A part's elements, in the page's order: what `place` holds, but for what it held `before`. */
const partOf = (place: HTMLElement, before: ReadonlySet<Element>) =>
  [...place.children]
    .filter((el) => !before.has(el))
    .flatMap((el) => [el, ...el.querySelectorAll("*")]) as HTMLElement[];

/**
 * Where the focus goes in a part that has come where its failure was, in `place`, and never a
 * control: Enter still held down, or pressed again, would act on it. It is the part's first
 * heading, if Tab would stop at nothing in the part before it. Otherwise it is what holds the part
 * and takes up room. From either, Tab goes on to the part's first control, as long as what holds
 * the part holds no other control before it. `before` is what `place` held with the failure, so
 * the rest of it is the part. Nothing is focused to find out where to go.
 *
 * What holds the part was there before it, and stays when the part draws all of itself again, as
 * a sheet does when its numbers come: what a part draws first is no place to leave the focus on.
 * A part with nothing to show takes up no room, so the focus is then further out, and Tab goes on
 * from there, which may be to a control before the part.
 */
function partPlace(place: HTMLElement, before: ReadonlySet<Element>): HTMLElement | null {
  const first = partOf(place, before).find((el) => isTabStop(el) || isHeading(el));
  if (first && !isTabStop(first)) return first;
  let holder: HTMLElement | null = place;
  while (holder && holder.offsetHeight === 0) holder = holder.parentElement;
  return holder;
}

/**
 * The same rule, counted back from a control that the part asked to focus as it came
 * (`focusOnArrival`): the last heading before the control, if Tab would stop at nothing between
 * them; otherwise the nearest element around the control, within `place`, that takes up room, is
 * no control itself, and holds no Tab stop before the control. One Tab goes on from either to the
 * control. Null if none qualifies, and the part's own place is used: none of the parts that ask
 * today (Split, a hole, a bar's joints, a connection's field) is such a case (read).
 */
function askedPlace(
  control: HTMLElement,
  place: HTMLElement,
  before: ReadonlySet<Element>,
): HTMLElement | null {
  const part = partOf(place, before);
  for (let i = part.indexOf(control) - 1; i >= 0; i--) {
    const el = part[i] as HTMLElement;
    if (isTabStop(el)) break;
    if (isHeading(el)) return el;
  }
  for (let up = control.parentElement; up && place.contains(up); up = up.parentElement) {
    if (up.offsetHeight === 0 || isTabStop(up)) continue;
    const inside = [...up.querySelectorAll("*")];
    if (!inside.slice(0, inside.indexOf(control)).some((el) => isTabStop(el))) return up;
  }
  return null;
}

/**
 * Gives a part's place the focus. It can have it only while it does, so a click in it or Tab never
 * stops there. What holds a part, or a control, unlike a heading, shows its ring inside its edge,
 * where nothing cuts it off (base.css).
 */
function focusOn(at: HTMLElement): void {
  if (at.hasAttribute("tabindex")) {
    at.focus();
    return;
  }
  at.tabIndex = -1;
  if (!isHeading(at)) at.dataset.lazyPlace = "";
  const left = () => {
    // Another window has the focus for now: this is still where it is in this one.
    if (document.activeElement === at) return;
    at.removeEventListener("blur", left);
    at.removeAttribute("tabindex");
    delete at.dataset.lazyPlace;
  };
  at.addEventListener("blur", left);
  at.focus();
}

/**
 * A part that comes where its failure was, after a Try again press or with Try again still
 * focused: from its first render until its own effects have run, or it has unmounted. What it asks
 * to focus meanwhile comes to `focusOnArrival`.
 */
interface Arrival {
  /** What held Try again, if Try again still had the focus; null if the focus had gone on. */
  readonly place: HTMLElement | null;
  /** What `place` held with the failure: the rest of it is the part. */
  readonly before: ReadonlySet<Element>;
  /** The control the part asked to focus before its place had the focus. */
  asked?: HTMLElement;
  /** Where the focus was put. */
  placed?: HTMLElement;
}
let arrival: Arrival | undefined;

/**
 * For a control that a part asks to focus, a field or a form that an action asked to open (the
 * inspector's `focusAsked`). False when no part is coming where its failure was: the caller's own
 * rule applies. Else true, and the control is not focused: the key that pressed Try again, still
 * held down or pressed again, would act on it. If Try again had the focus, the focus goes where
 * `askedPlace` says, counted back from the control, and one Tab goes on to it. If the focus had
 * gone on from Try again, it stays where it is.
 */
export function focusOnArrival(control: HTMLElement): boolean {
  const a = arrival;
  if (!a) return false;
  if (!a.place) return true;
  if (!a.placed) {
    a.asked = control;
    return true;
  }
  // Asked once the part's place had the focus: on from there, if it still has it.
  if (document.activeElement === a.placed) {
    const at = askedPlace(control, a.place, a.before);
    if (at && at !== a.placed) {
      a.placed = at;
      focusOn(at);
    }
  }
  return true;
}

/**
 * A component whose code loads when it is first rendered, or earlier when asked to (`preload`), in
 * a chunk of its own (docs/ux/integration-decisions.md), so the page parses less before it draws
 * the model. The parts of the app only some flows need (a sheet other than the cut list, project
 * settings, the corner inspector) are fetched by `import()` the first time the flow opens. The
 * fields of what is selected are fetched once a frame has drawn the model (the inspector preloads
 * them), or sooner if something is selected first. Until the chunk is in, the component renders
 * nothing; the chunk is fetched once, and every later render is the component itself.
 *
 *     const Settings = lazy(() => import("./shell/Settings.tsx").then((m) => m.Settings));
 *
 * Render it only where the flow is open (`{settingsOpen.value && <Settings />}`), so a closed
 * flow costs no request. A chunk that does not load (the server stopped, or the tab is older than
 * a rebuild) says so where the component would be, with Try again, which asks for it again at the
 * same address; so does the flow when it next opens (the component mounts again). Chromium
 * fetches a module again after a failed `import()` (tests/e2e/lazy.spec.ts); a browser that keeps
 * the failure still has the message's advice, to reload the page.
 *
 * The button keeps the focus through a retry and another failure. When the part loads, what it
 * focuses itself has the focus (a dialog). Else, if the button still has it, it goes to the part's
 * heading or to what holds it, never to a control (`partPlace`); if the part asks to focus a
 * control as it comes, it goes to the heading or what holds the control, counted back from it
 * (`focusOnArrival`). Else, if the focus has gone on, it stays there, and nothing the part opens
 * after a press takes it.
 *
 * Each failure a person sees is announced once. One that nobody pressed Try again for (on the
 * part's first showing, or when it mounts again and asks again) is an alert where the part would
 * be. What comes of a request that a press asked for, or joined, is said by `LazyStatus` alone,
 * whether it failed again or loaded. A failure shown when the part mounts again is not news, and is
 * not said again; a request that the part makes on its own and that loads says nothing.
 *
 * Preact's own `lazy` is in `preact/compat`, which installs React-compatibility hooks into every
 * render (`options.vnode`, `options.event`, …) when imported; this app is not a compat app, and
 * this is the part of it the app needs.
 */
export function lazy<P extends object>(
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> & LazyPart {
  const loaded = signal<ComponentType<P> | undefined>(undefined);
  /**
   * The last failure while the part was shown: its count, and whether a Try again press asked for
   * the request that failed.
   */
  const failed = signal<{ why: string; n: number; pressed: boolean } | undefined>(undefined);
  /** Whether a request for the chunk is on its way. */
  const asking = signal(false);
  /** The request on its way, or the one that loaded the chunk. */
  let request: Promise<void> | undefined;
  /** Whether a Try again press asked for the request on its way, or joined it. */
  let pressed = false;
  /** Whether the chunk came of a request that a press asked for. */
  let loadedByPress = false;
  /** How many of the part are on the page now. */
  let shown = 0;
  const ask = (press = false): Promise<void> => {
    if (press) pressed = true;
    if (request) return request;
    asking.value = true;
    request = load().then(
      (c) =>
        batch(() => {
          loadedByPress = pressed;
          if (pressed && shown > 0) announce("This part of the app has loaded.");
          pressed = false;
          loaded.value = c;
          failed.value = undefined;
          asking.value = false;
        }),
      (e: unknown) =>
        batch(() => {
          const byPress = pressed;
          request = undefined;
          pressed = false;
          asking.value = false;
          if (shown === 0) return;
          const why = e instanceof Error ? e.message : String(e);
          failed.value = { why, n: (failed.peek()?.n ?? 0) + 1, pressed: byPress };
          if (byPress) announce(`This part of the app still did not load (${why}).`);
        }),
    );
    return request;
  };
  function Lazy(props: P) {
    const C = loaded.value;
    const failure = failed.value;
    const box = useRef<HTMLDivElement>(null);
    // A failure already shown when this one mounted was said where it was shown: it is no news.
    const [stale] = useState(() => failed.peek()?.n);
    // The first other failure it shows that no press asked for is an alert; `LazyStatus` says what
    // comes of a press. The message for each is another element, so that no alert is changed, and
    // so said a second time.
    const alerted = useRef<number | undefined>(undefined);
    if (failure && failure.n !== stale && !failure.pressed) alerted.current ??= failure.n;
    // Read before this render reaches the page, while Try again may still have the focus.
    const place = box.current?.contains(document.activeElement) ? box.current.parentElement : null;
    const before = place && new Set(place.children);
    const [shownFrom] = useState(() => document.activeElement);
    const from = useRef<Element | null>(null);
    from.current = place && shownFrom;
    // The part comes where its failure was, after a press or with Try again still focused. What
    // it asks to focus, from now until its effects have run or it unmounts, comes to
    // `focusOnArrival`. Set as it renders, since the part's own layout effects run before this
    // one's.
    const mine = useRef<Arrival | undefined>(undefined);
    if (C && box.current && (place || loadedByPress) && !mine.current) {
      mine.current = { place, before: before ?? new Set() };
      arrival = mine.current;
    }
    // Gone before its effects ran, as when the selection changes at once, it is no longer coming:
    // Preact runs no passive effect of a component that has unmounted, but every layout effect's
    // cleanup as it unmounts.
    useLayoutEffect(
      () => () => {
        if (mine.current !== undefined && arrival === mine.current) arrival = undefined;
      },
      [],
    );
    useEffect(() => {
      shown++;
      void ask();
      return () => {
        shown--;
      };
    }, []);
    // After the part's own layout effects, where a dialog takes the focus, and where what the part
    // asks to focus has come to `focusOnArrival`.
    useLayoutEffect(() => {
      from.current = null;
      const lost = document.activeElement === null || document.activeElement === document.body;
      if (!C || !place || !before || !lost) return;
      const a = mine.current;
      const at = (a?.asked && askedPlace(a.asked, place, before)) || partPlace(place, before);
      if (!at) return;
      focusOn(at);
      if (a) a.placed = at;
    }, [C]);
    // After the part's own effects too: from now on, what it asks to focus is for it to say.
    useEffect(() => {
      if (arrival !== undefined && arrival === mine.current) arrival = undefined;
    }, [C]);
    if (C) {
      return (
        <ShownFrom.Provider value={from}>
          <C {...props} />
        </ShownFrom.Provider>
      );
    }
    if (!failure) return null;
    return (
      <div ref={box} class="lazy-failed">
        <p
          key={failure.n}
          class="msg-error"
          role={failure.n === alerted.current ? "alert" : undefined}
        >
          This part of the app did not load ({failure.why}). Try again, or reload the page.
        </p>
        {/* Never `disabled`, which would drop the focus: a press while it asks is the same ask.
            Both its labels are laid out, so that it keeps its size as one takes over. */}
        <button
          type="button"
          class="btn"
          aria-disabled={asking.value ? "true" : undefined}
          onClick={() => void ask(true)}
        >
          <span aria-hidden={asking.value}>Try again</span>
          <span aria-hidden={!asking.value}>Trying again…</span>
        </button>
      </div>
    );
  }
  return Object.assign(Lazy, {
    preload: () => ask(),
    loading: computed(() => loaded.value === undefined && failed.value === undefined),
  });
}
