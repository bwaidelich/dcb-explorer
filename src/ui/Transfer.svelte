<script lang="ts">
  import type { Catalog } from '../queries/catalog.svelte';
  import { isModel, readModel } from '../queries/model';
  import { isQuery, parseQuery, type QueryItem } from '../queries/query';
  import { exportQueries, importQueries, isExport, type SavedQuery } from '../queries/saved';
  import { download } from './download';

  interface Props {
    queries: SavedQuery[];
    catalog: Catalog;
    change: (queries: SavedQuery[]) => boolean;
    /** Shows the events of an imported query. */
    use: (items: QueryItem[]) => void;
    close: () => void;
  }
  let { queries, catalog, change, use, close }: Props = $props();

  let text = $state('');
  let message = $state.raw<{ text: string; failed: boolean } | null>(null);

  const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

  /** Returns what was imported, or nothing if the dialog is done. */
  function read(): string | undefined {
    let content: unknown;
    try {
      content = JSON.parse(text);
    } catch {
      throw new Error('This is not valid JSON.');
    }
    if (isExport(content)) {
      const all = importQueries(content, queries);
      const added = all.length - queries.length;
      if (!change(all)) throw new Error('The browser did not let the explorer save the queries.');
      return added === 0 ? 'All of these queries are here already.' : `Added ${plural(added, 'query', 'queries')}.`;
    }
    if (isModel(content)) {
      const { name, types, prefixes } = readModel(content);
      catalog.add(types, prefixes);
      return `“${name}” added ${plural(types.length, 'event type')} and ${plural(prefixes.length, 'kind')} of tags to the suggestions.`;
    }
    if (isQuery(content)) {
      use(parseQuery(content));
      close();
      return;
    }
    throw new Error('This is neither a query, nor exported queries, nor a model of the DCB Playground.');
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    try {
      const done = read();
      message = done === undefined ? null : { text: done, failed: false };
    } catch (error) {
      message = { text: (error as Error).message, failed: true };
    }
  }

  async function choose(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    text = await file.text();
    message = null;
    input.value = '';
  }
</script>

<dialog
  class="panel transfer"
  aria-labelledby="transfer"
  {@attach (dialog) => dialog.showModal()}
  onclose={close}
  onclick={(click) => click.target === click.currentTarget && close()}
>
  <form onsubmit={submit}>
    <div class="head">
      <h2 id="transfer">Import and export</h2>
      <button type="button" class="btn ghost" onclick={close}>Close</button>
    </div>
    <label for="transfer-text">
      Paste a query or exported queries as JSON, or choose a file. A model of the DCB Playground (.dcb.json) adds its event types and tags to the
      suggestions.
    </label>
    <textarea id="transfer-text" class="mono" rows="9" spellcheck="false" bind:value={text} oninput={() => (message = null)}></textarea>
    {#if message}<p class={message.failed ? 'problem' : 'muted'} role={message.failed ? 'alert' : 'status'}>{message.text}</p>{/if}
    <div class="actions">
      <label class="btn">Choose file…<input type="file" accept=".json,application/json" onchange={(event) => choose(event.currentTarget)} /></label>
      <button type="button" class="btn" disabled={queries.length === 0} onclick={() => download(exportQueries(queries), 'dcb-explorer-queries.json')}>
        Export saved queries
      </button>
      <span class="spacer"></span>
      <button class="btn primary" disabled={text.trim() === ''}>Import</button>
    </div>
  </form>
</dialog>
