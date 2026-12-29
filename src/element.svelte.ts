import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { mount, unmount } from 'svelte';
import { resolveStore } from './config';
import type { QueryItem } from './queries/query';
import { parseText } from './queries/text';
import elementStyle from './ui/element.css?inline';
import Explorer, { type View } from './ui/Explorer.svelte';
import style from './ui/style.css?inline';

const NAME = 'dcb-explorer';

let sheet: CSSStyleSheet | undefined;

/** What only has to be there once, however many elements there are. */
function prepare(): CSSStyleSheet {
  if (sheet) return sheet;
  // Fonts of a shadow root are ignored, so the page has to know them. The browser loads those that a text uses.
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL(/* @vite-ignore */ './dcb-explorer.css', import.meta.url).href }));
  sheet = new CSSStyleSheet();
  sheet.replaceSync(elementStyle + style);
  return sheet;
}

interface Settings {
  url: string | null;
  view: View | null;
  query: QueryItem[];
  problem: string | null;
}

class DcbExplorer extends HTMLElement {
  static readonly observedAttributes = ['store', 'view', 'query'];

  private app: object | null = null;
  private settings = $state.raw<Settings>({ url: null, view: null, query: [], problem: null });

  connectedCallback(): void {
    // Frameworks take an element out and put it in elsewhere. It goes on then.
    if (this.app) return;
    this.settings = this.read();
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [prepare()];
    const settings = () => this.settings;
    this.app = mount(Explorer, {
      target: root,
      props: {
        get url() { return settings().url; },
        get view() { return settings().view; },
        get query() { return settings().query; },
        get problem() { return settings().problem; },
      },
    });
  }

  disconnectedCallback(): void {
    queueMicrotask(() => {
      if (this.isConnected || !this.app) return;
      void unmount(this.app);
      this.app = null;
    });
  }

  attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    if (!this.app || before === after) return;
    const { query } = this.settings;
    const settings = this.read();
    // The same query as before, so that the events stay as somebody left them.
    this.settings = name === 'query' ? settings : { ...settings, query };
  }

  private read(): Settings {
    const settings: Settings = { url: null, view: null, query: [], problem: null };
    try {
      settings.url = resolveStore(this.getAttribute('store') ?? '', document.baseURI, 'The attribute "store"');
      const view = this.getAttribute('view') || null;
      if (view !== null && view !== 'dashboard' && view !== 'events') throw new Error('The attribute "view" has to be "dashboard" or "events".');
      settings.view = view;
      try {
        settings.query = parseText(this.getAttribute('query') ?? '');
      } catch (error) {
        throw new Error(`The attribute "query": ${(error as Error).message}`);
      }
    } catch (error) {
      settings.problem = (error as Error).message;
    }
    return settings;
  }
}

// Two versions on one page would be an error otherwise.
if (!customElements.get(NAME)) customElements.define(NAME, DcbExplorer);
