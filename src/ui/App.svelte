<script lang="ts">
  import { ApiError, StoreClient, type StoreInfo } from '../api/client';
  import { currentUrl, disconnect, rememberConnection, tokenOf } from '../connections';
  import { loadSources } from '../dashboard/saved';
  import { Catalog } from '../queries/catalog.svelte';
  import Connect from './Connect.svelte';
  import Events from './Events.svelte';
  import Logo from './Logo.svelte';
  import StoreMenu from './StoreMenu.svelte';

  let connection = $state.raw<{ client: StoreClient; info: StoreInfo; catalog: Catalog } | null>(null);
  type View = 'dashboard' | 'events';
  let view = $state<View>('events');
  /** Views that were open stay as they are, so that nobody loses a query. */
  let visited = $state.raw<ReadonlySet<View>>(new Set());

  let restoring = $state(false);
  let failed = $state.raw<{ url: string; error: ApiError } | null>(null);

  const viewOf = (hash: string): View | null => (hash === '#dashboard' ? 'dashboard' : hash === '#events' ? 'events' : null);

  function show(next: View): void {
    view = next;
    visited = new Set([...visited, next]);
  }

  async function connect(url: string, token: string | null): Promise<void> {
    const client = new StoreClient(url, token);
    const info = await client.info();
    // `GET /` may succeed although the store cannot be reached.
    await client.head();
    rememberConnection({ url, store: info.store }, token);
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
  const current = currentUrl();
  if (current !== null) void open(current);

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
    <StoreMenu url={client.url} {info} {open} {change} />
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
  {:else if restoring}
    <p class="muted center" role="status">Connecting…</p>
  {:else}
    <Connect {connect} initial={failed} />
  {/if}
</main>
