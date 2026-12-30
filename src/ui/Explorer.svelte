<script module lang="ts">
  export type View = 'dashboard' | 'events';
  /** What somebody can do with widgets: only look at them, or also have own ones. */
  export type Widgets = 'view' | 'own';
</script>

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { ApiError, StoreClient, type EventStore, type StoreInfo } from '../api/client';
  import { disconnect, rememberConnection, rememberCurrent, tokenOf } from '../connections';
  import { forgetSnapshots, loadSources } from '../dashboard/saved';
  import { DEMO_URL, DemoClient } from '../demo/client';
  import { prepareDemo } from '../demo/examples';
  import { Catalog } from '../queries/catalog.svelte';
  import type { QueryItem } from '../queries/query';
  import Connect from './Connect.svelte';
  import Events from './Events.svelte';
  import Logo from './Logo.svelte';
  import StoreMenu from './StoreMenu.svelte';

  interface Props {
    /** The store to open. On a page of its own, `null` asks for one. */
    url: string | null;
    /** What whoever set it up did wrong. */
    problem?: string | null;
    /** The view to show. Without a page of its own there is no other one then, and no header. */
    view?: View | null;
    /** What the events are filtered by at first. */
    query?: QueryItem[];
    /** Who is signed in to the application around it. What the browser keeps belongs to them. */
    user?: string | null;
    /** The address of a dashboard for everybody. */
    dashboard?: string | null;
    widgets?: Widgets;
    /** Whether the explorer has the page for itself. In another application it changes nothing around it. */
    page?: boolean;
    /** Whether there is no store but this one. */
    fixed?: boolean;
    /** The name of the open store. */
    store?: string | null;
  }
  let { url, problem = null, view = null, query = [], user = null, dashboard = null, widgets = 'own', page = false, fixed = true, store = $bindable(null) }: Props = $props();

  let connection = $state.raw<{ client: EventStore; info: StoreInfo; catalog: Catalog } | null>(null);
  let restoring = $state(true);
  let failed = $state.raw<{ url: string; error: ApiError } | null>(null);
  /** Only the latest attempt counts, whichever answers first. */
  let attempts = 0;

  let chosen = $state<View>('events');
  let shown = $derived(view ?? chosen);
  /** Views that were open stay as they are, so that nobody loses a query. */
  let visited = $state.raw<ReadonlySet<View>>(new Set());
  $effect.pre(() => {
    if (connection) visited = new Set([...untrack(() => visited), shown]);
  });

  let width = $state(0);
  let narrow = $state(false);
  $effect.pre(() => {
    // While it is hidden it has no width.
    if (width > 0) narrow = width <= 960;
  });

  async function connect(url: string, token: string | null): Promise<void> {
    const attempt = ++attempts;
    const client = url === DEMO_URL ? new DemoClient() : new StoreClient(url, token, user);
    let info: StoreInfo;
    try {
      info = await client.info();
      // `GET /` may succeed although the store cannot be reached.
      await client.head();
    } catch (error) {
      if (attempt !== attempts) return;
      // Somebody else may sit here now.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) forgetSnapshots(url);
      throw error;
    }
    if (attempt !== attempts) return;
    // They could be found in the browser, although nobody would see them here.
    if (user !== null) forgetSnapshots(url, client.scope);
    if (url === DEMO_URL) {
      rememberCurrent(url);
      prepareDemo();
    } else if (page) rememberConnection({ url, store: info.store }, token);
    failed = null;
    chosen = dashboard !== null || loadSources(client.scope).length > 0 ? 'dashboard' : 'events';
    connection = { client, info, catalog: new Catalog(client.scope) };
    store = info.store;
  }

  function close(): void {
    attempts++;
    connection = null;
    store = null;
    visited = new Set();
    failed = null;
  }

  async function open(url: string): Promise<void> {
    close();
    restoring = true;
    const attempt = attempts + 1;
    try {
      await connect(url, page ? tokenOf(url) : null);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      failed = { url, error };
    } finally {
      if (attempt === attempts) restoring = false;
    }
  }

  // One text, so that nothing is opened again when something else has changed.
  let wanted = $derived(problem === null && url !== null ? JSON.stringify([url, user]) : null);
  $effect(() => {
    void wanted;
    untrack(() => {
      if (wanted !== null) return void open(url!);
      close();
      restoring = false;
    });
  });
  onDestroy(() => attempts++);

  function change(): void {
    disconnect();
    close();
  }

  const VIEWS = { dashboard: 'Dashboard', events: 'Events' };
</script>

<div class="explorer" bind:clientWidth={width}>
  {#if page || (connection && view === null)}
    <header>
      {#if page}<div class="brand"><Logo /> <span>DCB Explorer</span></div>{/if}
      {#if connection}
        {const { client, info } = $derived(connection)}
        <nav aria-label="Views">
          {#each Object.entries(VIEWS) as [name, title] (name)}
            {const current = $derived(shown === name ? 'page' : undefined)}
            {#if page}<a href="#{name}" aria-current={current}>{title}</a>
            {:else}<button aria-current={current} onclick={() => (chosen = name as View)}>{title}</button>{/if}
          {/each}
        </nav>
        <span class="spacer"></span>
        <StoreMenu url={client.url} {info} {open} change={fixed ? null : change} />
      {/if}
    </header>
  {/if}

  <svelte:element this={page ? 'main' : 'div'} class="main">
    {#if connection}
      {#if visited.has('dashboard')}
        <div hidden={shown !== 'dashboard'}>
          <!-- It brings the evaluator of the playground, which is larger than everything else. -->
          {#await import('./DashboardView.svelte')}
            <p class="muted center" role="status">Loading…</p>
          {:then { default: DashboardView }}
            <DashboardView {...connection} shared={dashboard} own={widgets === 'own'} />
          {:catch}
            <p class="problem center" role="alert">The dashboard could not be loaded. Reload the page to try again.</p>
          {/await}
        </div>
      {/if}
      {#if visited.has('events')}
        <div hidden={shown !== 'events'}>
          {#key query}<Events {...connection} {query} {narrow} />{/key}
        </div>
      {/if}
    {:else if problem !== null}
      <div class="connect notice" role="alert"><b>The explorer is not set up correctly.</b><p>{problem}</p></div>
    {:else if restoring}
      <p class="muted center" role="status">Connecting…</p>
    {:else if page}
      <Connect {connect} initial={failed} fixed={fixed ? url : null} />
    {:else if failed}
      {const { url, error } = $derived(failed)}
      <div class="connect notice" role="alert">
        <b>{error.message}</b> <button class="btn" onclick={() => open(url)}>Try again</button>
        {#if error.status === 401}<p>Sign in again, then come back to this page.</p>{/if}
      </div>
    {/if}
  </svelte:element>
</div>
