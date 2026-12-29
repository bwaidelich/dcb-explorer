<script lang="ts">
  import { loadConfig, type Config } from '../config';
  import { currentUrl } from '../connections';
  import Explorer, { type View } from './Explorer.svelte';

  // The page of its own: it has a title, an address and a file with settings.
  let config = $state.raw<Config | null>(null);
  let problem = $state<string | null>(null);
  let store = $state<string | null>(null);

  const viewOf = (hash: string): View | null => (hash === '#dashboard' ? 'dashboard' : hash === '#events' ? 'events' : null);
  let view = $state<View | null>(viewOf(location.hash));

  loadConfig().then(
    (loaded) => (config = loaded),
    (error: Error) => {
      problem = error.message;
      config = { store: null };
    },
  );
</script>

<svelte:head><title>{store === null ? 'DCB Explorer' : `${store} – DCB Explorer`}</title></svelte:head>

<svelte:window onhashchange={() => (view = viewOf(location.hash) ?? view)} />

{#if config}<Explorer page url={config.store ?? currentUrl()} fixed={config.store !== null} {problem} {view} bind:store />{/if}
