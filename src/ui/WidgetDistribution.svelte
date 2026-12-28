<script lang="ts">
  import { binsOf } from '../dashboard/summary';
  import { shown } from './value';

  let { amounts, names }: { amounts: number[]; names: string } = $props();

  let whole = $derived(amounts.every(Number.isInteger));
  let bins = $derived(
    binsOf(amounts).map(({ from, to, count }) => ({
      label: !whole ? `${shown(from)}–${shown(to)}` : to - from === 1 ? shown(from) : `${shown(from)}–${shown(to - 1)}`,
      count,
    })),
  );
  let most = $derived(bins.reduce((most, { count }) => Math.max(most, count), 1));
</script>

{#if bins.length > 0}
  <div class="distribution" role="img" aria-label="{names} by value: {bins.map(({ label, count }) => `${label}: ${count}`).join(', ')}">
    {#each bins as { label, count } (label)}
      <div title="{label}: {count.toLocaleString()} {names}">
        <span>{count.toLocaleString()}</span>
        <div class="column" style:height="{(count / most) * 84}px"></div>
        <small>{label}</small>
      </div>
    {/each}
  </div>
{:else}
  <p class="muted">No value yet.</p>
{/if}
