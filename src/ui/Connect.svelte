<script lang="ts">
  import { onMount } from 'svelte';
  import { addressSpace, parseStoreUrl } from '../api/address';
  import { ApiError } from '../api/client';
  import { networkPermission } from '../api/permission';
  import { forgetConnection, recentConnections, tokenOf } from '../connections';
  import { DEMO_URL } from '../demo/client';

  interface Props {
    connect: (url: string, token: string | null) => Promise<void>;
    initial: { url: string; error: ApiError } | null;
    /** The address, if this explorer has only one store. */
    fixed: string | null;
  }
  let { connect, initial, fixed }: Props = $props();

  // svelte-ignore state_referenced_locally
  let address = $state(fixed ?? initial?.url ?? recentConnections()[0]?.url ?? 'http://127.0.0.1:8080');
  // svelte-ignore state_referenced_locally
  let token = $state((initial && tokenOf(initial.url)) ?? '');
  // svelte-ignore state_referenced_locally
  let failure = $state.raw<{ url: string; error: ApiError } | null>(initial);
  let invalid = $state<string | null>(null);
  let connecting = $state(false);
  let permission = $state<PermissionState | null>(null);
  let recent = $state.raw(recentConnections());

  onMount(async () => {
    if (initial) permission = await networkPermission(initial.url);
  });

  async function submit(): Promise<void> {
    invalid = null;
    failure = null;
    let url: string;
    try {
      url = parseStoreUrl(address);
    } catch (error) {
      invalid = (error as Error).message;
      return;
    }
    connecting = true;
    permission = await networkPermission(url);
    try {
      await connect(url, token.trim() || null);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      permission = await networkPermission(url);
      failure = { url, error };
    } finally {
      connecting = false;
    }
  }

  function open(url: string): void {
    address = url;
    token = tokenOf(url) ?? '';
    void submit();
  }

  function forget(url: string): void {
    forgetConnection(url);
    recent = recentConnections();
  }

  const isInsecure = (url: string) => location.protocol === 'https:' && url.startsWith('http://');
  const isPrivate = (url: string) => addressSpace(new URL(url)) !== 'public';
  const isOtherOrigin = (url: string) => new URL(url).origin !== location.origin;
</script>

<div class="connect">
  {#if fixed === null}
    <h1>Connect to an event store</h1>
    <p class="lede">
      Any store that offers the <a href="https://github.com/dcb-events/dcb-http-api" target="_blank" rel="noreferrer">DCB HTTP API</a>,
      itself or through a gateway. The explorer only reads, and your browser talks to the store directly.
    </p>
  {:else}
    <h1>Connect to the event store</h1>
    <p class="lede mono">{fixed}</p>
  {/if}

  <form class="panel" onsubmit={(event) => (event.preventDefault(), submit())}>
    {#if fixed === null}
      <label for="address">Address</label>
      <input id="address" type="text" class="mono" bind:value={address} autocomplete="url" spellcheck="false" autocapitalize="off"
        aria-invalid={invalid !== null} aria-describedby={invalid ? 'invalid' : undefined} />
      {#if invalid}<p id="invalid" class="problem" role="alert">{invalid}</p>{/if}
    {/if}

    <label for="token">Token <span class="muted">if the store requires one, kept for this tab only</span></label>
    <input id="token" type="password" class="mono" bind:value={token} autocomplete="off" />

    <button class="btn primary" disabled={connecting}>{connecting ? 'Connecting…' : 'Connect'}</button>

    {#if connecting && permission === 'prompt'}
      <p role="status">Your browser asks whether this page may access your device or network. Allow it to connect to the store.</p>
    {/if}

    {#if failure}
      {const { url, error } = $derived(failure)}
      <div class="notice" role="alert">
        <b>{error.message}</b>
        {#if error.kind === 'unreachable' && permission === 'denied'}
          <p>
            Your browser does not let this page access your device or network. Allow it in the settings for this site,
            next to the address of this page, and connect again.
          </p>
        {:else if error.kind === 'unreachable' && permission === 'prompt'}
          <p>Your browser still waits for you to allow access to your device or network. Connect again and allow it.</p>
        {:else if error.kind === 'unreachable'}
          <p>The browser does not say why. Check in this order:</p>
          <ol>
            <li>Is the server running at <span class="mono">{url}</span>?</li>
            {#if isOtherOrigin(url)}
              <li>
                Does it allow this page? A gateway needs the option
                <code>--allow-origin {location.origin}</code>, the PHP server
                <code>allowedOrigins: ['{location.origin}']</code>.
              </li>
            {/if}
            {#if isInsecure(url) && isPrivate(url)}
              <li>
                Did you allow the browser to access your device or local network? Safari does not support this. Use Chrome or Firefox there.
              </li>
            {:else if isInsecure(url)}
              <li>This page uses https, so browsers block a store that offers only http.</li>
            {/if}
          </ol>
        {:else if error.status === 401}
          <p>{token ? 'The token is not valid for this store.' : isOtherOrigin(url) ? 'This store requires a token.' : 'This store requires a token, or that you are signed in on this site.'}</p>
        {/if}
      </div>
    {/if}
  </form>

  {#if fixed === null}
    <div class="demo panel">
      <p><b>No event store at hand?</b> Try the explorer with made up events. They stay in your browser.</p>
      <button class="btn" onclick={() => connect(DEMO_URL, null)} disabled={connecting}>Open the demo</button>
    </div>
  {/if}

  {#if fixed === null && recent.length > 0}
    <h2>Recent</h2>
    <ul class="recent panel">
      {#each recent as { url, store } (url)}
        <li>
          <button class="open" onclick={() => open(url)} disabled={connecting}>
            <b>{store}</b> <span class="mono muted">{url}</span>
          </button>
          <button class="btn ghost" onclick={() => forget(url)} aria-label="Forget {url}">Forget</button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
