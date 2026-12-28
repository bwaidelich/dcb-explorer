<script lang="ts">
  import { ApiError, StoreClient, type EventStore, type StoreInfo } from '../api/client';
  import { loadConfig } from '../config';
  import { currentUrl, disconnect, rememberConnection, rememberCurrent, tokenOf } from '../connections';
  import { loadSources } from '../dashboard/saved';
  import { DEMO_URL, DemoClient } from '../demo/client';
  import { prepareDemo } from '../demo/examples';
  import { Catalog } from '../queries/catalog.svelte';
  import Connect from './Connect.svelte';
  import Events from './Events.svelte';
  import Logo from './Logo.svelte';
  import StoreMenu from './StoreMenu.svelte';

  let connection = $state.raw<{ client: EventStore; info: StoreInfo; catalog: Catalog } | null>(null);
  type View = 'dashboard' | 'events';
  let view = $state<View>('events');
  /** Views that were open stay as they are, so that nobody loses a query. */
  let visited = $state.raw<ReadonlySet<View>>(new Set());

  /** The store of an explorer that has only one. */
  let fixed = $state<string | null>(null);
  let misconfigured = $state<string | null>(null);
  let restoring = $state(true);
  let failed = $state.raw<{ url: string; error: ApiError } | null>(null);

  const viewOf = (hash: string): View | null => (hash === '#dashboard' ? 'dashboard' : hash === '#events' ? 'events' : null);

  function show(next: View): void {
    view = next;
    visited = new Set([...visited, next]);
  }

  async function connect(url: string, token: string | null): Promise<void> {
    const client = url === DEMO_URL ? new DemoClient() : new StoreClient(url, token);
    const info = await client.info();
    // `GET /` may succeed although the store cannot be reached.
    await client.head();
    if (url === DEMO_URL) {
      rememberCurrent(url);
      prepareDemo();
    } else rememberConnection({ url, store: info.store }, token);
    failed = null;
    connection = { client, info, catalog: new Catalog(url) };
    show(viewOf(location.hash) ?? (loadSources(url).length > 0 ? 'dashboard' : 'events'));
  }

  async function open(url: string): Promise<void> {
    connection = null;
    visited = new Set();
    restoring = true;
    try {
      await connect(url, tokenOf(url));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      failed = { url, error };
    } finally {
      restoring = false;
    }
  }

  async function start(): Promise<void> {
    try {
      fixed = (await loadConfig()).store;
    } catch (error) {
      misconfigured = (error as Error).message;
      return;
    }
    const url = fixed ?? currentUrl();
    if (url !== null) await open(url);
    else restoring = false;
  }
  void start();

  function change(): void {
    disconnect();
    connection = null;
    visited = new Set();
    failed = null;
  }
</script>

<svelte:head><title>{connection ? `${connection.info.store} – DCB Explorer` : 'DCB Explorer'}</title></svelte:head>

<svelte:window onhashchange={() => show(viewOf(location.hash) ?? view)} />

<header>
  <div class="brand"><Logo /> <span>DCB Explorer</span></div>
  {#if connection}
    {const { client, info } = $derived(connection)}
    <nav aria-label="Views">
      <a href="#dashboard" aria-current={view === 'dashboard' ? 'page' : undefined}>Dashboard</a>
      <a href="#events" aria-current={view === 'events' ? 'page' : undefined}>Events</a>
    </nav>
    <span class="spacer"></span>
    <StoreMenu url={client.url} {info} {open} change={fixed === null ? change : null} />
  {/if}
</header>

<main>
  {#if connection}
    {#if visited.has('dashboard')}
      <div hidden={view !== 'dashboard'}>
        <!-- It brings the evaluator of the playground, which is larger than everything else. -->
        {#await import('./DashboardView.svelte')}
          <p class="muted center" role="status">Loading…</p>
        {:then { default: DashboardView }}
          <DashboardView {...connection} />
        {:catch}
          <p class="problem center" role="alert">The dashboard could not be loaded. Reload the page to try again.</p>
        {/await}
      </div>
    {/if}
    {#if visited.has('events')}
      <div hidden={view !== 'events'}><Events {...connection} /></div>
    {/if}
  {:else if misconfigured !== null}
    <div class="connect notice" role="alert"><b>The explorer is not set up correctly.</b><p>{misconfigured}</p></div>
  {:else if restoring}
    <p class="muted center" role="status">Connecting…</p>
  {:else}
    <Connect {connect} initial={failed} {fixed} />
  {/if}
</main>
