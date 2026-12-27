<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Suggestion } from '../queries/catalog.svelte';
  import Suggestions from './Suggestions.svelte';

  interface Props {
    label: string;
    text: string;
    placeholder?: string;
    invalid: boolean;
    /** The id of what explains the input. */
    describedby: string;
    /** The text in color. It has to have the same characters. */
    colored: Snippet<[string]>;
    /** What could stand at the caret, instead of the text from `start` on. */
    suggest: (text: string, caret: number) => { start: number; suggestions: Suggestion[] };
    written: (suggestion: Suggestion) => string;
    /** `unfinished` while there are suggestions for what is being typed. */
    onchange: (text: string, unfinished: boolean) => void;
    /** Somebody is done: with Escape, Ctrl+Enter or by leaving. */
    ondone?: () => void;
  }
  let { label, text, placeholder, invalid, describedby, colored, suggest, written, onchange, ondone }: Props = $props();

  const id = $props.id();
  let area: HTMLTextAreaElement;
  let caret = $state(0);
  let active = $state(-1);
  let open = $state<false | 'typing' | 'asked'>(false);
  let found = $derived(open ? suggest(text, caret) : { start: caret, suggestions: [] });
  let suggestions = $derived(open === 'asked' || found.start < caret ? found.suggestions : []);

  function oninput(): void {
    const typed = area.value;
    caret = area.selectionStart;
    open = 'typing';
    const now = suggest(typed, caret);
    const unfinished = now.start < caret && now.suggestions.length > 0;
    active = unfinished ? 0 : -1;
    onchange(typed, unfinished);
  }

  function close(): void {
    open = false;
    active = -1;
  }

  function choose(suggestion: Suggestion): void {
    area.setSelectionRange(found.start, area.selectionStart);
    // Unlike setting the value, this can be undone. It also triggers `oninput`.
    document.execCommand('insertText', false, written(suggestion));
    if (!suggestion.partial) close();
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const suggestion = suggestions[active];
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      close();
      ondone?.();
    } else if (event.key === ' ' && event.ctrlKey) {
      event.preventDefault();
      caret = area.selectionStart;
      open = 'asked';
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
      ondone?.();
    } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) close();
  }
</script>

<div class="code-input">
  <!-- The colors lie below a transparent text field of the same size. -->
  <pre aria-hidden="true">{@render colored(text)}{'\n'}</pre>
  <textarea
    bind:this={area}
    aria-label={label}
    aria-describedby={describedby}
    aria-invalid={invalid}
    aria-autocomplete="list"
    aria-controls={id}
    aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
    {placeholder}
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
    value={text}
    {@attach (element) => element.focus()}
    {oninput}
    {onkeydown}
    onpointerdown={close}
    onblur={() => (close(), ondone?.())}
  ></textarea>
  {#if suggestions.length > 0}<Suggestions {id} {suggestions} {active} {choose} />{/if}
</div>
