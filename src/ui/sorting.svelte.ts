import { tick } from 'svelte';

/** A pointer that moves less than this was a click. */
const THRESHOLD = 5;
/** So close to the edge of what can be seen, the page scrolls. */
const EDGE = 60;
const SCROLL = 12;

interface Drag {
  id: string;
  card: HTMLElement;
  /** What scrolls it, which is not always the page. */
  scroller: Element;
  /** Where the card was grabbed. */
  grabX: number;
  grabY: number;
  /** The pointer in the window. */
  x: number;
  y: number;
  /** The order to go back to. */
  before: string[];
  /** The card below the pointer that was already made way for. */
  over: string | null;
}

export interface List {
  ids: () => string[];
  move: (id: string, index: number) => void;
  restore: (ids: string[]) => void;
  /** The order is final. */
  save: () => void;
}

/**
 * Moves cards of a grid with a mouse or a finger. The others make way at once.
 * Each card has its id in `data-id`.
 */
export class Sorting {
  /** The id of the card that is moved. */
  dragged = $state<string | null>(null);
  x = $state(0);
  y = $state(0);

  private drag: Drag | null = null;
  private frame = 0;

  constructor(private readonly list: List) {}

  start(event: PointerEvent, id: string): void {
    const card = (event.currentTarget as HTMLElement).closest<HTMLElement>('[data-id]');
    if (!card || event.button !== 0 || !event.isPrimary || this.drag) return;
    const { left, top } = card.getBoundingClientRect();
    const [startX, startY] = [event.clientX, event.clientY];
    this.drag = { id, card, scroller: scrollerOf(card), grabX: startX - left, grabY: startY - top, x: startX, y: startY, before: this.list.ids(), over: null };

    const listening = new AbortController();
    const { signal } = listening;
    const end = (keep: boolean) => {
      listening.abort();
      this.end(keep);
    };
    const ours = ({ pointerId }: PointerEvent) => pointerId === event.pointerId;
    addEventListener(
      'pointermove',
      (moved) => {
        if (!ours(moved) || !this.drag) return;
        [this.drag.x, this.drag.y] = [moved.clientX, moved.clientY];
        if (this.dragged === null) {
          if (Math.hypot(moved.clientX - startX, moved.clientY - startY) < THRESHOLD) return;
          this.dragged = id;
          this.follow();
        }
      },
      { signal },
    );
    addEventListener('pointerup', (up) => ours(up) && end(true), { signal });
    addEventListener('pointercancel', (cancelled) => ours(cancelled) && end(false), { signal });
    addEventListener('blur', () => end(false), { signal });
    addEventListener(
      'keydown',
      (pressed) => {
        if (pressed.key === 'Escape') end(false);
      },
      { signal },
    );
  }

  /** With the arrow keys. Returns the new index. */
  async step(event: KeyboardEvent, id: string): Promise<number | null> {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return null;
    event.preventDefault();
    const ids = this.list.ids();
    const index = ids.indexOf(id) + step;
    if (index < 0 || index >= ids.length) return null;
    const button = event.currentTarget as HTMLElement;
    this.list.move(id, index);
    this.list.save();
    await tick();
    // An element that is moved in the page loses the focus.
    button.focus();
    button.scrollIntoView({ block: 'nearest' });
    return index;
  }

  /** Once per frame, because the page may scroll below a pointer that rests. */
  private follow(): void {
    this.frame = requestAnimationFrame(() => this.follow());
    const { drag } = this;
    if (!drag) return;
    if (!drag.card.isConnected) return this.end(false);
    const { scroller } = drag;
    const { top, bottom } = scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
    if (drag.y < Math.max(top, 0) + EDGE) scroller.scrollBy(0, -SCROLL);
    else if (drag.y > Math.min(bottom, innerHeight) - EDGE) scroller.scrollBy(0, SCROLL);

    const over = this.cardBelow(drag);
    if (over !== drag.over) {
      drag.over = over;
      if (over !== null) this.list.move(drag.id, this.list.ids().indexOf(over));
    }
    void tick().then(() => {
      if (this.drag !== drag) return;
      const place = placeOf(drag.card);
      this.x = drag.x - drag.grabX - place.left;
      this.y = drag.y - drag.grabY - place.top;
    });
  }

  private cardBelow({ id, card, x, y }: Drag): string | null {
    for (const other of card.parentElement!.children) {
      if (!(other instanceof HTMLElement) || !other.dataset.id || other.dataset.id === id) continue;
      const { left, top } = placeOf(other);
      if (x >= left && x < left + other.offsetWidth && y >= top && y < top + other.offsetHeight) return other.dataset.id;
    }
    return null;
  }

  private end(keep: boolean): void {
    cancelAnimationFrame(this.frame);
    const { drag } = this;
    this.drag = null;
    if (!drag || this.dragged === null) return;
    this.dragged = null;
    [this.x, this.y] = [0, 0];
    if (keep) this.list.save();
    else this.list.restore(drag.before);
  }
}

/** Where a card belongs in the window, whatever moves it at the moment. */
function placeOf(card: HTMLElement): { left: number; top: number } {
  const parent = card.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
  return { left: parent.left + card.offsetLeft, top: parent.top + card.offsetTop };
}

function scrollerOf(card: HTMLElement): Element {
  // The styles count, not whether there is something to scroll: that may change on the way.
  for (let node: Node | null = card; node; node = node instanceof ShadowRoot ? node.host : node.parentNode) {
    if (node instanceof Element && node !== document.body && /auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}
