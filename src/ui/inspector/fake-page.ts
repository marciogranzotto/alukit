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
  /**
   * As a browser does: what leaves the page takes the focus with it, and putting it back doesn't
   * return it. Preact moves elements this way too, where a browser has no `moveBefore`.
   */
  remove(): void {
    const all = this.parentNode?.childNodes;
    all?.splice(all.indexOf(this), 1);
    this.parentNode = null;
    const page = this.ownerDocument;
    if (page.focused && !page.focused.isConnected) page.focused = undefined;
  }
}

class FakeText extends FakeNode {
  data: string;
  constructor(data: unknown, page: FakePage) {
    super(3, page);
    this.data = String(data);
  }
}

export class FakeElement extends FakeNode {
  localName: string;
  namespaceURI: string;
  childNodes: FakeNode[] = [];
  style: Record<string, string> = {};
  // What Preact sets as properties; all else is an attribute, as a page keeps them, in lower case.
  value = "";
  attrs = new Map<string, string>();
  #disabled = false;
  #on = new Map<string, (this: FakeElement, e: unknown) => void>();
  constructor(namespace: string, name: string, page: FakePage) {
    super(1, page);
    this.namespaceURI = namespace;
    this.localName = name;
  }
  get disabled(): boolean {
    return this.#disabled;
  }
  /**
   * A browser can take the focus from a control that is disabled, and doesn't give it back. One
   * that hasn't yet when it can be used again keeps it there (`keepsDisabled`).
   */
  set disabled(v: boolean) {
    this.#disabled = v;
    const page = this.ownerDocument;
    if (v && !page.keepsDisabled && page.focused === this) page.focused = undefined;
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
  addEventListener(type: string, on: (this: FakeElement, e: unknown) => void): void {
    this.#on.set(type.toLowerCase(), on);
  }
  removeEventListener(type: string): void {
    this.#on.delete(type.toLowerCase());
  }
  focus(): void {
    const page = this.ownerDocument;
    if (this.disabled || !this.isConnected || page.focused === this) return;
    page.focused?.blur();
    page.focused = this;
  }
  /** Leaves it, as a person does. The body has the focus by the time it is told. */
  blur(): void {
    const page = this.ownerDocument;
    if (page.focused !== this) return;
    page.focused = undefined;
    this.#fire("blur");
  }
  #fire(type: string, more: object = {}): void {
    this.#on.get(type)?.call(this, { type, currentTarget: this, target: this, ...more });
  }
  /** Types a text in place of what a field has, as a person can in one that isn't disabled. */
  type(text: string): void {
    if (this.disabled || !this.isConnected) return;
    this.focus();
    this.value = text;
    this.#fire("input");
  }
  /** Presses a key, which only what has the focus gets. */
  press(key: string): void {
    if (this.disabled || this.ownerDocument.activeElement !== this) return;
    this.#fire("keydown", { key, preventDefault() {} });
  }
  /** As a browser does: a control that is disabled or gone can't be used. */
  click(): void {
    if (this.disabled || !this.isConnected) return;
    this.focus();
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
    this.focus();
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
  createElementNS(namespace: string, name: string): FakeElement {
    return new FakeElement(namespace, name, this);
  }
  createTextNode(data: unknown): FakeText {
    return new FakeText(data, this);
  }
  /** A control, or what has a tabindex, can have the focus. Without one, the body has it. */
  get activeElement(): FakeElement {
    const el = this.focused;
    const takes =
      el?.isConnected &&
      (!el.disabled || this.keepsDisabled) &&
      (["button", "select", "input"].includes(el.localName) || el.attrs.has("tabindex"));
    return el && takes ? el : this.body;
  }
}
