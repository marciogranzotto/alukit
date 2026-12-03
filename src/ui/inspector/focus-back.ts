import { useLayoutEffect, useRef } from "preact/hooks";

/**
 * Gives the focus back to a control that a browser took it from (docs/notes/butt-connectors-3d.md,
 * "Focus after a revision, or a control turned off"). A browser takes the focus from a control that
 * is turned off, at its next rendering, and from one that leaves the page, and the focus goes to
 * nothing; it doesn't give it back. A move of the element, as Preact makes them without
 * `moveBefore`, takes it too.
 *
 * What lost the focus is kept, as the component's own mark for it, until the focus goes back:
 * - **Turned off:** a focusout to nothing from one of its controls that is off then.
 * - **Gone or moved:** one that had the focus as the component drew, with the focus on nothing once
 *   that drawing is done. Chrome tells an element that it lost the focus while it is still on the
 *   page, so the focusout alone can't say that it went.
 *
 * It is forgotten when the person moves on: a press of the pointer, a key pressed (but a held key's
 * repeat), or the focus going anywhere. Otherwise it waits with no time limit, as a control can be
 * off for long, while the project is read-only, say. A loss in a press isn't kept at all. The focus
 * goes back only from nothing, to where `to` says, once that is there: after each drawing and as
 * soon as the loss is kept. With `onlyAsked`, only once `ask` has been called for that loss.
 */
export function useFocusBack<T>(o: {
  /** What of the component's an element is, to find it or what took its place later. */
  mark: (el: Element) => T | undefined;
  /** Where the focus goes back to, for what lost it; nothing to wait, as it is off for now. */
  to: (lost: T) => HTMLElement | null | undefined;
  /** Whether another rule says where the focus goes, for now. */
  waits?: () => boolean;
  /** Whether a loss waits for `ask`. */
  onlyAsked?: boolean;
}): { ask: () => void } {
  // The latest drawing's, for what the listeners call between drawings.
  const latest = useRef(o);
  latest.current = o;
  const lost = useRef<{ mark: T; asked: boolean } | undefined>(undefined);

  const attempt = () => {
    const l = lost.current;
    const { to, waits, onlyAsked } = latest.current;
    if (!l || (onlyAsked && !l.asked) || waits?.()) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const el = to(l.mark);
    if (!el) return;
    lost.current = undefined;
    el.focus();
  };

  // What of the component's has the focus as it draws.
  const active = document.activeElement;
  const held = active && active !== document.body ? o.mark(active) : undefined;
  useLayoutEffect(() => {
    const now = document.activeElement;
    if (held !== undefined && (!now || now === document.body)) {
      lost.current = { mark: held, asked: false };
    }
    attempt();
  });

  useLayoutEffect(() => {
    let pressing = false;
    const out = (e: Event) => {
      const { target, relatedTarget } = e as FocusEvent;
      if (relatedTarget || pressing || !(target as HTMLInputElement | null)?.disabled) return;
      const mark = latest.current.mark(target as Element);
      if (mark === undefined) return;
      lost.current = { mark, asked: false };
      attempt();
    };
    const forget = () => {
      lost.current = undefined;
    };
    // A key pressed with the focus on nothing is a shortcut typed on the page: the person has moved
    // on. A held key's repeat is no new key: the Ctrl of a Ctrl+Z on the control, still held.
    const key = (e: Event) => {
      if (!(e as KeyboardEvent).repeat) forget();
    };
    const press = () => {
      pressing = true;
      forget();
    };
    const release = () => {
      pressing = false;
    };
    document.addEventListener("focusout", out);
    document.addEventListener("focusin", forget);
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    document.addEventListener("pointerup", release);
    document.addEventListener("pointercancel", release);
    return () => {
      document.removeEventListener("focusout", out);
      document.removeEventListener("focusin", forget);
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", release);
    };
  }, []);

  return {
    ask() {
      if (!lost.current) return;
      lost.current.asked = true;
      attempt();
    },
  };
}
