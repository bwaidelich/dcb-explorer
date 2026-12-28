<script lang="ts">
  import { untrack } from 'svelte';
  import type { StoreClient, StoreInfo } from '../api/client';
  import { Dashboard } from '../dashboard/dashboard.svelte';
  import type { Widget } from '../dashboard/widget.svelte';
  import type { Catalog } from '../queries/catalog.svelte';
  import WidgetCard from './WidgetCard.svelte';
  import WidgetEditor from './WidgetEditor.svelte';

  let { client, info, catalog }: { client: StoreClient; info: StoreInfo; catalog: Catalog } = $props();

  let dashboard = $derived(new Dashboard(client, info, (events) => catalog.addEvents(events)));
  let editing = $state.raw<Widget | 'new' | null>(null);

  $effect(() => {
    const opened = dashboard;
    // Starting reads and changes the widgets, which is no reason to start again.
    untrack(() => void opened.start());
    return () => opened.stop();
  });

  const LIVE = { streaming: 'Live', polling: 'Live, checked every 3 s', retrying: 'Connection lost, trying again…' };
</script>

<svelte:window onpagehide={() => dashboard.save()} />

<div class="bar">
  <h1>Dashboard</h1>
  {#if dashboard.live}<span class="live {dashboard.live}" role="status">{LIVE[dashboard.live]}</span>{/if}
  <span class="spacer"></span>
  {#if dashboard.widgets.length > 0}<button class="btn" onclick={() => (editing = 'new')}>New widget</button>{/if}
</div>

{#if dashboard.error}
  <div class="notice" role="alert">
    <b>{dashboard.error.message}</b>
    <button class="btn" onclick={() => dashboard.retry()}>Try again</button>
  </div>
{/if}

{#if dashboard.widgets.length > 0}
  <div class="widgets">
    {#each dashboard.widgets as widget (widget)}
      <WidgetCard
        {widget}
        edit={() => (editing = widget)}
        remove={() => dashboard.remove(widget.id)}
        pause={() => dashboard.pause(widget)}
        resume={() => dashboard.resume(widget)}
      />
    {/each}
  </div>
{:else}
  <div class="panel empty">
    <p>A widget shows a value that is computed from events, such as the number of orders or the capacity of each course. It is a projection in the DCB notation and stays up to date.</p>
    <button class="btn primary" onclick={() => (editing = 'new')}>New widget</button>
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
