<script lang="ts">
  import type { Catalog, Suggestion } from '../queries/catalog.svelte';
  import type { QueryItem } from '../queries/query';
  import { parseText, tagText, toText, typeText, wordAt } from '../queries/text';
  import CodeInput from './CodeInput.svelte';
  import QueryText from './QueryText.svelte';

  let { items = $bindable(), catalog }: { items: QueryItem[]; catalog: Catalog } = $props();

  const id = $props.id();
  /** What somebody types, until the query is changed elsewhere. */
  let typed = $state.raw<{ text: string; basedOn: QueryItem[] } | null>(null);
  let text = $derived(typed?.basedOn === items ? typed.text : toText(items));
  let problem = $state('');

  const PAUSE_MS = 400;
  let timer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => () => clearTimeout(timer));

  function apply(): void {
    clearTimeout(timer);
    try {
      const parsed = parseText(text);
      const kept = text;
      if (toText(parsed) !== toText(items)) items = parsed;
      // As it was typed, not as it would be written.
      typed = { text: kept, basedOn: items };
      problem = '';
    } catch (error) {
      problem = (error as Error).message;
    }
  }

  function change(changed: string, unfinished: boolean): void {
    typed = { text: changed, basedOn: items };
    problem = '';
    clearTimeout(timer);
    // An unfinished name would only empty the list of events. And something
    // has to follow `|` and `or`, so that is not wrong yet.
    if (!unfinished && !/(\||\bor)\s*$/.test(changed)) timer = setTimeout(apply, PAUSE_MS);
  }

  function suggest(text: string, caret: number) {
    const { start, input } = wordAt(text, caret);
    return { start, suggestions: catalog.suggest(input, []).filter(({ value }) => value !== input.replace(/^#/, '')) };
  }

  function written({ kind, value, partial }: Suggestion): string {
    const name = kind === 'tag' ? tagText(value) : typeText(value);
    // The rest of a tag still belongs into the quotes.
    return partial ? name.replace(/"$/, '') : `${name} `;
  }
</script>

<CodeInput
  label="Query"
  {text}
  placeholder="CourseDefined | CourseArchived #course:c1"
  invalid={problem !== ''}
  describedby="{id}-help"
  {suggest}
  {written}
  onchange={change}
  ondone={apply}
>
  {#snippet colored(text)}<QueryText {text} />{/snippet}
</CodeInput>
{#if problem && typed?.basedOn === items}<p class="problem" role="alert">{problem}</p>{/if}
<p id="{id}-help" class="muted help">
  <code>|</code> between types, <code>#</code> before a tag, <code>or</code> between items. An event has to match one item.
</p>
