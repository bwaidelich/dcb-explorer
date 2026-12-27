<script lang="ts">
  import type { Catalog } from '../queries/catalog.svelte';
  import { isModel, readModel } from '../queries/model';
  import { exportQueries, importQueries, isExport, type SavedQuery } from '../queries/saved';
  import { download } from './download';

  interface Props {
    queries: SavedQuery[];
    current: string | null;
    catalog: Catalog;
    open: (query: SavedQuery | null) => void;
    change: (queries: SavedQuery[]) => boolean;
  }
  let { queries, current, catalog, open, change }: Props = $props();

  let search = $state('');
  let message = $state.raw<{ text: string; failed: boolean } | null>(null);
  let found = $derived(queries.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase())));

  const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

  function read(text: string): string {
    let content: unknown;
    try {
      content = JSON.parse(text);
    } catch {
      throw new Error('This file is not JSON.');
    }
    if (isExport(content)) {
      const all = importQueries(content, queries);
      const added = all.length - queries.length;
      if (!change(all)) throw new Error('The browser did not let the explorer save the queries.');
      return added === 0 ? 'All queries of this file are here already.' : `Added ${plural(added, 'query', 'queries')}.`;
    }
    if (isModel(content)) {
      const { name, types, prefixes } = readModel(content);
      catalog.add(types, prefixes);
      return `“${name}” added ${plural(types.length, 'event type')} and ${plural(prefixes.length, 'kind')} of tags to the suggestions.`;
    }
    throw new Error('This is neither an export of queries nor a model of the DCB Playground.');
  }

  async function importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    try {
      message = { text: read(await file.text()), failed: false };
    } catch (error) {
      message = { text: (error as Error).message, failed: true };
    }
    input.value = '';
  }
</script>

<aside class="panel saved" aria-label="Saved queries">
  <div class="head">
    <h2>Saved queries</h2>
    <button class="btn ghost" onclick={() => open(null)}>New</button>
  </div>
  {#if queries.length > 7}<input type="search" placeholder="Search" aria-label="Search saved queries" bind:value={search} />{/if}
  <ul>
    {#each found as query (query.id)}
      <li>
        <button class="open" aria-current={query.id === current} onclick={() => open(query)}>{query.name}</button>
        <button class="btn ghost" aria-label="Delete {query.name}" onclick={() => change(queries.filter(({ id }) => id !== query.id))}>×</button>
      </li>
    {:else}
      <li class="muted">{queries.length > 0 ? 'No saved query has this name.' : 'None yet. They are kept in this browser.'}</li>
    {/each}
  </ul>
  <div class="actions">
    <label class="btn" title="Exported queries, or a model of the DCB Playground (.dcb.json) for its event types and tags">
      Import<input type="file" accept=".json,application/json" onchange={(event) => importFile(event.currentTarget)} />
    </label>
    <button class="btn" disabled={queries.length === 0} onclick={() => download(exportQueries(queries), 'dcb-explorer-queries.json')}>Export</button>
  </div>
  {#if message}<p class={message.failed ? 'problem' : 'muted'} role={message.failed ? 'alert' : 'status'}>{message.text}</p>{/if}
</aside>
