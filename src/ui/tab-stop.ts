/**
 * Whether an element is a control that Tab stops at: its `tabIndex` is not negative, it shows, and
 * neither it nor anything around it is off. This is read from the page. Nothing is focused to
 * find out, as that could run what a control does on focus or blur, or scroll to it.
 *
 * `:disabled` covers a control in a disabled fieldset, unless it is in the fieldset's legend. A
 * link with no address has a `tabIndex` of 0, as any link does, but Tab passes it.
 *
 * It does not answer for all of Tab's stops. Each radio button is answered for alone, though Tab
 * stops at only one of a group. A known gap: Chromium's Tab also stops at a scrollable area with
 * nothing focusable in it, whose `tabIndex` is -1 (measured, 159.0.8154.6). It may stop at
 * editable content and at media with controls too (not checked). The parts that load later have
 * no editable content and no media, and none of those measured had such an area (the cart, in a
 * window of 1280 × 800).
 *
 * It uses nothing outside itself, so `tests/e2e/tab-stop.spec.ts` can run it in the browser and
 * compare its answers with where Tab really goes.
 */
export function isTabStop(el: Element): boolean {
  return (
    (el as HTMLElement).tabIndex >= 0 &&
    !el.matches(":disabled, :is(a, area):not([href], [tabindex])") &&
    el.closest("[inert]") === null &&
    el.checkVisibility({ visibilityProperty: true })
  );
}
