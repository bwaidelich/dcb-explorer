<script lang="ts">
  import { amount, shown } from './value';

  /** The newest row comes first. */
  let { columns, rows }: { columns: string[]; rows: unknown[][] } = $props();

  const FEW = 8;
  const MORE = 50;
  let search = $state('');
  let limit = $state(FEW);
  let sorted = $state.raw<{ column: number; descending: boolean } | null>(null);

  const collator = new Intl.Collator(undefined, { numeric: true });
  let numeric = $derived(columns.map((_, column) => rows.some((row) => typeof row[column] === 'number')));
  let found = $derived.by(() => {
    const text = search.trim().toLowerCase();
    const found = text ? rows.filter((row) => row.some((cell) => shown(cell).toLowerCase().includes(text))) : rows;
    if (!sorted) return found;
    const { column, descending } = sorted;
    return found.toSorted((a, b) => (descending ? -1 : 1) * compare(a[column], b[column]));
  });

  function compare(a: unknown, b: unknown): number {
    const [x, y] = [amount(a), amount(b)];
    return x !== null && y !== null ? x - y : collator.compare(shown(a), shown(b));
  }

  /** The first click shows the largest numbers, but texts from A to Z. */
  function sort(column: number): void {
    sorted = sorted?.column === column ? { column, descending: !sorted.descending } : { column, descending: numeric[column]! };
  }
</script>

{#if rows.length > FEW}
  <input type="search" placeholder="Find one of {rows.length.toLocaleString()}" aria-label="Find a row" bind:value={search} oninput={() => (limit = FEW)} />
{/if}
<div class="scroll">
  <table>
    <thead>
      <tr>
        {#each columns as column, index}
          {const direction = $derived(sorted?.column === index ? (sorted.descending ? 'descending' : 'ascending') : undefined)}
          <th scope="col" class={{ numeric: numeric[index] }} aria-sort={direction}>
            <button type="button" onclick={() => sort(index)}>{column}<span aria-hidden="true">{direction ? (direction === 'descending' ? ' ↓' : ' ↑') : ''}</span></button>
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each found.slice(0, limit) as row}
        <tr>{#each row as cell, index}<td class={{ numeric: numeric[index] }}>{shown(cell)}</td>{/each}</tr>
      {/each}
    </tbody>
  </table>
</div>
{#if found.length === 0}<p class="muted">Nothing found.</p>{/if}
{#if found.length > limit}
  <button type="button" class="btn ghost more" onclick={() => (limit += MORE)}>Show more of {found.length.toLocaleString()}</button>
{/if}
