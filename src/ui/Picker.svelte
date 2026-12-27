<script lang="ts">
  import type { Suggestion } from '../queries/catalog.svelte';
  import Suggestions from './Suggestions.svelte';

  interface Props {
    suggest: (input: string) => Suggestion[];
    pick: (kind: 'type' | 'tag', value: string) => void;
  }
  let { suggest, pick }: Props = $props();

  const id = $props.id();
  let input = $state('');
  let open = $state(false);
  let active = $state(-1);
  let suggestions = $derived(open ? suggest(input) : []);
  /** What Enter uses if no suggestion is chosen. */
  let typed = $derived.by(() => {
    const text = input.trim();
    return text.startsWith('#') ? ({ kind: 'tag', value: text.slice(1) } as const) : ({ kind: 'type', value: text } as const);
  });
  let hint = $derived.by(() => {
    if (input.trim() === '') return 'Type to find more. Tags start with #.';
    if (typed.value === '' || suggestions.some(({ kind, value }) => kind === typed.kind && value === typed.value)) return;
    return `Press Enter to use the ${typed.kind === 'tag' ? 'tag' : 'event type'} “${typed.value}”`;
  });

  function choose({ kind, value, partial }: Suggestion): void {
    active = -1;
    if (partial) {
      input = `#${value}`;
      return;
    }
    input = '';
    // The events are what somebody wants to see now.
    open = false;
    pick(kind, value);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      const count = suggestions.length;
      if (count > 0) active = event.key === 'ArrowDown' ? (active + 1) % count : (active <= 0 ? count : active) - 1;
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const suggestion = suggestions[active];
      if (suggestion) choose(suggestion);
      else if (typed.value !== '') choose(typed);
    } else if (event.key === 'Escape') {
      open = false;
      active = -1;
    }
  }
</script>

<div class="picker">
  <input
    type="text"
    role="combobox"
    aria-label="Add filter"
    placeholder="+ Filter"
    aria-expanded={open}
    aria-controls={id}
    aria-autocomplete="list"
    aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
    bind:value={input}
    oninput={() => ((open = true), (active = -1))}
    onfocus={() => (open = true)}
    onclick={() => (open = true)}
    onblur={() => ((open = false), (active = -1))}
    {onkeydown}
  />
  {#if open}<Suggestions {id} {suggestions} {active} {hint} {choose} />{/if}
</div>
