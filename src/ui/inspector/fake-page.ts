/**
 * A page for the tests that draw the inspector's rows in Node: the few calls that Preact makes,
 * and what a browser does with the focus, so a test can press what is there and see where the
 * focus goes. A browser shows how the rows look; this shows what they say, send and focus. For
 * tests only.
 */

class FakeNode {
  nodeType: number;
  ownerDocument: FakePage;
  parentNode: FakeElement | null = null;
  constructor(nodeType: number, page: FakePage) {
    this.nodeType = nodeType;
    this.ownerDocument = page;
  }
  get nextSibling(): FakeNode | null {
    const all = this.parentNode?.childNodes ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get isConnected(): boolean {
    const { body } = this.ownerDocument;
    let at: FakeNode | null = this;
    while (at && at !== body) at = at.parentNode;
    return at === body;
  }
  /** Whether a node is this one or inside it. */
  holds(node: FakeNode): boolean {
    for (let at: FakeNode | null = node; at; at = at.parentNode) if (at === this) return true;
    return false;
  }
  /**
   * As a browser does: what leaves the page takes the focus with it, and putting it back doesn't
   * return it. Preact moves elements this way too, where a browser has no `moveBefore`. As Chrome
   * does, what had the focus is told so (blur, then focusout to nothing) while it is still on the
   * page, and then it goes.
   */
  remove(): void {
    const { focused } = this.ownerDocument;
    if (focused && this.holds(focused)) focused.blur();
    const all = this.parentNode?.childNodes;
    all?.splice(all.indexOf(this), 1);
    this.parentNode = null;
  }
}

class FakeText extends FakeNode {
  data: string;
  constructor(data: unknown, page: FakePage) {
    super(3, page);
    this.data = String(data);
  }
}

/** What a listener is given: the event, with where it is now on its way up. */
interface FakeEvent {
  type: string;
  target: FakeElement;
  currentTarget: FakeElement | FakePage;
  relatedTarget?: FakeElement | null;
  [more: string]: unknown;
}

type Listener = (this: unknown, e: FakeEvent) => void;

export class FakeElement extends FakeNode {
  localName: string;
  namespaceURI: string;
  childNodes: FakeNode[] = [];
  style: Record<string, string> = {};
  // What Preact sets as properties; all else is an attribute, as a page keeps them, in lower case.
  value = "";
  attrs = new Map<string, string>();
  #disabled = false;
  #on = new Map<string, Listener>();
  constructor(namespace: string, name: string, page: FakePage) {
    super(1, page);
    this.namespaceURI = namespace;
    this.localName = name;
  }
  get disabled(): boolean {
    return this.#disabled;
  }
  /**
   * A browser can take the focus from a control that is disabled, and doesn't give it back. What
   * this page models: it takes it later, not at once, at the next microtask, and only if the
   * control is still off and still has the focus then; it blurs it, and the focus goes out to
   * nothing. With `keepsDisabled`, it never takes it. What it doesn't model is when a browser does
   * it: Chrome likely does it at its next rendering, before Preact's effects that run after paint,
   * while here, inside `act`, all of Preact's effects run before the microtask. Nothing here
   * depends on that order as the code reads now; a test that did would need a browser.
   */
  set disabled(v: boolean) {
    this.#disabled = v;
    const page = this.ownerDocument;
    if (!v || page.keepsDisabled || page.focused !== this) return;
    queueMicrotask(() => {
      if (this.#disabled && !page.keepsDisabled && page.focused === this) this.blur();
    });
  }
  /** Whether it can have the focus: a control, or what has a tabindex. */
  get focusable(): boolean {
    return ["button", "select", "input"].includes(this.localName) || this.attrs.has("tabindex");
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  insertBefore(node: FakeNode, before: FakeNode | null): void {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    if (at < 0) throw new Error("the node to insert before isn't a child");
    this.childNodes.splice(at, 0, node);
    node.parentNode = this;
  }
  setAttribute(name: string, value: unknown): void {
    this.attrs.set(name.toLowerCase(), String(value));
  }
  removeAttribute(name: string): void {
    this.attrs.delete(name.toLowerCase());
  }
  addEventListener(type: string, on: Listener): void {
    this.#on.set(type.toLowerCase(), on);
  }
  removeEventListener(type: string): void {
    this.#on.delete(type.toLowerCase());
  }
  /** As a browser does: nothing, for what is off, gone or can't have the focus. */
  focus(): void {
    const page = this.ownerDocument;
    if (this.disabled || !this.isConnected || !this.focusable || page.focused === this) return;
    const from = page.focused ?? null;
    page.focused = undefined;
    if (from) from.#lose(this);
    page.focused = this;
    this.#fire("focus", { relatedTarget: from });
    this.#send("focusin", { relatedTarget: from });
  }
  /** Leaves it, as a person does. The body has the focus by the time it is told. */
  blur(): void {
    const page = this.ownerDocument;
    if (page.focused !== this) return;
    page.focused = undefined;
    this.#lose(null);
  }
  /** Tells it that the focus has gone, to `to` or to nothing: blur, then focusout, which bubbles. */
  #lose(to: FakeElement | null): void {
    this.#fire("blur", { relatedTarget: to });
    this.#send("focusout", { relatedTarget: to });
  }
  #fire(type: string, more: object = {}): void {
    this.#on.get(type)?.call(this, { type, currentTarget: this, target: this, ...more });
  }
  /** An event that bubbles: to this element, each one it is in, and the page. */
  #send(type: string, more: object = {}): void {
    const e: FakeEvent = { type, target: this, currentTarget: this, ...more };
    for (let at: FakeElement | null = this; at; at = at.parentNode) {
      e.currentTarget = at;
      at.#on.get(type)?.call(at, e);
    }
    e.currentTarget = this.ownerDocument;
    this.ownerDocument.dispatch(e);
  }
  /**
   * A press of the pointer on it, as a person's. As in Chrome, the focus goes to it, or to the
   * nearest element it is in that can have the focus, or, with none, to nothing.
   */
  #press(): void {
    this.#send("pointerdown", { button: 0 });
    let at: FakeElement | null = this;
    while (at && !(at.focusable && !at.disabled)) at = at.parentNode;
    if (at) at.focus();
    else this.ownerDocument.focused?.blur();
    this.#send("pointerup", { button: 0 });
  }
  /** Types a text in place of what a field has, as a person can in one that isn't disabled. */
  type(text: string): void {
    if (this.disabled || !this.isConnected) return;
    // A person presses on it first, if it hasn't the focus.
    if (this.ownerDocument.focused !== this) this.#press();
    this.value = text;
    this.#fire("input");
  }
  /**
   * Presses a key, which only what has the focus gets: the body, with the focus on nothing. As in
   * a browser, it goes on up to the page. `repeat` is a held key's repeat.
   */
  press(key: string, { repeat = false }: { repeat?: boolean } = {}): void {
    if (this.disabled || this.ownerDocument.activeElement !== this) return;
    this.#send("keydown", { key, repeat, preventDefault() {} });
  }
  /** As a browser does: a control that is disabled or gone can't be used. */
  click(): void {
    if (this.disabled || !this.isConnected) return;
    this.#press();
    this.#fire("click");
  }
  /** Chooses one of a select's options, as a person can: one that is there and can be chosen. */
  choose(value: string): void {
    const options = this.all((el) => el.localName === "option");
    const option = options.find((el) => el.value === value);
    if (!option) {
      throw new Error(`no option "${value}", only ${options.map((el) => `"${el.value}"`)}`);
    }
    if (!option.disabled) this.change(value);
  }
  /** Gives a select a value, as choosing from a list that was opened before it changed can. */
  change(value: string): void {
    if (this.disabled || !this.isConnected) return;
    this.#press();
    this.value = value;
    this.#fire("change");
  }
  get text(): string {
    return this.childNodes
      .map((n) => (n instanceof FakeText ? n.data : n instanceof FakeElement ? n.text : ""))
      .join("");
  }
  all(match: (el: FakeElement) => boolean): FakeElement[] {
    const inside = this.childNodes.flatMap((n) => (n instanceof FakeElement ? n.all(match) : []));
    return match(this) ? [this, ...inside] : inside;
  }
}

export class FakePage {
  focused: FakeElement | undefined;
  /** Whether a control that is disabled keeps the focus. */
  keepsDisabled = false;
  body = new FakeElement("http://www.w3.org/1999/xhtml", "body", this);
  #on = new Map<string, Set<Listener>>();
  createElementNS(namespace: string, name: string): FakeElement {
    return new FakeElement(namespace, name, this);
  }
  createTextNode(data: unknown): FakeText {
    return new FakeText(data, this);
  }
  /**
   * What has the focus, as a browser says: the element, until it is blurred, even while it is off.
   * Without one, the body.
   */
  get activeElement(): FakeElement {
    const el = this.focused;
    return el?.isConnected && el.focusable ? el : this.body;
  }
  addEventListener(type: string, on: Listener): void {
    const all = this.#on.get(type) ?? new Set();
    all.add(on);
    this.#on.set(type, all);
  }
  removeEventListener(type: string, on: Listener): void {
    this.#on.get(type)?.delete(on);
  }
  /** What has come up to the page: its own listeners get it. */
  dispatch(e: FakeEvent): void {
    for (const on of [...(this.#on.get(e.type) ?? [])]) on.call(this, e);
  }
}
