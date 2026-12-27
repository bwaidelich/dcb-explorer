<script lang="ts">
  import type { Catalog } from '../queries/catalog.svelte';
  import { toJson, toPhp, type QueryItem } from '../queries/query';
  import type { SavedQuery } from '../queries/saved';
  import { toText } from '../queries/text';
  import Picker from './Picker.svelte';
  import QueryInput from './QueryInput.svelte';
  import QueryText from './QueryText.svelte';
  import SavedQueries from './SavedQueries.svelte';
  import Transfer from './Transfer.svelte';

  interface Props {
    items: QueryItem[];
    queries: SavedQuery[];
    current: string | null;
    catalog: Catalog;
    open: (query: SavedQuery | null) => void;
    change: (queries: SavedQuery[]) => boolean;
  }
  let { items = $bindable(), queries, current = $bindable(), catalog, open, change }: Props = $props();

  let advanced = $state(false);
  let transferring = $state(false);
  let copied = $state<'JSON' | 'PHP' | null>(null);
  let item = $derived(items[0] ?? { types: [], tags: [] });

  function add(kind: 'type' | 'tag', value: string): void {
    const { types, tags } = item;
    items = [kind === 'type' ? { types: [...new Set([...types, value])], tags } : { types, tags: [...new Set([...tags, value])] }];
  }

  function remove(value: string, from: 'types' | 'tags'): void {
    const changed = { ...item, [from]: item[from].filter((other) => other !== value) };
    items = changed.types.length + changed.tags.length > 0 ? [changed] : [];
  }

  async function copy(language: 'JSON' | 'PHP'): Promise<void> {
    await navigator.clipboard.writeText(language === 'JSON' ? toJson(items) : toPhp(items));
    copied = language;
    setTimeout(() => (copied = null), 1500);
  }
</script>

<section class="panel query" aria-label="Filter">
  <SavedQueries {queries} bind:current {items} {open} {change} transfer={() => (transferring = true)} />

  {#if advanced}
    <span class="spacer"></span>
    {#each ['JSON', 'PHP'] as const as language}
      <button class="btn ghost" onclick={() => copy(language)}>{copied === language ? 'Copied' : `Copy ${language}`}</button>
    {/each}
    <button class="btn ghost link" onclick={() => (advanced = false)}>Simple</button>
    <div class="advanced"><QueryInput bind:items {catalog} /></div>
  {:else}
    <div class="filters">
      {#if items.length > 1}
        <button class="summary" title="Edit this query" onclick={() => (advanced = true)}><QueryText text={toText(items)} /></button>
      {:else}
        {#each item.types as type, index (type)}
          {#if index > 0}<span class="muted">or</span>{/if}
          <span class="chip type">{type}<button aria-label="Remove {type}" onclick={() => remove(type, 'types')}>×</button></span>
        {/each}
        {#each item.tags as tag, index (tag)}
          {#if index > 0}<span class="muted">and</span>{:else if item.types.length > 0}<span class="muted">with</span>{/if}
          <span class="chip tag">{tag}<button aria-label="Remove {tag}" onclick={() => remove(tag, 'tags')}>×</button></span>
        {/each}
        <Picker suggest={(input) => catalog.suggest(input, [...item.types, ...item.tags])} pick={add} />
      {/if}
    </div>
    {#if items.length > 0}<button class="btn ghost" onclick={() => (items = [])}>Clear</button>{/if}
    <button class="btn ghost link" onclick={() => (advanced = true)}>Advanced</button>
  {/if}
</section>

{#if transferring}
  <Transfer {queries} {catalog} {change} use={(imported) => (open(null), (items = imported))} close={() => (transferring = false)} />
{/if}
