<script lang="ts">
  import { now } from '../age';
  import { ticksOf } from '../dashboard/summary';
  import type { Point } from '../dashboard/track';
  import ChartFrame from './ChartFrame.svelte';
  import { shown } from './value';

  let { points }: { points: Point[] } = $props();

  const DAY_MS = 86_400_000;
  let hovered = $state<number | null>(null);

  let timed = $derived(points.every(([, at]) => at !== null));
  /** With times the last value goes on until now. Without, each change takes the same space. */
  let end = $derived(timed ? Math.max(now(), points.at(-1)![1]!) : points.length - 1);
  let start = $derived(timed ? points[0]![1]! : 0);
  let ticks = $derived(ticksOf(points.reduce((a, [b]) => Math.min(a, b), Infinity), points.reduce((a, [b]) => Math.max(a, b), -Infinity)));
  let placed = $derived.by(() => {
    const [low, high] = [ticks[0]!, ticks.at(-1)!];
    return points.map(([value, at], index) => ({
      value,
      at,
      x: (((timed ? at! : index) - start) / (end - start || 1)) * 100,
      y: 100 - ((value - low) / (high - low)) * 100,
    }));
  });
  // A value stays until the next change.
  let path = $derived(`M${placed.map(({ x, y }, index) => (index === 0 ? `${x.toFixed(2)} ${y.toFixed(2)}` : `H${x.toFixed(2)} V${y.toFixed(2)}`)).join(' ')} H100`);
  let current = $derived(placed[hovered ?? -1] ?? placed.at(-1)!);
  let isHovered = $derived(hovered !== null && placed[hovered] !== undefined);

  const time = (at: number): string =>
    new Date(at).toLocaleString(undefined, end - start < 2 * DAY_MS ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'medium' });

  function hover(event: PointerEvent & { currentTarget: HTMLElement }): void {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - left) / width) * 100;
    hovered = Math.max(placed.findLastIndex((point) => point.x <= x), 0);
  }
</script>

<div class="reading">
  <b>{shown(current.value)}</b>
  <span class="muted">{!isHovered ? 'now' : current.at === null ? '' : time(current.at)}</span>
</div>
<ChartFrame {ticks} from={timed ? time(start) : 'First change'} to={timed ? 'Now' : 'Last change'} label="From {shown(placed[0]!.value)} to {shown(placed.at(-1)!.value)}">
  <div class="hover" role="presentation" onpointermove={hover} onpointerleave={() => (hovered = null)}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>
    {#if isHovered}<div class="cross" style:left="{current.x}%"></div>{/if}
    <div class="point" style:left="{isHovered ? current.x : 100}%" style:top="{current.y}%"></div>
  </div>
</ChartFrame>
