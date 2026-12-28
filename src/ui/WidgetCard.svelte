<script lang="ts">
  import type { Widget } from '../dashboard/widget.svelte';
  import WidgetRows from './WidgetRows.svelte';
  import { shown } from './value';

  interface Props {
    widget: Widget;
    edit: () => void;
    remove: () => void;
    pause: () => void;
    resume: () => void;
  }
  let { widget, edit, remove, pause, resume }: Props = $props();

  const MAX_ELEMENTS = 14;
  const MAX_TYPES = 4;
  let removing = $state(false);
  let projection = $derived(widget.projection);
  let grouped = $derived(projection !== null && projection.parameters.length > 0);
  let value = $derived(widget.rows[0]?.value);
  /** `CourseCapacity` as "Course Capacity". */
  let title = $derived(projection?.name.replace(/(?<=\p{Ll})(?=\p{Lu})/gu, ' ') ?? 'Broken widget');

  let line = $derived.by(() => {
    const [low, high] = [Math.min(...widget.history), Math.max(...widget.history)];
    const step = 100 / Math.max(widget.history.length - 1, 1);
    return widget.history.map((value, index) => `${(index * step).toFixed(2)},${(30 - ((value - low) / (high - low || 1)) * 28).toFixed(2)}`).join(' ');
  });
</script>

<article class={['panel', 'widget', { wide: grouped }]} aria-label={title}>
  <div class="head">
    <h2>{title}</h2>
    <button class="btn ghost" onclick={edit}>Edit</button>
    {#if removing}
      <button class="btn" onclick={remove} onblur={() => (removing = false)} {@attach (button) => button.focus()}>Really remove</button>
    {:else}
      <button class="btn ghost" onclick={() => (removing = true)}>Remove</button>
    {/if}
  </div>

  {#if widget.problem}<p class="problem" role="alert">{widget.problem}</p>{/if}
  {#if projection}
    {#if grouped}
      <WidgetRows {widget} />
    {:else if Array.isArray(value)}
      <div class="big">{value.length.toLocaleString()}</div>
      <div class="chips">
        {#each value.slice(-MAX_ELEMENTS) as element}<span class="chip">{shown(element)}</span>{/each}
        {#if value.length > MAX_ELEMENTS}<span class="muted">and {(value.length - MAX_ELEMENTS).toLocaleString()} before</span>{/if}
      </div>
    {:else}
      <div class={['big', { text: typeof value !== 'number' }]}>{shown(value)}</div>
      {#if widget.history.length > 1}
        <svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label="The last {widget.history.length} changes">
          <polygon points="0,32 {line} 100,32" /><polyline points={line} />
        </svg>
      {/if}
    {/if}

    <div class="foot">
      {#if widget.phase === 'reading' && !widget.problem}
        <span role="status">Reading, {widget.events.toLocaleString()} events so far</span>
        <button class="btn" onclick={pause}>Stop</button>
      {:else if widget.phase === 'stopped'}
        <span role="status">Stopped after {widget.events.toLocaleString()} events, so this is not the current value</span>
        <button class="btn" onclick={resume}>Continue</button>
      {:else}
        <span>{widget.events.toLocaleString()} {widget.events === 1 ? 'event' : 'events'} of</span>
        {#each projection.types.slice(0, MAX_TYPES) as type (type)}<span class="chip type">{type}</span>{/each}
        {#if projection.types.length > MAX_TYPES}
          <span title={projection.types.slice(MAX_TYPES).join(', ')}>and {projection.types.length - MAX_TYPES} more types</span>
        {/if}
      {/if}
    </div>
  {/if}
</article>
