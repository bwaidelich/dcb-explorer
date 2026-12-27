<script lang="ts">
  import type { Position, StoreClient, StoreInfo } from '../api/client';
  import { Feed, type Order } from '../feed/feed.svelte';
  import EventDetail from './EventDetail.svelte';

  let { client, info }: { client: StoreClient; info: StoreInfo } = $props();

  // svelte-ignore state_referenced_locally
  let order = $state<Order>(info.readBackwards ? 'newest' : 'oldest');
  let feed = $derived(new Feed(client, info, order));
  let selected = $state<Position | null>(null);
  let selectedEvent = $derived(feed.events.find(({ position }) => position === selected) ?? null);
  let hasTimes = $derived(feed.events.some(({ recordedAt }) => recordedAt !== undefined));

  $effect(() => {
    const current = feed;
    void current.start();
    return () => current.stop();
  });

  const LIVE = { streaming: 'Live', polling: 'Live, checked every 3 s', retrying: 'Connection lost, trying again…' };
  const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
</script>

<div class="bar">
  <h1>Events</h1>
  <span class="muted" data-testid="count">
    {feed.events.length} loaded{feed.more ? ', more available' : ''}
  </span>
  {#if feed.live}<span class="live {feed.live}" role="status">{LIVE[feed.live]}</span>{/if}
  <span class="spacer"></span>
  <select bind:value={order} aria-label="Order">
    <option value="newest" disabled={!info.readBackwards}>Newest first</option>
    <option value="oldest">Oldest first</option>
  </select>
</div>

{#if feed.error}
  <div class="notice" role="alert">
    <b>{feed.error.message}</b>
    <button class="btn" onclick={() => feed.retry()}>Try again</button>
  </div>
{/if}

<div class="columns">
  <div class="list panel">
    {#if feed.events.length > 0}
      <table>
        <thead>
          <tr><th>Position</th><th>Type</th><th>Tags</th>{#if hasTimes}<th>Recorded</th>{/if}</tr>
        </thead>
        <tbody>
          {#each feed.events as { position, recordedAt, event } (position)}
            <tr class={{ fresh: feed.fresh.has(position), selected: position === selected }} onclick={() => (selected = position)}>
              <td class="mono muted">{position}</td>
              <td><button class="chip type" aria-pressed={position === selected}>{event.type}</button></td>
              <td><div class="chips">{#each event.tags as tag}<span class="chip tag">{tag}</span>{/each}</div></td>
              {#if hasTimes}<td class="muted time">{recordedAt ? time.format(new Date(recordedAt)) : ''}</td>{/if}
            </tr>
          {/each}
        </tbody>
      </table>
    {:else if !feed.loading && !feed.error}
      <p class="muted center">This store has no events yet.{feed.live ? ' New ones will appear here.' : ''}</p>
    {/if}
    {#if feed.loading}
      <p class="muted center" role="status">Loading…</p>
    {:else if feed.more}
      <div class="center"><button class="btn" onclick={() => feed.loadMore()}>Load more</button></div>
    {/if}
  </div>
  <EventDetail event={selectedEvent} />
</div>
