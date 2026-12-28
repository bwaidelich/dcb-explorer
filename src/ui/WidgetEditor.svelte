<script lang="ts">
  import { DEFAULT_GOAL, displayFor, displaysOf, nameOf, type Display } from '../dashboard/display';
  import { Projection, ProjectionError } from '../dashboard/projection';
  import { isName, sourceOf, type Template } from '../dashboard/templates';
  import type { Widget } from '../dashboard/widget.svelte';
  import type { Catalog, Suggestion } from '../queries/catalog.svelte';
  import CodeInput from './CodeInput.svelte';
  import DisplayPicker from './DisplayPicker.svelte';
  import MissingProperties from './MissingProperties.svelte';
  import SourceText from './SourceText.svelte';
  import WidgetValue from './WidgetValue.svelte';

  interface Props {
    /** `null` for a new widget. */
    widget: Widget | null;
    catalog: Catalog;
    /** What a widget would show for the oldest events, and whether these are all. */
    preview: (source: string, signal: AbortSignal) => Promise<{ widget: Widget; complete: boolean }>;
    /** Whether the browser kept it. */
    save: (source: string, display: Display) => boolean;
    close: () => void;
  }
  let { widget, catalog, preview, save, close }: Props = $props();

  const PREVIEW_AFTER_MS = 400;
  const MAX_TAGS = 200;
  const id = $props.id();
  const TEMPLATES: Record<Template, string> = { count: 'Count', 'per-tag': 'Count per tag', latest: 'Latest value' };
  let types = $derived(catalog.knownTypes.filter(isName));
  let template = $state<Template>('count');
  let chosen = $state<string | null>(null);
  let type = $derived(chosen ?? types[0] ?? 'CourseDefined');
  // svelte-ignore state_referenced_locally
  let text = $state(widget?.source ?? sourceOf('count', type, catalog));
  // svelte-ignore state_referenced_locally
  let picked = $state.raw<Display | null>(widget?.display ?? null);
  let failed = $state(false);

  let read = $derived.by(() => {
    try {
      return { projection: new Projection(text), problem: '' };
    } catch (error) {
      if (!(error instanceof ProjectionError)) throw error;
      return { projection: null, problem: error.message };
    }
  });

  let display = $derived(read.projection && displayFor(read.projection, picked));
  let shown = $state.raw<{ widget: Widget; complete: boolean } | 'failed' | null>(null);
  // The one that is edited has all its values already.
  let complete = $derived(widget !== null && !widget.broken && widget.source === text && (!display || widget.canShow(display.type)));
  let example = $derived(widget && complete ? { widget, complete: true } : shown);

  $effect(() => {
    const source = text;
    shown = null;
    if (!read.projection || complete) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      const result = await preview(source, abort.signal).catch(() => 'failed' as const);
      if (!abort.signal.aborted) shown = result;
    }, PREVIEW_AFTER_MS);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  });

  function suggest(text: string, caret: number): { start: number; suggestions: Suggestion[] } {
    const word = /\bon\s+([\p{L}_][\p{L}\p{M}\p{Nd}_]*)?$/u.exec(text.slice(0, caret));
    if (!word) return { start: caret, suggestions: [] };
    const input = word[1] ?? '';
    const suggestions = catalog.suggest(input, [input]).filter(({ kind, value }) => kind === 'type' && isName(value));
    return { start: caret - input.length, suggestions };
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    if (read.projection) failed = !save(text, display!);
    if (!failed) close();
  }
</script>

