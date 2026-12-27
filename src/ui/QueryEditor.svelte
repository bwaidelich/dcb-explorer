<script lang="ts">
  import type { Catalog } from '../queries/catalog.svelte';
  import { parseJson, toJson, toPhp, type QueryItem } from '../queries/query';
  import Picker from './Picker.svelte';

  interface Props {
    name: string;
    items: QueryItem[];
    catalog: Catalog;
    save: () => boolean;
  }
  let { name = $bindable(), items = $bindable(), catalog, save }: Props = $props();

  let language = $state<'json' | 'php'>('json');
  /** What somebody types as JSON, until the query is changed elsewhere. */
  let typed = $state.raw<{ text: string; items: QueryItem[] | null; error: string } | null>(null);
  let json = $derived(typed && (typed.items === null || typed.items === items) ? typed.text : toJson(items));
  let code = $derived(language === 'json' ? json : toPhp(items));
  let saved = $state<'yes' | 'no' | null>(null);
  let copied = $state(false);

  function change(changed: QueryItem[]): void {
    typed = null;
    items = changed;
  }

  function changeItem(index: number, changed: Partial<QueryItem>): void {
    change(items.map((item, at) => (at === index ? { ...item, ...changed } : item)));
  }

  function type(text: string): void {
    try {
      const parsed = parseJson(text);
      typed = { text, items: parsed, error: '' };
      items = parsed;
    } catch (error) {
      typed = { text, items: null, error: (error as Error).message };
    }
  }

  function submit(event: SubmitEvent): void {
    event.preventDefault();
    saved = save() ? 'yes' : 'no';
    if (saved === 'yes') setTimeout(() => (saved = null), 1500);
  }

  async function copy(): Promise<void> {
    await navigator.clipboard.writeText(code);
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }
</script>

<section class="panel query" aria-label="Query">
  <form class="head" onsubmit={submit}>
    <input type="text" aria-label="Name of the query" placeholder="Name this query to save it" bind:value={name} />
    <button class="btn primary" disabled={name.trim() === ''}>{saved === 'yes' ? 'Saved' : 'Save query'}</button>
  </form>
  {#if saved === 'no'}<p class="problem" role="alert">The browser did not let the explorer save this query.</p>{/if}

  {#each items as { types, tags }, index}
    {#if index > 0}<div class="or">OR</div>{/if}
    <fieldset>
      <legend>Item {index + 1}</legend>
      <div class="part">
        <span class="muted">{types.length === 0 ? 'Any type' : 'One of these types'}</span>
        <div class="chips">
          {#each types as type}
            <span class="chip type">
              {type}<button aria-label="Remove {type}" onclick={() => changeItem(index, { types: types.filter((other) => other !== type) })}>×</button>
            </span>
          {/each}
          <Picker
            label="Add event type"
            kind="type"
            suggest={(input) => catalog.suggestTypes(input, types)}
            pick={(type) => changeItem(index, { types: [...new Set([...types, type])] })}
          />
        </div>
      </div>
      <div class="part">
        <span class="muted">{tags.length === 0 ? 'Any tags' : 'All of these tags'}</span>
        <div class="chips">
          {#each tags as tag}
            <span class="chip tag">
              {tag}<button aria-label="Remove {tag}" onclick={() => changeItem(index, { tags: tags.filter((other) => other !== tag) })}>×</button>
            </span>
          {/each}
          <Picker
            label="Add tag"
            kind="tag"
            suggest={(input) => catalog.suggestTags(input, tags)}
            pick={(tag) => changeItem(index, { tags: [...new Set([...tags, tag])] })}
          />
        </div>
      </div>
      <button class="btn ghost" aria-label="Remove item {index + 1}" onclick={() => change(items.filter((_, at) => at !== index))}>Remove</button>
    </fieldset>
  {:else}
    <p class="muted">Every event. Add an item to narrow it down, or click a tag below.</p>
  {/each}

  <div class="actions">
    <button class="btn" onclick={() => change([...items, { types: [], tags: [] }])}>{items.length === 0 ? 'Add item' : 'Add item (OR)'}</button>
    {#if items.length > 0}<button class="btn ghost" onclick={() => change([])}>Clear</button>{/if}
  </div>

  <details>
    <summary>Query as code</summary>
    <div class="actions">
      <select bind:value={language} aria-label="Language">
        <option value="json">JSON</option>
        <option value="php">PHP</option>
      </select>
      <button class="btn" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      {#if language === 'json'}<span class="muted">Changes here change the query above.</span>{/if}
    </div>
    <textarea
      class="mono"
      aria-label="Query as code"
      spellcheck="false"
      rows={Math.min(code.split('\n').length + 1, 20)}
      readonly={language !== 'json'}
      value={code}
      oninput={(event) => type(event.currentTarget.value)}
    ></textarea>
    {#if language === 'json' && typed?.error}<p class="problem" role="alert">{typed.error}</p>{/if}
  </details>
</section>
