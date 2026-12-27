<script lang="ts">
  import type { Widget } from '../dashboard/widget.svelte';
  import { amount, shown } from './value';

  let { widget }: { widget: Widget } = $props();

  const FEW = 8;
  const MORE = 50;
  let search = $state('');
  let limit = $state(FEW);

  let names = $derived(widget.projection!.parameters.map(({ type }) => type).join(' and '));
  let rows = $derived(widget.rows.map(({ key, value }) => ({ name: key.join(' · '), value, amount: amount(value) })));
  let bars = $derived(rows.some(({ amount }) => amount !== null) && rows.every(({ amount, value }) => amount !== null || value === null));
  let most = $derived(rows.reduce((most, { amount }) => Math.max(most, amount ?? 0), 1));
  // The largest amounts, or else what came last.
  let ordered = $derived(bars ? rows.toSorted((a, b) => (b.amount ?? -Infinity) - (a.amount ?? -Infinity)) : rows.toReversed());
  let found = $derived(ordered.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase())));
</script>

{#if rows.length > FEW}
  <input type="search" placeholder="Find one of {rows.length.toLocaleString()}" aria-label="Find a {names}" bind:value={search} oninput={() => (limit = FEW)} />
{/if}
{#if rows.length > 0}
  <dl class={['rows', { bars }]}>
    {#each found.slice(0, limit) as { name, value, amount } (name)}
      <div>
        <dt class="mono" title={name}>{name}</dt>
        {#if bars}<div class="track"><div class="fill" style:width="{Math.max(0, ((amount ?? 0) / most) * 100)}%"></div></div>{/if}
        <dd>{bars ? shown(amount) : shown(value)}</dd>
      </div>
    {/each}
  </dl>
  {#if found.length === 0}<p class="muted">Nothing found.</p>{/if}
  {#if found.length > limit}
    <button class="btn ghost more" onclick={() => (limit += MORE)}>Show more of {found.length.toLocaleString()}</button>
  {/if}
{:else if widget.phase === 'live'}
  <p class="muted">No event with a tag for {names} yet. If its tags look different, declare them above the projection: <code>@tagSchema("course:{'{value}'}") tag type CourseId = string</code></p>
{/if}
