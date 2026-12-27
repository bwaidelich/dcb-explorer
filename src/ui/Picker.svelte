<script lang="ts">
  import type { Suggestion } from '../queries/catalog.svelte';

  interface Props {
    label: string;
    kind: 'type' | 'tag';
    suggest: (input: string) => Suggestion[];
    pick: (value: string) => void;
  }
  let { label, kind, suggest, pick }: Props = $props();

  const id = $props.id();
  let input = $state('');
  let open = $state(false);
  let active = $state(-1);
  let suggestions = $derived(open ? suggest(input) : []);

  function choose({ value, partial }: Suggestion): void {
    active = -1;
    if (partial) {
      input = value;
      return;
    }
    input = '';
    pick(value);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open = true;
      const count = suggestions.length;
      if (count > 0) active = event.key === 'ArrowDown' ? (active + 1) % count : (active <= 0 ? count : active) - 1;
      document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const suggestion = suggestions[active];
      if (suggestion) choose(suggestion);
      else if (input.trim() !== '') choose({ value: input.trim() });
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
    class={{ mono: kind === 'tag' }}
    aria-label={label}
    placeholder={label}
    aria-expanded={suggestions.length > 0}
    aria-controls="{id}-list"
    aria-autocomplete="list"
    aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
    autocomplete="off"
    spellcheck="false"
    bind:value={input}
    oninput={() => ((open = true), (active = -1))}
    onfocus={() => (open = true)}
    onblur={() => ((open = false), (active = -1))}
    {onkeydown}
  />
  {#if open && (suggestions.length > 0 || input.trim() !== '')}
    <ul id="{id}-list" role="listbox" aria-label={label}>
      {#each suggestions as suggestion, index (suggestion.value)}
        <!-- The input keeps the focus and handles the keys. -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          id="{id}-{index}"
          role="option"
          aria-selected={index === active}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => choose(suggestion)}
        >
          <span class="chip {kind}">{suggestion.value}</span>{#if suggestion.partial}<span class="muted">…</span>{/if}
        </li>
      {/each}
      {#if input.trim() !== '' && !suggestions.some(({ value }) => value === input.trim())}
        <li class="hint muted" role="presentation">Press Enter to use “{input.trim()}”</li>
      {/if}
    </ul>
  {/if}
</div>
