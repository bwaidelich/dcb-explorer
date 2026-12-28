<script lang="ts">
  import { displayFor } from '../dashboard/display';
  import type { Widget } from '../dashboard/widget.svelte';
  import WidgetValue from './WidgetValue.svelte';

  interface Props {
    widget: Widget;
    edit: () => void;
    remove: () => void;
    pause: () => void;
    resume: () => void;
  }
  let { widget, edit, remove, pause, resume }: Props = $props();

  const MAX_TYPES = 4;
  let removing = $state(false);
  let projection = $derived(widget.projection);
  let display = $derived(projection && displayFor(projection, widget.display));
  /** Names and values side by side need space. */
  let wide = $derived(display?.type === 'table' || display?.type === 'bars' || display?.type === 'trends');
  /** `CourseCapacity` as "Course Capacity". */
  let title = $derived(projection?.name.replace(/(?<=\p{Ll})(?=\p{Lu})/gu, ' ') ?? 'Broken widget');
</script>

<article class={['panel', 'widget', { wide }]} aria-label={title}>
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
    <WidgetValue {widget} display={display!} />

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
