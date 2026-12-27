<script lang="ts">
  import type { Catalog, Suggestion } from '../queries/catalog.svelte';
  import type { QueryItem } from '../queries/query';
  import { parseText, tagText, toText, typeText, wordAt } from '../queries/text';
  import QueryText from './QueryText.svelte';
  import Suggestions from './Suggestions.svelte';

  let { items = $bindable(), catalog }: { items: QueryItem[]; catalog: Catalog } = $props();

  const id = $props.id();
  /** What somebody types, until the query is changed elsewhere. */
  let typed = $state.raw<{ text: string; basedOn: QueryItem[] } | null>(null);
  let text = $derived(typed?.basedOn === items ? typed.text : toText(items));
  let problem = $state('');
  let area: HTMLTextAreaElement;

  let open = $state(false);
  let caret = $state(0);
  let active = $state(-1);
  let word = $derived(wordAt(text, caret));
  let suggestions = $derived(open ? catalog.suggest(word.input, []).filter(({ value }) => value !== word.input.replace(/^#/, '')) : []);

  /** An unfinished name would only empty the list of events, so it waits while there are suggestions for it. */
  const PAUSE_MS = 400;
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(timer));

  function apply(): void {
    clearTimeout(timer);
    try {
      const parsed = parseText(text);
      const same = toText(parsed) === toText(items);
      const kept = text;
      if (!same) items = parsed;
      // As it was typed, not as it would be written.
      typed = { text: kept, basedOn: items };
      problem = '';
    } catch (error) {
      problem = (error as Error).message;
    }
  }

  function oninput(): void {
    typed = { text: area.value, basedOn: items };
    caret = area.selectionStart;
    problem = '';
    open = word.input !== '';
    active = suggestions.length > 0 ? 0 : -1;
    clearTimeout(timer);
    // Something has to follow `|` and `or`, so that is not wrong yet.
    if (suggestions.length === 0 && !/(\||\bor)\s*$/.test(area.value)) timer = setTimeout(apply, PAUSE_MS);
  }

  function close(): void {
    open = false;
    active = -1;
  }

  function choose({ kind, value, partial }: Suggestion): void {
    let written = kind === 'tag' ? tagText(value) : typeText(value);
    // The rest of the tag still belongs into the quotes.
    if (partial) written = written.replace(/"$/, '');
    area.setSelectionRange(word.start, area.selectionStart);
    // Unlike setting the value, this can be undone. It also triggers `oninput`.
    document.execCommand('insertText', false, partial ? written : `${written} `);
    if (!partial) close();
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const suggestion = suggestions[active];
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      close();
      apply();
    } else if (event.key === ' ' && event.ctrlKey) {
      event.preventDefault();
      caret = area.selectionStart;
      open = true;
      active = suggestions.length > 0 ? 0 : -1;
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length > 0) {
      event.preventDefault();
      const count = suggestions.length;
      active = event.key === 'ArrowDown' ? (active + 1) % count : (active <= 0 ? count : active) - 1;
    } else if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && suggestion) {
      event.preventDefault();
      choose(suggestion);
    } else if (event.key === 'Escape' && open) {
      close();
      apply();
    } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) close();
  }
</script>

<div class="query-input">
  <!-- The colors lie below a transparent text field of the same size. -->
  <pre aria-hidden="true"><QueryText {text} />{'\n'}</pre>
  <textarea
    bind:this={area}
    aria-label="Query"
    aria-describedby="{id}-help"
    aria-invalid={problem !== ''}
    aria-autocomplete="list"
    aria-controls="{id}-list"
    aria-activedescendant={active >= 0 ? `${id}-list-${active}` : undefined}
    placeholder="CourseDefined | CourseArchived #course:c1"
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
    value={text}
    {@attach (element) => element.focus()}
    {oninput}
    {onkeydown}
    onpointerdown={close}
    onblur={() => (close(), apply())}
  ></textarea>
  {#if suggestions.length > 0}<Suggestions id="{id}-list" {suggestions} {active} {choose} />{/if}
</div>
{#if problem && typed?.basedOn === items}<p class="problem" role="alert">{problem}</p>{/if}
<p id="{id}-help" class="muted help">
  <code>|</code> between types, <code>#</code> before a tag, <code>or</code> between items. An event has to match one item.
</p>
