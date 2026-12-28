<script lang="ts">
  import { untrack } from 'svelte';
  import { flip } from 'svelte/animate';
  import { prefersReducedMotion } from 'svelte/motion';
  import type { StoreClient, StoreInfo } from '../api/client';
  import { Dashboard } from '../dashboard/dashboard.svelte';
  import { displayFor } from '../dashboard/display';
  import type { Widget } from '../dashboard/widget.svelte';
  import type { Catalog } from '../queries/catalog.svelte';
  import WidgetCard from './WidgetCard.svelte';
  import WidgetEditor from './WidgetEditor.svelte';
  import { Sorting } from './sorting.svelte';

  let { client, info, catalog }: { client: StoreClient; info: StoreInfo; catalog: Catalog } = $props();

  let dashboard = $derived(new Dashboard(client, info, (events) => catalog.addEvents(events)));
  const sorting = new Sorting({
    ids: () => dashboard.widgets.map(({ id }) => id),
    move: (id, index) => dashboard.move(id, index),
    restore: (ids) => dashboard.restoreOrder(ids),
    save: () => dashboard.saveOrder(),
  });
  let announced = $state('');
  let editing = $state.raw<Widget | 'new' | null>(null);

  $effect(() => {
    const opened = dashboard;
    // Starting reads and changes the widgets, which is no reason to start again.
    untrack(() => void opened.start());
    return () => opened.stop();
  });

  /** Names and values side by side need space. */
  function isWide({ projection, display }: Widget): boolean {
    return projection !== null && ['table', 'bars', 'trends'].includes(displayFor(projection, display).type);
  }

  const LIVE = { streaming: 'Live', polling: 'Live, checked every 3 s', retrying: 'Connection lost, trying again…' };
</script>

<svelte:window onpagehide={() => dashboard.save()} />

<!-- Stands where the next widget will be. -->
{#snippet placeholder()}
  <button class="placeholder" onclick={() => (editing = 'new')}>
    <svg width="22" height="22" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4 V16 M4 10 H16" /></svg>
    New widget
  </button>
{/snippet}

<div class="bar">
  <h1>Dashboard</h1>
  {#if dashboard.live}<span class="live {dashboard.live}" role="status">{LIVE[dashboard.live]}</span>{/if}
</div>

{#if dashboard.error}
  <div class="notice" role="alert">
    <b>{dashboard.error.message}</b>
    <button class="btn" onclick={() => dashboard.retry()}>Try again</button>
  </div>
{/if}

{#if dashboard.widgets.length > 0}
  <div class={['widgets', { sorting: sorting.dragged !== null }]}>
    {#each dashboard.widgets as widget (widget)}
      {const dragged = $derived(sorting.dragged === widget.id)}
      <div
        class={['place', { wide: isWide(widget), dragged }]}
        data-id={widget.id}
        style:translate={dragged ? `${sorting.x}px ${sorting.y}px` : null}
        animate:flip={{ duration: dragged || prefersReducedMotion.current ? 0 : 160 }}
      >
        <WidgetCard
          {widget}
          edit={() => (editing = widget)}
          remove={() => dashboard.remove(widget.id)}
          pause={() => dashboard.pause(widget)}
          resume={() => dashboard.resume(widget)}
          grab={dashboard.widgets.length > 1 ? (event) => sorting.start(event, widget.id) : null}
          step={async (event) => {
            const index = await sorting.step(event, widget.id);
            if (index !== null) announced = `Moved to place ${index + 1} of ${dashboard.widgets.length}`;
          }}
        />
      </div>
    {/each}
    {@render placeholder()}
  </div>
  <div class="announced" aria-live="polite">{announced}</div>
{:else}
  <div class="widgets">{@render placeholder()}</div>
  <div class="empty muted">
    <p>A widget shows a value that is computed from events, such as the number of orders or the capacity of each course. It is a projection in the DCB notation and stays up to date.</p>
  </div>
{/if}

{#if editing}
  {const widget = $derived(editing === 'new' ? null : editing)}
  <WidgetEditor
    {widget}
    {catalog}
    preview={(source, signal) => dashboard.preview(source, signal)}
    save={(source, display) => (widget ? dashboard.change(widget.id, source, display) : dashboard.add(source, display))}
    close={() => (editing = null)}
  />
{/if}
