import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { mount, unmount } from 'svelte';
import { resolveAddress, resolveStore } from './config';
import type { QueryItem } from './queries/query';
import { parseText } from './queries/text';
import elementStyle from './ui/element.css?inline';
import Explorer, { type View, type Widgets } from './ui/Explorer.svelte';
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
  user: string | null;
  dashboard: string | null;
  widgets: Widgets;
  problem: string | null;
}

const NOTHING: Settings = { url: null, view: null, query: [], user: null, dashboard: null, widgets: 'own', problem: null };

class DcbExplorer extends HTMLElement {
  static readonly observedAttributes = ['store', 'view', 'query', 'user', 'dashboard', 'widgets'];

  private app: object | null = null;
  private settings = $state.raw(NOTHING);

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
        get user() { return settings().user; },
        get dashboard() { return settings().dashboard; },
        get widgets() { return settings().widgets; },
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
    const settings = { ...NOTHING };
    try {
      settings.url = resolveStore(this.getAttribute('store') ?? '', document.baseURI, 'The attribute "store"');
      const view = this.getAttribute('view') || null;
      if (view !== null && view !== 'dashboard' && view !== 'events') throw new Error('The attribute "view" has to be "dashboard" or "events".');
      settings.view = view;
      settings.user = this.getAttribute('user') || null;
      const dashboard = this.getAttribute('dashboard') || null;
      if (dashboard !== null) settings.dashboard = resolveAddress(dashboard, document.baseURI, 'The attribute "dashboard"');
      const widgets = this.getAttribute('widgets') || 'own';
      if (widgets !== 'view' && widgets !== 'own') throw new Error('The attribute "widgets" has to be "view" or "own".');
      if (widgets === 'view' && dashboard === null && view !== 'events') throw new Error('With widgets="view", the attribute "dashboard" has to say which one.');
      settings.widgets = widgets;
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
