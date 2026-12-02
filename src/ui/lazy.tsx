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

/** What came of the last Try again, in any part; `n` tells the same words said twice apart. */
const outcome = signal<{ text: string; n: number } | undefined>(undefined);
function announce(text: string): void {
  outcome.value = { text, n: (outcome.peek()?.n ?? 0) + 1 };
}

/**
 * The live region that says what came of Try again, in every part: rendered once, with the app
 * (shell/StatusBar.tsx). It is on the page before it has anything to say, as a region that comes
 * with its words may not be announced, and takes neither room nor the focus. It is not the toasts'
 * region: there, a toast on show would keep these words out, or be said again after them.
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

/**
 * Moves the focus to a part that has come where its failure was, in `place`, and never to a
 * control: Enter still held down, or pressed again, would act on it. The focus goes to the part's
 * first heading, if Tab would stop at nothing in the part before it. Otherwise it goes to what
 * holds the part and takes up room. From either, Tab goes on to the part's first control, as long
 * as what holds the part holds no other control before it. `before` is what `place` held with the
 * failure, so the rest of it is the part. Nothing is focused to find out where to go.
 *
 * What holds the part was there before it, and stays when the part draws all of itself again, as
 * a sheet does when its numbers come: what a part draws first is no place to leave the focus on.
 * A part with nothing to show takes up no room, so the focus is then further out, and Tab goes on
 * from there, which may be to a control before the part. Where the focus goes can have it only
 * while it does, so a click in it or Tab never stops there.
 */
function focusPart(place: HTMLElement, before: ReadonlySet<Element>): void {
  const part = [...place.children]
    .filter((el) => !before.has(el))
    .flatMap((el) => [el, ...el.querySelectorAll("*")]) as HTMLElement[];
  const first = part.find((el) => isTabStop(el) || isHeading(el));
  let holder: HTMLElement | null = place;
  while (holder && holder.offsetHeight === 0) holder = holder.parentElement;
  const at = first && !isTabStop(first) ? first : holder;
  if (!at) return;
  if (at.hasAttribute("tabindex")) {
    at.focus();
    return;
  }
  at.tabIndex = -1;
  if (at === holder) at.dataset.lazyPlace = "";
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
 * A component whose code loads when it is first rendered (docs/ux/integration-decisions.md): the
 * parts of the app only some flows need (a sheet other than the cut list, project settings, the
 * corner inspector, the fields of what is selected) are their own chunks, fetched by `import()`
 * the first time the flow opens, so the page parses less before it draws the model. Until the
 * chunk is in, it renders nothing; the chunk is fetched once, and every later render is the
 * component itself.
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
 * focuses itself has the focus (a dialog); else, if the button still has it, it goes to the part's
 * heading or to what holds it, never to a control (`focusPart`); else it stays where it has gone.
 * The first failure is an alert; what comes of each Try again is announced once, by `LazyStatus`.
 *
 * Preact's own `lazy` is in `preact/compat`, which installs React-compatibility hooks into every
 * render (`options.vnode`, `options.event`, …) when imported; this app is not a compat app, and
 * this is the part of it the app needs.
 */
export function lazy<P extends object>(
  load: () => Promise<ComponentType<P>>,
): ComponentType<P> & LazyPart {
  const loaded = signal<ComponentType<P> | undefined>(undefined);
  /** The last failure while the part was shown, and its count. */
  const failed = signal<{ why: string; n: number } | undefined>(undefined);
  /** Whether a request for the chunk is on its way. */
  const asking = signal(false);
  /** The request on its way, or the one that loaded the chunk. */
  let request: Promise<void> | undefined;
  /** How many of the part are on the page now. */
  let shown = 0;
  const ask = (): Promise<void> => {
    if (request) return request;
    asking.value = true;
    request = load().then(
      (c) =>
        batch(() => {
          if (failed.peek() && shown > 0) announce("This part of the app has loaded.");
          loaded.value = c;
          failed.value = undefined;
          asking.value = false;
        }),
      (e: unknown) =>
        batch(() => {
          request = undefined;
          asking.value = false;
          if (shown === 0) return;
          const why = e instanceof Error ? e.message : String(e);
          const last = failed.peek();
          failed.value = { why, n: (last?.n ?? 0) + 1 };
          if (last) announce(`This part of the app still did not load (${why}).`);
        }),
    );
    return request;
  };
  function Lazy(props: P) {
    const C = loaded.value;
    const failure = failed.value;
    const box = useRef<HTMLDivElement>(null);
    // The failure this one showed first is an alert. `LazyStatus` says the rest, and the message
    // for each is another element, so that no alert is changed, and so said a second time.
    const first = useRef<number | undefined>(undefined);
    if (failure) first.current ??= failure.n;
    // Read before this render reaches the page, while Try again may still have the focus.
    const place = box.current?.contains(document.activeElement) ? box.current.parentElement : null;
    const before = place && new Set(place.children);
    const [shownFrom] = useState(() => document.activeElement);
    const from = useRef<Element | null>(null);
    from.current = place && shownFrom;
    useEffect(() => {
      shown++;
      void ask();
      return () => {
        shown--;
      };
    }, []);
    // After the part's own layout effects, where a dialog takes the focus.
    useLayoutEffect(() => {
      from.current = null;
      const lost = document.activeElement === null || document.activeElement === document.body;
      if (C && place && before && lost) focusPart(place, before);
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
          role={failure.n === first.current ? "alert" : undefined}
        >
          This part of the app did not load ({failure.why}). Try again, or reload the page.
        </p>
        {/* Never `disabled`, which would drop the focus: a press while it asks is the same ask.
            Both its labels are laid out, so that it keeps its size as one takes over. */}
        <button
          type="button"
          class="btn"
          aria-disabled={asking.value ? "true" : undefined}
          onClick={() => void ask()}
        >
          <span aria-hidden={asking.value}>Try again</span>
          <span aria-hidden={!asking.value}>Trying again…</span>
        </button>
      </div>
    );
  }
  return Object.assign(Lazy, {
    preload: ask,
    loading: computed(() => loaded.value === undefined && failed.value === undefined),
  });
}
