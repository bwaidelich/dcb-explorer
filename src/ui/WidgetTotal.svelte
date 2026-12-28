<script lang="ts">
  import { totalOf } from '../dashboard/summary';
  import { shown } from './value';

  let { amounts, names }: { amounts: number[]; names: string } = $props();
  let total = $derived(totalOf(amounts));
</script>

{#if total}
  <div class="big">{shown(total.sum)}</div>
  <dl class="facts">
    <div><dt>Average</dt><dd>{shown(total.average)}</dd></div>
    <div><dt>Lowest</dt><dd>{shown(total.lowest)}</dd></div>
    <div><dt>Highest</dt><dd>{shown(total.highest)}</dd></div>
    <div><dt>{names}</dt><dd>{shown(amounts.length)}</dd></div>
  </dl>
{:else}
  <p class="muted">No value yet.</p>
{/if}
