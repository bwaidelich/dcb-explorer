<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { ApiError, type Position, type SequencedEvent, type StoreClient, type StoreInfo } from '../api/client';
  import { Feed, type Order } from '../feed/feed.svelte';
  import { Catalog } from '../queries/catalog.svelte';
  import { toQuery, type QueryItem } from '../queries/query';
  import { loadQueries, saveQueries, type SavedQuery } from '../queries/saved';
  import Age from './Age.svelte';
  import EventDetail from './EventDetail.svelte';
  import QueryEditor from './QueryEditor.svelte';
  import SavedQueries from './SavedQueries.svelte';

  let { client, info }: { client: StoreClient; info: StoreInfo } = $props();

  let catalog = $derived(new Catalog(client.url));
  // svelte-ignore state_referenced_locally
  let queries = $state.raw(loadQueries(client.url));
  let current = $state<string | null>(null);
  let name = $state('');
  let items = $state.raw<QueryItem[]>([]);

  // svelte-ignore state_referenced_locally
  let order = $state<Order>(info.readBackwards ? 'newest' : 'oldest');
  let from = $state<Position | null>(null);
  // As text, so that an item without types and tags does not load the same events again.
  let query = $derived(JSON.stringify(toQuery(items) ?? null));
  let feed = $derived(
    new Feed(client, info, { order, from, query: JSON.parse(query) ?? undefined, onEvents: (events) => catalog.addEvents(events) }),
  );
  let selected = $state.raw<SequencedEvent | null>(null);
  let hasTimes = $derived(feed.events.some(({ recordedAt }) => recordedAt !== undefined));

  let wanted = $state('');
  let notFound = $state<string | null>(null);

  $effect(() => {
    const opened = feed;
    void opened.start();
    return () => opened.stop();
  });

  function open(saved: SavedQuery | null): void {
    current = saved?.id ?? null;
    name = saved?.name ?? '';
    items = saved?.items ?? [];
    from = null;
  }

  function changeQueries(changed: SavedQuery[]): boolean {
    if (!saveQueries(client.url, changed)) return false;
    queries = changed;
    if (!changed.some(({ id }) => id === current)) current = null;
    return true;
  }

  function save(): boolean {
    const finished = items.filter(({ types, tags }) => types.length + tags.length > 0);
    const query = { id: current ?? crypto.randomUUID(), name: name.trim(), items: finished };
    const changed = current === null ? [query, ...queries] : queries.map((other) => (other.id === current ? query : other));
    if (!changeQueries(changed)) return false;
    current = query.id;
    return true;
  }

  function filterByTag(tag: string): void {
    const narrowed = items.length > 0 ? items : [{ types: [], tags: [] }];
    items = narrowed.map((item) => ({ ...item, tags: [...new Set([...item.tags, tag])] }));
  }

  async function goTo(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const position = wanted.trim();
    if (position === '') return;
    notFound = null;
    try {
      const found = await client.event(position);
      if (found) {
        selected = found;
        from = found.position;
        wanted = '';
      } else notFound = `No event has the position ${position}.`;
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      notFound = error.message;
    }
  }

  const LIVE = { streaming: 'Live', polling: 'Live, checked every 3 s', retrying: 'Connection lost, trying again…' };
  /** No room beside the list, see style.css. */
  const narrow = new MediaQuery('max-width: 960px');
</script>

<div class="columns">
  <SavedQueries {queries} {current} {catalog} {open} change={changeQueries} />

  <div class="results">
    <QueryEditor bind:name bind:items {catalog} {save} />

    <div class="bar">
      <h1>Events</h1>
      <span class="muted" data-testid="count">
        {feed.events.length.toLocaleString()} loaded{feed.more ? ', more available' : ''}
      </span>
      {#if feed.count}
        <span class="muted" role="status">
          {feed.count.done ? `${feed.count.events.toLocaleString()} when counted` : `Counting, ${feed.count.events.toLocaleString()} so far`}
        </span>
        {#if !feed.count.done}<button class="btn" onclick={() => feed.cancelCount()}>Stop</button>{/if}
      {:else if feed.more}
        <button class="btn" title="Reads all matching events" onclick={() => feed.countAll()}>Count all</button>
      {/if}
      {#if feed.live}<span class="live {feed.live}" role="status">{LIVE[feed.live]}</span>{/if}
      <span class="spacer"></span>
      <form onsubmit={goTo}><input class="mono" type="text" aria-label="Go to position" placeholder="Go to position" bind:value={wanted} /></form>
      <select bind:value={order} aria-label="Order">
        <option value="newest" disabled={!info.readBackwards}>Newest first</option>
        <option value="oldest">Oldest first</option>
      </select>
    </div>

    {#if notFound}<p class="problem" role="alert">{notFound}</p>{/if}
    {#if from !== null}
      <div class="from">
        Only events {order === 'newest' ? 'before' : 'after'} position <span class="mono">{from}</span>
        <button class="btn" onclick={() => (from = null)}>Show all</button>
      </div>
    {/if}
    {#if feed.error}
      <div class="notice" role="alert">
        <b>{feed.error.message}</b>
        <button class="btn" onclick={() => feed.retry()}>Try again</button>
      </div>
    {/if}

    <div class="list panel">
      {#if feed.events.length > 0}
        <table>
          <thead>
            <tr><th>Position</th><th>Type</th><th>Tags</th>{#if hasTimes}<th>Recorded</th>{/if}</tr>
          </thead>
          <tbody>
            {#each feed.events as sequenced (sequenced.position)}
              {const { position, recordedAt, event } = $derived(sequenced)}
              {const isSelected = $derived(position === selected?.position)}
              <tr class={{ fresh: feed.fresh.has(position), selected: isSelected }} onclick={() => (selected = sequenced)}>
                <td class="mono muted position">{position}</td>
                <td><button class="chip type" aria-pressed={isSelected}>{event.type}</button></td>
                <td>
                  <div class="chips">
                    {#each event.tags as tag}
                      <button class="chip tag" title="Only events with this tag" onclick={(click) => (click.stopPropagation(), filterByTag(tag))}>{tag}</button>
                    {/each}
                  </div>
                </td>
                {#if hasTimes}<td class="muted time">{#if recordedAt}<Age at={recordedAt} />{/if}</td>{/if}
              </tr>
            {/each}
          </tbody>
        </table>
      {:else if !feed.loading && !feed.error}
        <p class="muted center">
          {query === 'null' && from === null ? 'This store has no events yet.' : 'No event matches.'}{feed.live ? ' New ones will appear here.' : ''}
        </p>
      {/if}
      {#if feed.loading}
        <p class="muted center" role="status">Loading…</p>
      {:else if feed.more}
        <div class="center"><button class="btn" onclick={() => feed.loadMore()}>Load more</button></div>
      {/if}
    </div>
  </div>

  {#if !narrow.current}
    <EventDetail event={selected} {filterByTag} readFrom={(position) => (from = position)} />
  {:else if selected}
    <dialog
      class="sheet"
      aria-label="Event"
      {@attach (dialog) => dialog.showModal()}
      onclose={() => (selected = null)}
      onclick={(click) => click.target === click.currentTarget && (selected = null)}
    >
      <EventDetail
        event={selected}
        close={() => (selected = null)}
        filterByTag={(tag) => (filterByTag(tag), (selected = null))}
        readFrom={(position) => ((from = position), (selected = null))}
      />
    </dialog>
  {/if}
</div>
