<script lang="ts">
  import { toJson, toQuery, type QueryItem } from '../queries/query';
  import type { SavedQuery } from '../queries/saved';
  import { newId } from '../storage';

  interface Props {
    queries: SavedQuery[];
    /** The id of the opened one. */
    current: string | null;
    items: QueryItem[];
    open: (query: SavedQuery | null) => void;
    change: (queries: SavedQuery[]) => boolean;
    transfer: () => void;
  }
  let { queries, current = $bindable(), items, open, change, transfer }: Props = $props();

  let menu: HTMLElement;
  let search = $state('');
  let name = $state('');
  let failed = $state(false);
  let opened = $derived(queries.find(({ id }) => id === current));
  let changed = $derived(opened !== undefined && toJson(opened.items) !== toJson(items));
  let found = $derived(queries.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase())));

  // Not on toggle, which comes after opening and could clear a name typed meanwhile.
  function onbeforetoggle(event: ToggleEvent): void {
    if (event.newState !== 'open') return;
    search = '';
    name = opened?.name ?? '';
    failed = false;
  }

  function choose(query: SavedQuery | null): void {
    open(query);
    menu.hidePopover();
  }

  function save(asNew: boolean): void {
    const id = asNew || !opened ? newId() : opened.id;
    const query = { id, name: name.trim(), items };
    const known = queries.some((other) => other.id === id);
    failed = !change(known ? queries.map((other) => (other.id === id ? query : other)) : [query, ...queries]);
    if (failed) return;
    current = id;
    menu.hidePopover();
  }
</script>

<button class="btn queries" popovertarget="queries">
  <span class="name">{opened?.name ?? 'Queries'}</span>{#if changed}<span class="muted">changed</span>{/if}
  <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
</button>

<div id="queries" class="panel saved" popover="auto" role="dialog" aria-label="Saved queries" bind:this={menu} {onbeforetoggle}>
  {#if queries.length > 7}<input type="search" placeholder="Search" aria-label="Search saved queries" bind:value={search} />{/if}
  <ul>
    <li><button class="open" onclick={() => choose(null)}>All events</button></li>
    {#each found as query (query.id)}
      <li>
        <button class="open" aria-current={query.id === current} onclick={() => choose(query)}>{query.name}</button>
        <button class="btn ghost" aria-label="Delete {query.name}" onclick={() => change(queries.filter(({ id }) => id !== query.id))}>×</button>
      </li>
    {/each}
  </ul>
  {#if queries.length > 0 && found.length === 0}<p class="muted">No saved query has this name.</p>{/if}

  {#if toQuery(items)}
    <form onsubmit={(event) => (event.preventDefault(), save(false))}>
      <input type="text" aria-label="Name of the query" placeholder="Name this query to save it" bind:value={name} />
      <button class="btn primary" disabled={name.trim() === ''}>Save</button>
      {#if opened}<button type="button" class="btn" disabled={name.trim() === '' || name.trim() === opened.name} onclick={() => save(true)}>Save as new</button>{/if}
    </form>
    {#if failed}<p class="problem" role="alert">The browser did not let the explorer save this query.</p>{/if}
  {:else if queries.length === 0}
    <p class="muted">Add a filter to save it here, in this browser.</p>
  {/if}
  <button class="open more" onclick={() => (menu.hidePopover(), transfer())}>Import and export…</button>
</div>
