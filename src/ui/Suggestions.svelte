<script lang="ts">
  import type { Suggestion } from '../queries/catalog.svelte';

  interface Props {
    id: string;
    suggestions: Suggestion[];
    active: number;
    hint?: string | undefined;
    choose: (suggestion: Suggestion) => void;
  }
  let { id, suggestions, active, hint, choose }: Props = $props();
</script>

<ul class="suggestions" {id} role="listbox" aria-label="Suggestions">
  {#each suggestions as suggestion, index (suggestion.kind + suggestion.value)}
    <!-- The input keeps the focus and handles the keys. -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <li
      id="{id}-{index}"
      role="option"
      aria-selected={index === active}
      {@attach (element) => {
        if (index === active) element.scrollIntoView({ block: 'nearest' });
      }}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => choose(suggestion)}
    >
      <span class="chip {suggestion.kind}">{suggestion.value}</span>{#if suggestion.partial}<span class="muted">…</span>{/if}
    </li>
  {/each}
  {#if hint}<li class="hint muted" role="presentation">{hint}</li>{/if}
</ul>
