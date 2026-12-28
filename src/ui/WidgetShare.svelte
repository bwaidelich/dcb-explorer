<script lang="ts">
  import { sharesOf } from '../dashboard/summary';
  import { shown } from './value';

  let { rows }: { rows: { name: string; amount: number }[] } = $props();

  const COLORS = 4;
  /** Below this share, the percentage does not fit into its part. */
  const NARROW = 0.13;
  let parts = $derived(sharesOf(rows, COLORS));

  // A part keeps its color while others overtake it.
  let colors = new Map<string, number>();
  let colored = $derived.by(() => {
    const names = (parts ?? []).flatMap(({ name }) => (name === null ? [] : [name]));
    colors = new Map([...colors].filter(([name]) => names.includes(name)));
    for (const name of names) {
      if (colors.has(name)) continue;
      const used = new Set(colors.values());
      colors.set(name, Array.from({ length: COLORS }, (_, color) => color).find((color) => !used.has(color))!);
    }
    return (parts ?? []).map((part) => ({
      ...part,
      label: part.name ?? 'Other',
      percent: `${shown(Math.round(part.share * 100))} %`,
      color: part.name === null ? 'other' : `color-${colors.get(part.name)}`,
    }));
  });
</script>

{#if parts}
  <div class="share" role="img" aria-label={colored.map(({ label, percent }) => `${label} ${percent}`).join(', ')}>
    {#each colored as { label, percent, share, color, amount } (label + color)}
      <div class={color} style:flex-grow={share} title="{label}: {shown(amount)} ({percent})">{share >= NARROW ? percent : ''}</div>
    {/each}
  </div>
  <ul class="legend">
    {#each colored as { label, percent, share, color } (label + color)}
      <li><span class={color}></span>{label}{#if share < NARROW}<span class="muted">{percent}</span>{/if}</li>
    {/each}
  </ul>
{:else}
  <p class="muted">{rows.some(({ amount }) => amount < 0) ? 'There are negative values, so these are no parts of a whole.' : 'All values are zero.'}</p>
{/if}
