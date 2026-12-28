<script lang="ts">
  import { shown } from './value';

  let { rows, names }: { rows: { name: string; value: unknown; course: number[] }[]; names: string } = $props();

  const FEW = 6;
  const MORE = 30;
  let search = $state('');
  let limit = $state(FEW);

  let ordered = $derived(rows.toSorted((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0)));
  let found = $derived(ordered.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase())));
  let visible = $derived(found.slice(0, limit));
  let low = $derived(visible.reduce((low, { course }) => Math.min(low, ...course), 0));
  let high = $derived(visible.reduce((high, { course }) => Math.max(high, ...course), 1));

  const line = (course: number[]): string => {
    // One value alone is a flat line.
    const values = course.length === 1 ? [course[0]!, course[0]!] : course;
    return values.map((value, index) => `${((index / (values.length - 1)) * 100).toFixed(2)},${(30 - ((value - low) / (high - low)) * 28).toFixed(2)}`).join(' ');
  };
</script>

{#if rows.length > FEW}
  <input type="search" placeholder="Find one of {rows.length.toLocaleString()}" aria-label="Find a {names}" bind:value={search} oninput={() => (limit = FEW)} />
{/if}
<ul class="trends">
  {#each visible as { name, value, course } (name)}
    <li>
      <span class="mono" title={name}>{name}</span><span>{shown(value)}</span>
      {#if course.length > 0}<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points={line(course)} /></svg>{/if}
    </li>
  {/each}
</ul>
{#if found.length === 0}<p class="muted">Nothing found.</p>{/if}
{#if found.length > limit}
  <button type="button" class="btn ghost more" onclick={() => (limit += MORE)}>Show more of {found.length.toLocaleString()}</button>
{/if}
