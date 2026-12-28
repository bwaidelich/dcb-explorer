<script lang="ts">
  import { now } from '../age';
  import { ticksOf } from '../dashboard/summary';
  import { changesUntil, dateOf, dayOf, type DayChange } from '../dashboard/track';
  import ChartFrame from './ChartFrame.svelte';
  import { shown } from './value';

  let { days }: { days: DayChange[] } = $props();

  const COUNT = 14;
  let today = $derived(dayOf(now()));
  let changes = $derived(changesUntil(days, today, COUNT));
  let ticks = $derived(ticksOf(changes.reduce((a, [, b]) => Math.min(a, b), 0), changes.reduce((a, [, b]) => Math.max(a, b), 0)));
  let range = $derived(ticks.at(-1)! - ticks[0]!);

  const name = (day: number): string => (day === today ? 'Today' : dateOf(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }));
  const signed = (change: number): string => (change > 0 ? `+${shown(change)}` : shown(change));
</script>

<div class="reading"><b>{signed(changes.at(-1)![1])}</b> <span class="muted">today</span></div>
<ChartFrame {ticks} from={name(changes[0]![0])} to="Today" label={changes.map(([day, change]) => `${name(day)}: ${signed(change)}`).join(', ')}>
  <div class="days">
    {#each changes as [day, change] (day)}
      <div title="{name(day)}: {signed(change)}">
        <div
          class={['column', { negative: change < 0 }]}
          style:bottom="{((Math.min(change, 0) - ticks[0]!) / range) * 100}%"
          style:height="{(Math.abs(change) / range) * 100}%"
        ></div>
      </div>
    {/each}
  </div>
</ChartFrame>
