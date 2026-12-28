<script lang="ts">
  import type { Snippet } from 'svelte';
  import { shown } from './value';

  interface Props {
    /** Round values from the lowest to the highest. */
    ticks: number[];
    /** What the horizontal axis begins and ends with. */
    from: string;
    to: string;
    label: string;
    children: Snippet;
  }
  let { ticks, from, to, label, children }: Props = $props();

  let low = $derived(ticks[0]!);
  let range = $derived(ticks.at(-1)! - low);
</script>

<div class="chart" role="img" aria-label={label}>
  <div class="ticks">
    {#each ticks as tick (tick)}<span>{shown(tick)}</span>{/each}
  </div>
  <div class="plot">
    {#each ticks as tick (tick)}<div class={['grid', { zero: tick === 0 }]} style:bottom="{((tick - low) / range) * 100}%"></div>{/each}
    {@render children()}
  </div>
  <div class="axis"><span>{from}</span><span>{to}</span></div>
</div>
