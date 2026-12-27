<script lang="ts">
  import { ApiError, StoreClient, type StoreInfo } from '../api/client';
  import { currentUrl, disconnect, rememberConnection, tokenOf } from '../connections';
  import Connect from './Connect.svelte';
  import Events from './Events.svelte';
  import Logo from './Logo.svelte';
  import StoreMenu from './StoreMenu.svelte';

  let connection = $state.raw<{ client: StoreClient; info: StoreInfo } | null>(null);
  let restoring = $state(false);
  let failed = $state.raw<{ url: string; error: ApiError } | null>(null);

  async function connect(url: string, token: string | null): Promise<void> {
    const client = new StoreClient(url, token);
    const info = await client.info();
    // `GET /` may succeed although the store cannot be reached.
    await client.head();
    rememberConnection({ url, store: info.store }, token);
    failed = null;
    connection = { client, info };
  }

  async function open(url: string): Promise<void> {
    connection = null;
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
    failed = null;
  }
</script>

<svelte:head><title>{connection ? `${connection.info.store} – DCB Explorer` : 'DCB Explorer'}</title></svelte:head>

<header>
  <div class="brand"><Logo /> DCB Explorer</div>
  {#if connection}
    {const { client, info } = $derived(connection)}
    <span class="spacer"></span>
    <StoreMenu url={client.url} {info} {open} {change} />
  {/if}
</header>

<main>
  {#if connection}
    <Events client={connection.client} info={connection.info} />
  {:else if restoring}
    <p class="muted center" role="status">Connecting…</p>
  {:else}
    <Connect {connect} initial={failed} />
  {/if}
</main>
