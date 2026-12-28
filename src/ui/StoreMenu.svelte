<script lang="ts">
  import type { StoreInfo } from '../api/client';
  import { recentConnections } from '../connections';
  import { DEMO_URL } from '../demo/client';

  interface Props {
    url: string;
    info: StoreInfo;
    open: (url: string) => void;
    /** `null` if this explorer has only one store. */
    change: (() => void) | null;
  }
  let { url, info, open, change }: Props = $props();

  // svelte-ignore state_referenced_locally
  const others = recentConnections().filter((recent) => recent.url !== url);
  const isDemo = $derived(url === DEMO_URL);
  const host = $derived(isDemo ? 'in this browser' : url.replace(/^https?:\/\//, ''));

  const CAPABILITIES: Record<string, string> = {
    append: 'Append',
    idempotentAppend: 'Idempotent append',
    readBackwards: 'Read backwards',
    subscribe: 'Subscribe',
    eventId: 'Event ids',
    metadata: 'Metadata',
    contentType: 'Content types',
    binaryData: 'Binary data',
  };

  function bytes(count: number): string {
    const [size, unit] = count >= 1024 ** 2 ? [1024 ** 2, 'MiB'] : count >= 1024 ? [1024, 'KiB'] : [1, 'bytes'];
    return `${(count / size).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`;
  }
</script>

<button class="btn store" popovertarget="store" title={isDemo ? undefined : url}>
  <span class="dot"></span>
  <b>{info.store}</b>
  <span class="mono muted">{host}</span>
  <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
</button>

<div id="store" class="panel" popover="auto" role="dialog" aria-label="Event store">
  <h2>{info.store} {#if info.storeVersion}<span class="muted">{info.storeVersion}</span>{/if}</h2>
  {#if isDemo}<p class="muted">Made up events of a school, to try the explorer. They live in this browser, and a new one appears every few seconds.</p>{/if}
  <dl>
    {#if !isDemo}<dt>Address</dt><dd class="mono">{url}</dd>{/if}
    {#if info.server}<dt>Server</dt><dd>{info.server} <span class="muted">{info.serverVersion}</span></dd>{/if}
    <dt>Protocol</dt><dd>DCB HTTP API {info.version}</dd>
    {#if info.pageSize !== null}<dt>Page size</dt><dd>up to {info.pageSize.toLocaleString()} events</dd>{/if}
    {#if info.requestBytes !== null}<dt>Request size</dt><dd>up to {bytes(info.requestBytes)}</dd>{/if}
  </dl>

  <h3>Capabilities</h3>
  <ul class="capabilities">
    {#each Object.entries(info.capabilities) as [name, supported] (name)}
      <li class={{ muted: !supported }}>
        <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" role="img" aria-label={supported ? 'Supported:' : 'Not supported:'}>
          <path d={supported ? 'M2 6.5 5 9.5 10 3' : 'M3 3l6 6M9 3l-6 6'} />
        </svg>
        {CAPABILITIES[name] ?? name}
      </li>
    {/each}
  </ul>

  {#if change}
    <h3>Change store</h3>
    {#if others.length > 0 || !isDemo}
      <ul class="recent">
        {#each others as other (other.url)}
          <li><button class="open" onclick={() => open(other.url)}><b>{other.store}</b> <span class="mono muted">{other.url}</span></button></li>
        {/each}
        {#if !isDemo}<li><button class="open" onclick={() => open(DEMO_URL)}><b>Demo</b> <span class="muted">made up events</span></button></li>{/if}
      </ul>
    {/if}
    <button class="btn" onclick={change}>Other address…</button>
  {/if}
</div>
