<script lang="ts">
  import { Projection, ProjectionError } from '../dashboard/projection';
  import { isName, sourceOf, type Template } from '../dashboard/templates';
  import type { Catalog, Suggestion } from '../queries/catalog.svelte';
  import CodeInput from './CodeInput.svelte';
  import SourceText from './SourceText.svelte';

  interface Props {
    /** `null` for a new widget. */
    source: string | null;
    catalog: Catalog;
    /** Whether the browser kept it. */
    save: (source: string) => boolean;
    close: () => void;
  }
  let { source, catalog, save, close }: Props = $props();

  const id = $props.id();
  const TEMPLATES: Record<Template, string> = { count: 'Count', 'per-tag': 'Count per tag', latest: 'Latest value' };
  let types = $derived(catalog.knownTypes.filter(isName));
  let template = $state<Template>('count');
  let chosen = $state<string | null>(null);
  let type = $derived(chosen ?? types[0] ?? 'CourseDefined');
  // svelte-ignore state_referenced_locally
  let text = $state(source ?? sourceOf('count', type, catalog));
  let failed = $state(false);

  let read = $derived.by(() => {
    try {
      return { projection: new Projection(text), problem: '' };
    } catch (error) {
      if (!(error instanceof ProjectionError)) throw error;
      return { projection: null, problem: error.message };
    }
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
    if (read.projection) failed = !save(text);
    if (!failed) close();
  }
</script>

<dialog class="panel transfer editor" aria-labelledby="{id}-title" {@attach (dialog) => dialog.showModal()} onclose={close}>
  <form onsubmit={submit}>
    <div class="head">
      <h2 id="{id}-title">{source === null ? 'New widget' : 'Edit widget'}</h2>
      <button type="button" class="btn ghost" onclick={close}>Close</button>
    </div>
    {#if source === null}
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
    {#if failed}<p class="problem" role="alert">The browser did not let the explorer save this widget. It is gone when you leave the page.</p>{/if}
    <div class="actions">
      <a href="https://dcb.events/notation/" target="_blank" rel="noreferrer">About the notation</a>
      <span class="spacer"></span>
      <button class="btn primary" disabled={!read.projection}>{source === null ? 'Add widget' : 'Save'}</button>
    </div>
  </form>
</dialog>