<dialog class="panel transfer editor" aria-labelledby="{id}-title" {@attach (dialog) => dialog.showModal()} onclose={close}>
  <form onsubmit={submit}>
    <div class="head">
      <h2 id="{id}-title">{widget ? 'Edit widget' : 'New widget'}</h2>
      <button type="button" class="btn ghost" onclick={close}>Close</button>
    </div>
    {#if !widget}
      <div class="actions">
        <span class="muted">Start with</span>
        <select aria-label="Kind of widget" bind:value={template} onchange={() => (text = sourceOf(template, type, catalog))}>
          {#each Object.entries(TEMPLATES) as [value, label] (value)}<option {value}>{label}</option>{/each}
        </select>
        {#if types.length > 0}
          <span class="muted">of</span>
          <select
            aria-label="Event type"
            value={type}
            onchange={(event) => ((chosen = event.currentTarget.value), (text = sourceOf(template, type, catalog)))}
          >
            {#each types as type (type)}<option>{type}</option>{/each}
          </select>
        {/if}
      </div>
    {/if}
    <CodeInput
      label="Projection"
      {text}
      invalid={read.problem !== ''}
      describedby="{id}-help"
      {suggest}
      written={({ value }) => `${value} `}
      onchange={(changed) => ((text = changed), (failed = false))}
    >
      {#snippet colored(text)}<SourceText {text} />{/snippet}
    </CodeInput>
    <div id="{id}-help" aria-live="polite">
      {#if read.projection}
        {const { types, parameters } = $derived(read.projection)}
        <div class="chips reads">
          <span class="muted">Reads</span>
          {#each types as type (type)}<span class="chip type">{type}</span>{/each}
          <span class="muted">{parameters.length > 0 ? `and keeps a value for each ${parameters.map(({ type }) => type).join(' and ')}` : 'of the whole store'}</span>
        </div>
      {:else}
        <p class="problem">{read.problem}</p>
      {/if}
    </div>
    {#if read.projection && display}
      <div class="look">
        <section>
          <h3>Show as</h3>
          <DisplayPicker types={displaysOf(read.projection)} chosen={display.type} choose={(type) => (picked = { ...display, type })} />
          {#if display.type === 'goal'}
            <label>
              Goal
              <input
                type="number"
                min="0"
                step="any"
                value={display.goal ?? DEFAULT_GOAL}
                oninput={({ currentTarget: { valueAsNumber } }) => valueAsNumber > 0 && (picked = { ...display, goal: valueAsNumber })}
              />
            </label>
          {:else if display.type === 'one'}
            <label>
              {read.projection.parameters.map(({ type }) => type).join(' and ')}
              <input type="text" list="{id}-tags" value={display.tag ?? ''} oninput={({ currentTarget }) => (picked = { ...display, tag: currentTarget.value.trim() })} />
            </label>
            <datalist id="{id}-tags">
              {#if example && example !== 'failed'}
                {#each example.widget.rows.slice(0, MAX_TAGS) as { key } (nameOf(key))}<option value={nameOf(key)}></option>{/each}
              {/if}
            </datalist>
          {/if}
        </section>
        <section aria-label="Preview">
          <h3>Preview</h3>
          <div class="example">
            {#if example === null}
              <p class="muted" role="status">Reading events…</p>
            {:else if example === 'failed'}
              <p class="muted">There is no preview, because the events could not be read.</p>
            {:else}
              <div class="panel widget">
                {#if example.widget.problem}<p class="problem">{example.widget.problem}</p>{/if}
                <WidgetValue widget={example.widget} {display} />
                <MissingProperties missing={example.widget.missing} />
              </div>
              {#if !example.complete}<p class="muted">From the first {example.widget.events.toLocaleString()} events. The widget reads them all.</p>{/if}
            {/if}
          </div>
        </section>
      </div>
    {/if}
    {#if failed}<p class="problem" role="alert">The browser did not let the explorer save this widget. It is gone when you leave the page.</p>{/if}
    <div class="actions">
      <a href="https://dcb.events/notation/" target="_blank" rel="noreferrer">About the notation</a>
      <span class="spacer"></span>
      <button class="btn primary" disabled={!read.projection}>{widget ? 'Save' : 'Add widget'}</button>
    </div>
  </form>
</dialog>
