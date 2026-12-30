<script lang="ts">
  import { displayFor } from '../dashboard/display';
  import type { Widget } from '../dashboard/widget.svelte';
  import MissingProperties from './MissingProperties.svelte';
  import WidgetValue from './WidgetValue.svelte';

  interface Change {
    edit: () => void;
    remove: () => void;
    /** Starts to move the widget. `null` if there is no other place. */
    grab: ((event: PointerEvent) => void) | null;
    /** Moves it with the arrow keys. */
    step: (event: KeyboardEvent) => void;
  }
  interface Props {
    widget: Widget;
    pause: () => void;
    resume: () => void;
    /** `null` if it can only be looked at. */
    change: Change | null;
  }
  let { widget, pause, resume, change }: Props = $props();

  const MAX_TYPES = 4;
  let article = $state<HTMLElement>();
  let removing = $state(false);
  /** Without a mouse there is no hover, so a button shows the tools. */
  let open = $state(false);
  let projection = $derived(widget.projection);
  let display = $derived(projection && displayFor(projection, widget.display));
  /** `CourseCapacity` as "Course Capacity". */
  let title = $derived(projection?.name.replace(/(?<=\p{Ll})(?=\p{Lu})/gu, ' ') ?? 'Broken widget');
</script>

<!-- Outside of a shadow root the target is only its host. -->
<svelte:window onpointerdown={(event) => open && !event.composedPath().includes(article!) && (open = false)} />

<article class={['panel', 'widget', { open }]} aria-label={title} bind:this={article}>
  <div class="head">
    <!-- The button "Move" does the same for the keyboard and for touch. -->
    <h2 class={{ grab: change !== null && change.grab !== null }}><span role="presentation" onpointerdown={(event) => event.pointerType === 'mouse' && change?.grab?.(event)}>{title}</span></h2>
    {#if change}
      {const { edit, remove, grab, step } = $derived(change)}
      <button class="btn ghost more-tools" aria-label="Edit, move or remove" aria-expanded={open} onclick={() => (open = !open)}>
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10 h.01 M10 10 h.01 M16 10 h.01" stroke-width="3" /></svg>
      </button>
      <div class="tools">
        {#if removing}
          <button class="btn" onclick={remove} onblur={() => (removing = false)} {@attach (button) => button.focus()}>Really remove</button>
        {:else}
          {#if grab}
            <button class="btn ghost move" aria-label="Move" title="Move, by dragging or with the arrow keys" onpointerdown={grab} onkeydown={step}>
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 5 h.01 M12.5 5 h.01 M7.5 10 h.01 M12.5 10 h.01 M7.5 15 h.01 M12.5 15 h.01" stroke-width="2.6" /></svg>
            </button>
          {/if}
          <button class="btn ghost" aria-label="Edit" title="Edit" onclick={edit}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16 l.8 -3.4 L13 4.4 l2.6 2.6 L7.4 15.2 Z M11.4 6 l2.6 2.6" /></svg>
          </button>
          <button class="btn ghost" aria-label="Remove" title="Remove" onclick={() => (removing = true)}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6 H16 M8 6 V4 H12 V6 M5.5 6 L6.3 16 H13.7 L14.5 6 M8.6 9 V13 M11.4 9 V13" /></svg>
          </button>
        {/if}
      </div>
    {/if}
  </div>

  {#if widget.problem}<p class="problem" role="alert">{widget.problem}</p>{/if}
  {#if projection}
    <WidgetValue {widget} display={display!} />
    <MissingProperties missing={widget.missing} />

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
